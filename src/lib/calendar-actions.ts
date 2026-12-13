"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CalendarEvent } from "@prisma/client";
import { buildIcs, linkFields, pushEvent, removeEvent, resolveRecord, syncCalendar, syncEventActivity, type Attendee } from "./calendar";
import { db } from "./db";
import { fullName } from "./format";
import { configOf, mailError, sendInvite } from "./mail";
import { can, ownerFilter, reachesOwner, requireAccess } from "./permissions";

export type EventState = { error?: string; ok?: boolean; message?: string };

const eventSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "Give the event a title").max(200),
  type: z.enum(["MEETING", "CALL", "EMAIL", "NOTE"]).default("MEETING"),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  allDay: z.boolean().default(false),
  location: z.string().trim().max(300).optional().nullable(),
  description: z.string().trim().max(5000).optional().nullable(),
  record: z.string().max(80).optional().nullable(),
  attendees: z.array(z.string().trim().toLowerCase().email()).max(30).default([]),
  sendInvites: z.boolean().default(false),
});

const mailbox = (userId: string) => db.mailboxConnection.findUnique({ where: { userId } });

/** After a change: Spacemail calendar + record activity + (optionally) invitations. Never fails the save. */
async function afterChange(userId: string, event: CalendarEvent, invite: "REQUEST" | "CANCEL" | null): Promise<string[]> {
  const notes: string[] = [];
  await syncEventActivity(event).catch(() => {});
  const conn = await mailbox(userId);
  if (!conn) return notes;
  if (conn.caldavUrl && invite !== "CANCEL") {
    try {
      await pushEvent(conn, event);
    } catch (e) {
      await db.mailboxConnection.update({ where: { id: conn.id }, data: { calendarError: mailError(e) } });
      notes.push("Couldn't save it to your Spacemail calendar.");
    }
  }
  const attendees = (Array.isArray(event.attendees) ? event.attendees : []) as unknown as Attendee[];
  if (invite && attendees.length) {
    try {
      const c = configOf(conn);
      const when = event.allDay
        ? event.startsAt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })
        : `${event.startsAt.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })} (Berlin time)`;
      await sendInvite(c, {
        to: attendees.map((a) => a.email),
        subject: invite === "CANCEL" ? `Cancelled: ${event.title}` : event.sequence > 0 && event.invitedAt ? `Updated: ${event.title}` : `Invitation: ${event.title}`,
        text: [invite === "CANCEL" ? "This meeting has been cancelled." : `When: ${when}`, event.location && `Where: ${event.location}`, event.description].filter(Boolean).join("\n\n"),
        ics: buildIcs(event, { method: invite, organizer: { email: c.email, name: c.displayName } }),
        method: invite,
      });
      if (invite === "REQUEST") await db.calendarEvent.update({ where: { id: event.id }, data: { invitedAt: new Date() } });
      notes.push(invite === "CANCEL" ? "Cancellation sent." : `Invitation sent to ${attendees.length}.`);
    } catch (e) {
      notes.push(`Invitation not sent: ${mailError(e)}`);
    }
  }
  return notes;
}

export async function saveEvent(input: unknown): Promise<EventState> {
  const access = await requireAccess();
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the event" };
  const d = parsed.data;
  let startsAt = new Date(d.startsAt);
  let endsAt = new Date(d.endsAt);
  if (endsAt <= startsAt) endsAt = new Date(startsAt.getTime() + (d.allDay ? 86_400_000 : 30 * 60_000));
  if (d.allDay) {
    startsAt = new Date(Date.UTC(startsAt.getUTCFullYear(), startsAt.getUTCMonth(), startsAt.getUTCDate()));
    endsAt = new Date(Math.max(endsAt.getTime(), startsAt.getTime() + 86_400_000));
  }
  const ref = await resolveRecord(access, d.record);
  if (d.record && !ref) return { error: "You can't link this event to that record." };
  if (d.sendInvites && d.attendees.length && !(await mailbox(access.userId))) return { error: "Connect your mailbox in Settings › Email to send invitations." };

  const data = {
    title: d.title,
    type: d.type,
    startsAt,
    endsAt,
    allDay: d.allDay,
    location: d.location || null,
    description: d.description || null,
    attendees: d.attendees.map((email) => ({ email })),
    ...linkFields(ref),
  };

  let event: CalendarEvent;
  if (d.id) {
    const cur = await db.calendarEvent.findUnique({ where: { id: d.id } });
    if (!cur || !reachesOwner(access, cur.ownerId)) return { error: "This event doesn't exist or isn't yours." };
    if (cur.recurring) return { error: "This is a repeating event from Spacemail. Change it in Spacemail." };
    event = await db.calendarEvent.update({ where: { id: cur.id }, data: { ...data, sequence: { increment: 1 } } });
  } else {
    event = await db.calendarEvent.create({ data: { ...data, ownerId: access.userId, externalId: `${randomUUID()}@personal-crm` } });
  }
  const notes = await afterChange(access.userId, event, d.sendInvites && d.attendees.length ? "REQUEST" : null);
  revalidatePath("/calendar");
  if (ref) revalidatePath(`/${ref.kind}/${ref.id}`);
  return { ok: true, message: [d.id ? "Event saved." : "Event created.", ...notes].join(" ") };
}

