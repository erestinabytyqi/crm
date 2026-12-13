"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordActivity } from "./activity";
import { audit } from "./auth";
import { encrypt } from "./crypto";
import { db } from "./db";
import { configOf, importBatch, isPublicDomain, mailError, scanMailbox, sendMail, SPACEMAIL_DEFAULTS, syncMailbox, testMailbox, type FoundPerson, type ImportCursor } from "./mail";
import { can, reachesOwner, requireAccess } from "./permissions";

export type MailState = { error?: string; ok?: boolean; message?: string };

// ---------- Connect / disconnect (Settings › Email) ----------

const connectSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter your full email address"),
  password: z.string().min(1, "Enter the mailbox password"),
  displayName: z.string().trim().max(80).optional(),
  imapHost: z.string().trim().max(120).optional(),
  imapPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpHost: z.string().trim().max(120).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
});

export async function connectMailbox(_prev: MailState, form: FormData): Promise<MailState> {
  const access = await requireAccess();
  const raw = Object.fromEntries([...form.entries()].filter(([, v]) => v !== ""));
  const parsed = connectSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the fields" };
  const d = parsed.data;
  const cfg = {
    email: d.email,
    displayName: d.displayName || null,
    username: d.email,
    password: d.password,
    imapHost: d.imapHost || SPACEMAIL_DEFAULTS.imapHost,
    imapPort: d.imapPort ?? SPACEMAIL_DEFAULTS.imapPort,
    smtpHost: d.smtpHost || SPACEMAIL_DEFAULTS.smtpHost,
    smtpPort: d.smtpPort ?? SPACEMAIL_DEFAULTS.smtpPort,
  };

  const taken = await db.mailboxConnection.findUnique({ where: { email: cfg.email } });
  if (taken && taken.userId !== access.userId) return { error: "This mailbox is already connected by someone else." };

  try {
    await testMailbox(cfg);
  } catch (e) {
    return { error: mailError(e) };
  }

  const data = {
    provider: "spacemail",
    email: cfg.email,
    displayName: cfg.displayName,
    username: cfg.username,
    passwordEnc: encrypt(cfg.password),
    imapHost: cfg.imapHost,
    imapPort: cfg.imapPort,
    smtpHost: cfg.smtpHost,
    smtpPort: cfg.smtpPort,
    lastError: null,
  };
  const mine = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  const changedMailbox = mine && mine.email !== cfg.email;
  if (mine) {
    await db.mailboxConnection.update({
      where: { id: mine.id },
      data: { ...data, ...(changedMailbox ? { inboxUid: null, inboxValidity: null, sentUid: null, sentValidity: null, lastSyncedAt: null } : {}) },
    });
  } else if (taken) {
    await db.mailboxConnection.update({ where: { id: taken.id }, data: { ...data, userId: access.userId } });
  } else {
    await db.mailboxConnection.create({ data: { ...data, userId: access.userId } });
  }
  await audit(access.userId, "mailbox.connect", cfg.email);
  revalidatePath("/", "layout");
  return { ok: true, message: "Mailbox connected. Click “Sync now” to pull in your emails." };
}

export async function disconnectMailbox() {
  const access = await requireAccess();
  const mine = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  if (mine) {
    await db.mailboxConnection.delete({ where: { id: mine.id } });
    await audit(access.userId, "mailbox.disconnect", mine.email);
  }
  revalidatePath("/", "layout");
}

// ---------- Sync ----------

export async function syncNow(): Promise<MailState> {
  const access = await requireAccess();
  const conn = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  if (!conn) return { error: "Connect your mailbox first." };
  try {
    const { logged, done } = await syncMailbox(conn);
    revalidatePath("/", "layout");
    const what = logged === 0 ? "No new emails from your contacts or leads." : `Logged ${logged} new ${logged === 1 ? "email" : "emails"}.`;
    return { ok: true, message: done ? what : `${what} There are more — click Sync now again.` };
  } catch (e) {
    const error = mailError(e);
    await db.mailboxConnection.update({ where: { id: conn.id }, data: { lastError: error } });
    return { error };
  }
}

// ---------- Send from a contact or lead ----------

const sendSchema = z.object({
  subject: z.string().trim().min(1, "Add a subject").max(200),
  body: z.string().trim().min(1, "Write your email").max(20_000),
});

export async function sendEmail(slug: "contacts" | "leads", recordId: string, _prev: MailState, form: FormData): Promise<MailState> {
  const access = await requireAccess();
  const key = slug === "contacts" ? "CONTACT" : "LEAD";
  if (!can(access, key, "edit")) return { error: "You don't have permission to email this person." };
  const parsed = sendSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the email" };

  const person =
    slug === "contacts"
      ? await db.contact.findUnique({ where: { id: recordId }, select: { email: true, ownerId: true, emailStatus: true } })
      : await db.lead.findUnique({ where: { id: recordId }, select: { email: true, ownerId: true } });
  if (!person || !reachesOwner(access, person.ownerId)) return { error: "This record doesn't exist or isn't yours." };
  if (!person.email) return { error: "This person has no email address yet. Add one first." };
  if ("emailStatus" in person && person.emailStatus === "BOUNCED") return { error: "This address bounced before. Update the email address first." };

  const conn = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  if (!conn) return { error: "Connect your mailbox in Settings › Email first." };

  try {
    const { messageId } = await sendMail(configOf(conn), { to: person.email, subject: parsed.data.subject, text: parsed.data.body });
    await recordActivity({
      type: "EMAIL",
      direction: "SENT",
      status: "SENT",
      subject: parsed.data.subject,
      body: parsed.data.body,
      fromAddress: conn.email,
      toAddress: person.email,
      messageId,
      contactId: slug === "contacts" ? recordId : null,
      leadId: slug === "leads" ? recordId : null,
    });
  } catch (e) {
    return { error: mailError(e) };
  }
  revalidatePath(`/${slug}/${recordId}`);
  return { ok: true, message: `Email sent to ${person.email}` };
}

