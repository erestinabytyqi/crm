import "server-only";
import ICAL from "ical.js";
import { DAVClient } from "tsdav";
import type { CalendarEvent, MailboxConnection } from "@prisma/client";
import { db } from "./db";
import { fullName } from "./format";
import { configOf, type MailConfig } from "./mail";
import { can, ownerFilter, reachesOwner, type Access } from "./permissions";

export const CALDAV_SERVER = "https://caldav.spacemail.com";

export type Attendee = { email: string; name?: string };
export type RelKind = "leads" | "contacts" | "accounts" | "opportunities";
const REL_KEY: Record<RelKind, "LEAD" | "CONTACT" | "ACCOUNT" | "OPPORTUNITY"> = { leads: "LEAD", contacts: "CONTACT", accounts: "ACCOUNT", opportunities: "OPPORTUNITY" };
const REL_FIELD: Record<RelKind, "leadId" | "contactId" | "accountId" | "opportunityId"> = { leads: "leadId", contacts: "contactId", accounts: "accountId", opportunities: "opportunityId" };

// ---------- The record an event belongs to ----------

export type RecordRef = { kind: RelKind; id: string; label: string; email: string | null };

/** "contacts:abc" → the record, if this person can reach it. */
export async function resolveRecord(access: Access, ref: string | null | undefined): Promise<RecordRef | null> {
  if (!ref) return null;
  const [kind, id] = ref.split(":") as [RelKind, string];
  if (!REL_KEY[kind] || !id || !can(access, REL_KEY[kind], "read")) return null;
  const owner = { ownerId: true } as const;
  let rec: { ownerId: string | null; label: string; email: string | null } | null = null;
  if (kind === "leads") {
    const r = await db.lead.findUnique({ where: { id }, select: { ...owner, firstName: true, lastName: true, email: true } });
    rec = r && { ownerId: r.ownerId, label: fullName(r), email: r.email };
  } else if (kind === "contacts") {
    const r = await db.contact.findUnique({ where: { id }, select: { ...owner, firstName: true, lastName: true, email: true } });
    rec = r && { ownerId: r.ownerId, label: fullName(r), email: r.email };
  } else if (kind === "accounts") {
    const r = await db.account.findUnique({ where: { id }, select: { ...owner, name: true } });
    rec = r && { ownerId: r.ownerId, label: r.name, email: null };
  } else {
    const r = await db.opportunity.findUnique({ where: { id }, select: { ...owner, name: true } });
    rec = r && { ownerId: r.ownerId, label: r.name, email: null };
  }
  if (!rec || !reachesOwner(access, rec.ownerId)) return null;
  return { kind, id, label: rec.label, email: rec.email };
}

export function refOf(e: { leadId: string | null; contactId: string | null; accountId: string | null; opportunityId: string | null }): string | null {
  if (e.contactId) return `contacts:${e.contactId}`;
  if (e.leadId) return `leads:${e.leadId}`;
  if (e.opportunityId) return `opportunities:${e.opportunityId}`;
  if (e.accountId) return `accounts:${e.accountId}`;
  return null;
}

export function linkFields(ref: RecordRef | null) {
  return { leadId: null, contactId: null, accountId: null, opportunityId: null, ...(ref ? { [REL_FIELD[ref.kind]]: ref.id } : {}) } as {
    leadId: string | null;
    contactId: string | null;
    accountId: string | null;
    opportunityId: string | null;
  };
}

/** Keeps the matching Activity (shown on the record) in step with the event. */
export async function syncEventActivity(event: CalendarEvent) {
  const linked = event.leadId || event.contactId || event.accountId || event.opportunityId;
  if (!linked) {
    if (event.activityId) {
      await db.activity.delete({ where: { id: event.activityId } }).catch(() => {});
      await db.calendarEvent.update({ where: { id: event.id }, data: { activityId: null } });
    }
    return;
  }
  const data = {
    type: event.type,
    subject: event.title,
    description: [event.location && `Location: ${event.location}`, event.description].filter(Boolean).join("\n") || null,
    occurredAt: event.startsAt,
    leadId: event.leadId,
    contactId: event.contactId,
    accountId: event.accountId,
    opportunityId: event.opportunityId,
  };
  if (event.activityId) {
    const ok = await db.activity.update({ where: { id: event.activityId }, data }).catch(() => null);
    if (ok) return;
  }
  const a = await db.activity.create({ data });
  await db.calendarEvent.update({ where: { id: event.id }, data: { activityId: a.id } });
}

