"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordActivity } from "./activity";
import { audit } from "./auth";
import { encrypt } from "./crypto";
import { db } from "./db";
import { configOf, mailError, sendMail, SPACEMAIL_DEFAULTS, syncMailbox, testMailbox } from "./mail";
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