// ---------- Import contacts and emails from the mailbox ----------

const PERIODS: Record<string, number> = { "3m": 92, "12m": 366, "3y": 1096, all: 365 * 30 };
const sinceOf = (period: string) => new Date(Date.now() - (PERIODS[period] ?? 366) * 86_400_000);

/** Step 1: who did you email with? Reads only the headers, nothing is saved. */
export async function scanForPeople(period: string): Promise<{ error?: string; people?: FoundPerson[]; messages?: number }> {
  const access = await requireAccess();
  const conn = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  if (!conn) return { error: "Connect your mailbox first." };
  try {
    return await scanMailbox(conn, sinceOf(period));
  } catch (e) {
    return { error: mailError(e) };
  }
}

const peopleSchema = z.array(z.object({ email: z.string().trim().toLowerCase().email(), name: z.string().max(120).default("") })).max(1000);

function splitName(name: string, email: string) {
  const clean = name.replace(/\s*\(.*?\)\s*/g, " ").replace(/[<>"]/g, "").trim();
  if (clean.includes(",")) {
    const [last, first] = clean.split(",").map((x) => x.trim());
    if (first && last) return { firstName: first, lastName: last };
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
  const local = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  const lp = local.split(" ").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  if (parts.length === 1) return { firstName: parts[0], lastName: lp.length >= 2 ? lp[lp.length - 1] : "" };
  return lp.length >= 2 ? { firstName: lp.slice(0, -1).join(" "), lastName: lp[lp.length - 1] } : { firstName: lp[0] ?? email, lastName: "" };
}

/** "mail.nova-dental.com.tr" → "Nova Dental": the company part of a domain, without country endings like .com.tr or .gov.rs */
function companyName(domain: string) {
  const parts = domain.toLowerCase().split(".");
  if (parts.length > 2 && parts[parts.length - 1].length === 2 && /^(com|co|org|net|gov|edu|ac|or|ne|go|gob|gv|nic|mil)$/.test(parts[parts.length - 2])) parts.splice(-2, 2);
  else parts.splice(-1, 1);
  const base = parts[parts.length - 1] ?? domain;
  return base.split(/[-_]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

/** Step 2: create the contacts you picked (and their company accounts). People already in the CRM are skipped. */
export async function importPeople(input: unknown, createAccounts: boolean): Promise<{ error?: string; contacts?: number; accounts?: number }> {
  const access = await requireAccess();
  if (!can(access, "CONTACT", "create")) return { error: "You don't have permission to create contacts." };
  const parsed = peopleSchema.safeParse(input);
  if (!parsed.success) return { error: "Some email addresses aren't valid." };
  const conn = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  const ownDomain = conn?.email.split("@")[1] ?? "";
  const makeAccounts = createAccounts && can(access, "ACCOUNT", "create");
  let contacts = 0;
  let accounts = 0;
  const accountByDomain = new Map<string, string | null>();

  for (const p of parsed.data) {
    const exists =
      (await db.contact.findFirst({ where: { email: { equals: p.email, mode: "insensitive" } }, select: { id: true } })) ||
      (await db.lead.findFirst({ where: { email: { equals: p.email, mode: "insensitive" } }, select: { id: true } }));
    if (exists) continue;
    const domain = p.email.split("@")[1];
    let accountId: string | null = null;
    if (makeAccounts && domain && !isPublicDomain(domain) && domain !== ownDomain) {
      if (!accountByDomain.has(domain)) {
        const found = await db.account.findFirst({ where: { website: { contains: domain, mode: "insensitive" } }, select: { id: true } });
        if (found) accountByDomain.set(domain, found.id);
        else {
          const a = await db.account.create({ data: { name: companyName(domain), website: domain, source: "Email import", ownerId: access.userId } });
          accounts++;
          accountByDomain.set(domain, a.id);
        }
      }
      accountId = accountByDomain.get(domain) ?? null;
    }
    await db.contact.create({ data: { ...splitName(p.name, p.email), email: p.email, accountId, ownerId: access.userId } });
    contacts++;
  }
  await audit(access.userId, "mailbox.importContacts", `${contacts} contacts, ${accounts} accounts`);
  revalidatePath("/contacts");
  revalidatePath("/accounts");
  return { contacts, accounts };
}

/** Step 3: log the emails with your contacts and leads as activity. Call again with the cursor until done. */
export async function importEmails(period: string, cursor: ImportCursor | null) {
  const access = await requireAccess();
  const conn = await db.mailboxConnection.findUnique({ where: { userId: access.userId } });
  if (!conn) return { error: "Connect your mailbox first." };
  try {
    const r = await importBatch(conn, sinceOf(period), cursor ?? { folder: "inbox", after: 0 });
    if (r.done) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    return { error: mailError(e) };
  }
}