// ---------- iCalendar (.ics) ----------

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const dateOnly = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

/** Lines longer than 75 octets are folded, as the iCalendar standard asks. */
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

export function buildIcs(e: CalendarEvent, opts: { method?: "REQUEST" | "CANCEL"; organizer?: { email: string; name?: string | null } } = {}) {
  const attendees = (Array.isArray(e.attendees) ? e.attendees : []) as unknown as Attendee[];
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Personal CRM//Calendar//EN",
    "CALSCALE:GREGORIAN",
    ...(opts.method ? [`METHOD:${opts.method}`] : []),
    "BEGIN:VEVENT",
    `UID:${e.externalId}`,
    `DTSTAMP:${stamp(new Date())}`,
    ...(e.allDay
      ? [`DTSTART;VALUE=DATE:${dateOnly(e.startsAt)}`, `DTEND;VALUE=DATE:${dateOnly(new Date(Math.max(e.endsAt.getTime(), e.startsAt.getTime() + 86_400_000)))}`]
      : [`DTSTART:${stamp(e.startsAt)}`, `DTEND:${stamp(e.endsAt)}`]),
    `SEQUENCE:${e.sequence}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    ...(opts.organizer ? [`ORGANIZER${opts.organizer.name ? `;CN=${esc(opts.organizer.name)}` : ""}:mailto:${opts.organizer.email}`] : []),
    ...attendees.map((a) => `ATTENDEE${a.name ? `;CN=${esc(a.name)}` : ""};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a.email}`),
    `STATUS:${opts.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

// ---------- Spacemail calendar (CalDAV) ----------

function basic(c: MailConfig) {
  return `Basic ${Buffer.from(`${c.username}:${c.password}`).toString("base64")}`;
}

async function davClient(c: MailConfig) {
  const client = new DAVClient({
    serverUrl: CALDAV_SERVER,
    credentials: { username: c.username, password: c.password },
    authMethod: "Basic",
    defaultAccountType: "caldav",
  });
  await client.login();
  return client;
}

/** Finds the person's main Spacemail calendar and remembers it. */
export async function connectCalendar(conn: MailboxConnection): Promise<string> {
  const c = configOf(conn);
  const client = await davClient(c);
  const calendars = await client.fetchCalendars();
  const cal = calendars.find((x) => !x.components || x.components.includes("VEVENT")) ?? calendars[0];
  if (!cal) throw new Error("No calendar found in this Spacemail account.");
  await db.mailboxConnection.update({ where: { id: conn.id }, data: { caldavUrl: cal.url, calendarError: null } });
  return cal.url;
}

/** Saves one CRM event to the Spacemail calendar (create or update). */
export async function pushEvent(conn: MailboxConnection, e: CalendarEvent) {
  if (!conn.caldavUrl || e.recurring) return;
  const c = configOf(conn);
  const url = e.caldavHref ?? new URL(`${encodeURIComponent(e.externalId ?? e.id)}.ics`, conn.caldavUrl.endsWith("/") ? conn.caldavUrl : `${conn.caldavUrl}/`).toString();
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: basic(c),
      "Content-Type": "text/calendar; charset=utf-8",
      ...(e.caldavHref ? {} : { "If-None-Match": "*" }),
    },
    body: buildIcs(e, { organizer: { email: c.email, name: c.displayName } }),
  });
  if (!res.ok && res.status !== 204) throw new Error(`Spacemail calendar answered ${res.status}`);
  await db.calendarEvent.update({ where: { id: e.id }, data: { caldavHref: url, caldavEtag: res.headers.get("etag") } });
}