/** Drag & drop in the calendar. */
export async function moveEvent(id: string, startsAtIso: string, endsAtIso: string, notify: boolean): Promise<EventState> {
  const access = await requireAccess();
  const cur = await db.calendarEvent.findUnique({ where: { id } });
  if (!cur || !reachesOwner(access, cur.ownerId)) return { error: "This event doesn't exist or isn't yours." };
  if (cur.recurring) return { error: "This is a repeating event from Spacemail. Move it in Spacemail." };
  const startsAt = new Date(startsAtIso);
  const endsAt = new Date(endsAtIso);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) return { error: "That time doesn't work." };
  const event = await db.calendarEvent.update({ where: { id }, data: { startsAt, endsAt, sequence: { increment: 1 } } });
  const notes = await afterChange(access.userId, event, notify && cur.invitedAt ? "REQUEST" : null);
  revalidatePath("/calendar");
  return { ok: true, message: ["Moved.", ...notes].join(" ") };
}

export async function deleteEvent(id: string, notify: boolean): Promise<EventState> {
  const access = await requireAccess();
  const cur = await db.calendarEvent.findUnique({ where: { id } });
  if (!cur || !reachesOwner(access, cur.ownerId)) return { error: "This event doesn't exist or isn't yours." };
  if (cur.recurring) return { error: "This is a repeating event from Spacemail. Delete it in Spacemail." };
  const notes: string[] = [];
  if (notify && cur.invitedAt) notes.push(...(await afterChange(access.userId, { ...cur, sequence: cur.sequence + 1 }, "CANCEL")));
  const conn = await mailbox(access.userId);
  if (conn && cur.caldavHref) await removeEvent(conn, cur).catch(() => notes.push("Couldn't remove it from your Spacemail calendar."));
  if (cur.activityId) await db.activity.delete({ where: { id: cur.activityId } }).catch(() => {});
  await db.calendarEvent.delete({ where: { id } });
  revalidatePath("/calendar");
  return { ok: true, message: ["Event deleted.", ...notes].join(" ") };
}

/** Pulls and pushes changes with the Spacemail calendar. */
export async function syncMyCalendar(): Promise<EventState> {
  const access = await requireAccess();
  const conn = await mailbox(access.userId);
  if (!conn) return { error: "Connect your Spacemail mailbox in Settings › Email first." };
  try {
    const r = await syncCalendar(conn);
    revalidatePath("/calendar");
    const parts = [r.added && `${r.added} new`, r.updated && `${r.updated} changed`, r.removed && `${r.removed} removed`, r.pushed && `${r.pushed} sent to Spacemail`].filter(Boolean);
    return { ok: true, message: `${parts.length ? `Calendar synced: ${parts.join(", ")}.` : "Calendar is up to date."}${r.done ? "" : " There's more — sync again."}` };
  } catch (e) {
    const error = mailError(e);
    await db.mailboxConnection.update({ where: { id: conn.id }, data: { calendarError: error } });
    return { error: `Calendar sync failed: ${error}` };
  }
}

/** Search box in the event form: leads, contacts, accounts and opportunities you can see. */
export async function searchRecords(q: string): Promise<{ ref: string; label: string; sub: string; email: string | null }[]> {
  const access = await requireAccess();
  const term = q.trim();
  if (term.length < 2) return [];
  const has = { contains: term, mode: "insensitive" as const };
  const own = ownerFilter(access);
  const [leads, contacts, accounts, opps] = await Promise.all([
    can(access, "LEAD", "read") ? db.lead.findMany({ where: { ...own, status: { not: "CONVERTED" }, OR: [{ firstName: has }, { lastName: has }, { company: has }, { email: has }] }, take: 5, select: { id: true, firstName: true, lastName: true, company: true, email: true } }) : [],
    can(access, "CONTACT", "read") ? db.contact.findMany({ where: { ...own, OR: [{ firstName: has }, { lastName: has }, { email: has }] }, take: 5, select: { id: true, firstName: true, lastName: true, email: true, account: { select: { name: true } } } }) : [],
    can(access, "ACCOUNT", "read") ? db.account.findMany({ where: { ...own, name: has }, take: 4, select: { id: true, name: true, city: true } }) : [],
    can(access, "OPPORTUNITY", "read") ? db.opportunity.findMany({ where: { ...own, name: has }, take: 4, select: { id: true, name: true, account: { select: { name: true } } } }) : [],
  ]);
  return [
    ...contacts.map((c) => ({ ref: `contacts:${c.id}`, label: fullName(c), sub: ["Contact", c.account?.name].filter(Boolean).join(" · "), email: c.email })),
    ...leads.map((l) => ({ ref: `leads:${l.id}`, label: fullName(l), sub: ["Lead", l.company].filter(Boolean).join(" · "), email: l.email })),
    ...accounts.map((a) => ({ ref: `accounts:${a.id}`, label: a.name, sub: ["Account", a.city].filter(Boolean).join(" · "), email: null })),
    ...opps.map((o) => ({ ref: `opportunities:${o.id}`, label: o.name, sub: ["Opportunity", o.account?.name].filter(Boolean).join(" · "), email: null })),
  ];
}