export async function removeEvent(conn: MailboxConnection, e: CalendarEvent) {
  if (!e.caldavHref) return;
  const c = configOf(conn);
  const res = await fetch(e.caldavHref, { method: "DELETE", headers: { Authorization: basic(c) } });
  if (!res.ok && res.status !== 404) throw new Error(`Spacemail calendar answered ${res.status}`);
}

type Parsed = { externalId: string; title: string; description: string | null; location: string | null; startsAt: Date; endsAt: Date; allDay: boolean; recurring: boolean };

/** Reads the events in one .ics file; repeating events become one entry per occurrence in the range. */
function parseIcs(data: string, from: Date, to: Date): Parsed[] {
  const root = new ICAL.Component(ICAL.parse(data));
  for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);
  const vevents = root.getAllSubcomponents("vevent");
  const out: Parsed[] = [];
  const masters = vevents.filter((v) => !v.hasProperty("recurrence-id"));
  const exceptions = vevents.filter((v) => v.hasProperty("recurrence-id"));
  for (const v of masters) {
    const ev = new ICAL.Event(v);
    for (const x of exceptions) if (x.getFirstPropertyValue("uid") === ev.uid) ev.relateException(x);
    const base = {
      title: ev.summary || "(no title)",
      description: ev.description || null,
      location: ev.location || null,
    };
    if (!ev.isRecurring()) {
      out.push({ ...base, externalId: ev.uid, startsAt: ev.startDate.toJSDate(), endsAt: (ev.endDate ?? ev.startDate).toJSDate(), allDay: ev.startDate.isDate, recurring: false });
      continue;
    }
    const it = ev.iterator();
    const end = ICAL.Time.fromJSDate(to, true);
    let next: ReturnType<typeof it.next>;
    let n = 0;
    while ((next = it.next()) && next.compare(end) < 0 && n++ < 400) {
      const occ = ev.getOccurrenceDetails(next);
      const s = occ.startDate.toJSDate();
      if (s < from) continue;
      out.push({
        externalId: `${ev.uid}#${occ.recurrenceId.toString()}`,
        title: occ.item.summary || base.title,
        description: occ.item.description || base.description,
        location: occ.item.location || base.location,
        startsAt: s,
        endsAt: occ.endDate.toJSDate(),
        allDay: occ.startDate.isDate,
        recurring: true,
      });
    }
  }
  return out;
}

/**
 * Two-way sync with the person's Spacemail calendar:
 * new and changed Spacemail events come in, CRM events go out, deleted ones disappear.
 */
export async function syncCalendar(conn: MailboxConnection, budgetMs = 7_000) {
  const deadline = Date.now() + budgetMs;
  const userId = conn.userId!;
  const c = configOf(conn);
  const client = await davClient(c);
  let calUrl = conn.caldavUrl;
  if (!calUrl) {
    const cals = await client.fetchCalendars();
    const cal = cals.find((x) => !x.components || x.components.includes("VEVENT")) ?? cals[0];
    if (!cal) throw new Error("No calendar found in this Spacemail account.");
    calUrl = cal.url;
    await db.mailboxConnection.update({ where: { id: conn.id }, data: { caldavUrl: calUrl } });
    conn = { ...conn, caldavUrl: calUrl };
  }
  const from = new Date(Date.now() - 60 * 86_400_000);
  const to = new Date(Date.now() + 365 * 86_400_000);
  const objects = await client.fetchCalendarObjects({ calendar: { url: calUrl } as never, timeRange: { start: from.toISOString(), end: to.toISOString() } });

  const local = await db.calendarEvent.findMany({ where: { ownerId: userId, startsAt: { gte: from, lte: to } } });
  const byExt = new Map<string, CalendarEvent>(local.filter((e) => e.externalId).map((e) => [e.externalId!, e] as [string, CalendarEvent]));
  const seen = new Set<string>();
  let added = 0;
  let updated = 0;
  let removed = 0;
  let pushed = 0;
  let done = true;

  for (const obj of objects) {
    if (Date.now() > deadline) {
      done = false;
      break;
    }
    if (!obj.data) continue;
    let items: Parsed[];
    try {
      items = parseIcs(String(obj.data), from, to);
    } catch {
      continue; // skip files we can't read
    }
    for (const p of items) {
      seen.add(p.externalId);
      const mine = byExt.get(p.externalId);
      if (mine) {
        if (mine.caldavEtag && obj.etag && mine.caldavEtag === obj.etag) continue; // unchanged
        const changed =
          mine.title !== p.title || mine.startsAt.getTime() !== p.startsAt.getTime() || mine.endsAt.getTime() !== p.endsAt.getTime() ||
          (mine.location ?? null) !== p.location || (mine.description ?? null) !== p.description || mine.allDay !== p.allDay;
        const ev = await db.calendarEvent.update({
          where: { id: mine.id },
          data: { ...(changed ? { title: p.title, startsAt: p.startsAt, endsAt: p.endsAt, location: p.location, description: p.description, allDay: p.allDay } : {}), caldavHref: obj.url, caldavEtag: obj.etag ?? null },
        });
        if (changed) {
          updated++;
          await syncEventActivity(ev);
        }
      } else {
        await db.calendarEvent.create({
          data: { ...p, ownerId: userId, caldavHref: obj.url, caldavEtag: obj.etag ?? null },
        });
        added++;
      }
    }
  }

  if (done) {
    // Gone from Spacemail → gone here (only events that were on Spacemail before)
    for (const e of local) {
      if (e.caldavHref && e.externalId && !seen.has(e.externalId)) {
        if (e.activityId) await db.activity.delete({ where: { id: e.activityId } }).catch(() => {});
        await db.calendarEvent.delete({ where: { id: e.id } }).catch(() => {});
        removed++;
      }
    }
    // CRM events not on Spacemail yet → push them
    for (const e of local) {
      if (Date.now() > deadline) {
        done = false;
        break;
      }
      if (!e.caldavHref && !e.recurring) {
        await pushEvent(conn, e).catch(() => {});
        pushed++;
      }
    }
  }
  await db.mailboxConnection.update({ where: { id: conn.id }, data: { calendarSyncedAt: new Date(), calendarError: null } });
  return { added, updated, removed, pushed, done };
}

// ---------- Loading events for the calendar screen ----------

export async function loadEvents(access: Access, from: Date, to: Date) {
  const events = await db.calendarEvent.findMany({
    where: { ...ownerFilter(access), startsAt: { lt: to }, endsAt: { gte: from } },
    include: {
      owner: { select: { id: true, name: true } },
      lead: { select: { firstName: true, lastName: true } },
      contact: { select: { firstName: true, lastName: true } },
      account: { select: { name: true } },
      opportunity: { select: { name: true } },
    },
    orderBy: { startsAt: "asc" },
    take: 2000,
  });
  return events.map((e) => ({
    id: e.id,
    title: e.title,
    type: e.type,
    startsAt: e.startsAt.toISOString(),
    endsAt: e.endsAt.toISOString(),
    allDay: e.allDay,
    location: e.location,
    description: e.description,
    attendees: (Array.isArray(e.attendees) ? e.attendees : []) as unknown as Attendee[],
    invited: Boolean(e.invitedAt),
    recurring: e.recurring,
    synced: Boolean(e.caldavHref),
    owner: e.owner?.name ?? null,
    mine: e.ownerId === access.userId,
    editable: !e.recurring && reachesOwner(access, e.ownerId),
    record: e.contact
      ? { ref: `contacts:${e.contactId}`, label: fullName(e.contact), href: `/contacts/${e.contactId}` }
      : e.lead
        ? { ref: `leads:${e.leadId}`, label: fullName(e.lead), href: `/leads/${e.leadId}` }
        : e.opportunity
          ? { ref: `opportunities:${e.opportunityId}`, label: e.opportunity.name, href: `/opportunities/${e.opportunityId}` }
          : e.account
            ? { ref: `accounts:${e.accountId}`, label: e.account.name, href: `/accounts/${e.accountId}` }
            : null,
  }));
}

export type CalEvent = Awaited<ReturnType<typeof loadEvents>>[number];
