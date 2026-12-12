import "server-only";
import { ImapFlow, type FetchMessageObject } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import nodemailer from "nodemailer";
import type { MailboxConnection } from "@prisma/client";
import { recordActivity } from "./activity";
import { decrypt } from "./crypto";
import { db } from "./db";

/** Spacemail's servers (Spaceship). Other IMAP providers can change them under "Advanced". */
export const SPACEMAIL_DEFAULTS = { imapHost: "mail.spacemail.com", imapPort: 993, smtpHost: "mail.spacemail.com", smtpPort: 465 };

export type MailConfig = {
  email: string;
  displayName?: string | null;
  username: string;
  password: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
};

export function configOf(conn: MailboxConnection): MailConfig {
  if (!conn.passwordEnc || !conn.imapHost || !conn.smtpHost) throw new Error("This mailbox isn't fully set up. Connect it again in Settings › Email.");
  return {
    email: conn.email,
    displayName: conn.displayName,
    username: conn.username ?? conn.email,
    password: decrypt(conn.passwordEnc),
    imapHost: conn.imapHost,
    imapPort: conn.imapPort ?? 993,
    smtpHost: conn.smtpHost,
    smtpPort: conn.smtpPort ?? 465,
  };
}

const transport = (c: MailConfig) =>
  nodemailer.createTransport({
    host: c.smtpHost,
    port: c.smtpPort,
    secure: c.smtpPort === 465, // 465 = SSL; 587 = STARTTLS
    requireTLS: c.smtpPort !== 465,
    auth: { user: c.username, pass: c.password },
    connectionTimeout: 10_000,
    greetingTimeout: 8_000,
  });

const imap = (c: MailConfig) =>
  new ImapFlow({
    host: c.imapHost,
    port: c.imapPort,
    secure: c.imapPort === 993,
    auth: { user: c.username, pass: c.password },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 8_000,
    socketTimeout: 20_000,
  });

/** Readable error for the person, without technical noise. */
export function mailError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const code = (e as { code?: string; responseCode?: number; authenticationFailed?: boolean }) ?? {};
  if (code.authenticationFailed || code.code === "EAUTH" || /auth|credentials|login/i.test(msg)) return "The email or password was not accepted. Check them in Spacemail and try again.";
  if (code.code === "ETIMEDOUT" || /timeout/i.test(msg)) return "The mail server did not answer in time. Try again in a minute.";
  if (code.code === "ENOTFOUND" || code.code === "ECONNREFUSED") return "Couldn't reach the mail server. Check the server name and port.";
  return msg.length > 200 ? `${msg.slice(0, 197)}…` : msg;
}

/** Logs in to both servers once, so a wrong password is caught before saving. */
export async function testMailbox(c: MailConfig) {
  await transport(c).verify();
  const client = imap(c);
  await client.connect();
  await client.logout();
}

// ---------- Sending ----------

export async function sendMail(c: MailConfig, msg: { to: string; subject: string; text: string; replyToMessageId?: string | null }) {
  const from = c.displayName ? { name: c.displayName, address: c.email } : c.email;
  const mail = {
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    ...(msg.replyToMessageId ? { inReplyTo: msg.replyToMessageId, references: msg.replyToMessageId } : {}),
  };
  const info = await transport(c).sendMail(mail);

  // Keep a copy in the mailbox's "Sent" folder, like a normal email app does. Best effort.
  try {
    const raw = await new Promise<Buffer>((resolve, reject) => {
      nodemailer
        .createTransport({ streamTransport: true, buffer: true, newline: "unix" })
        .sendMail({ ...mail, messageId: info.messageId, date: new Date() }, (err, res) => (err ? reject(err) : resolve(res!.message as Buffer)));
    });
    const client = imap(c);
    await client.connect();
    const sent = await findSentFolder(client);
    if (sent) await client.append(sent, raw, ["\\Seen"]);
    await client.logout();
  } catch {
    /* the email was still sent */
  }
  return { messageId: info.messageId as string };
}

/** Sends a calendar invitation (or update / cancellation). Email apps show Accept / Decline. */
export async function sendInvite(c: MailConfig, msg: { to: string[]; subject: string; text: string; ics: string; method: "REQUEST" | "CANCEL" }) {
  const from = c.displayName ? { name: c.displayName, address: c.email } : c.email;
  await transport(c).sendMail({
    from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    icalEvent: { method: msg.method, filename: msg.method === "CANCEL" ? "cancel.ics" : "invite.ics", content: msg.ics },
  });
}

async function findSentFolder(client: ImapFlow): Promise<string | null> {
  const boxes = await client.list();
  return (boxes.find((b) => b.specialUse === "\\Sent") ?? boxes.find((b) => /^(sent|sent items|sent messages|gesendet)$/i.test(b.name)))?.path ?? null;
}

// ---------- Syncing ----------

const BOUNCE_FROM = /mailer-daemon|postmaster|mail delivery (sub)?system/i;
const BOUNCE_SUBJECT = /undeliver|delivery status notification|delivery (has )?failed|mail delivery failed|returned mail|failure notice|could not be delivered|unzustellbar/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function addresses(a: AddressObject | AddressObject[] | undefined): string[] {
  if (!a) return [];
  return (Array.isArray(a) ? a : [a]).flatMap((o) => o.value.map((v) => v.address?.toLowerCase()).filter((x): x is string => Boolean(x)));
}

type Match = { contactId: string | null; leadId: string | null };

/** Finds the contact (preferred) or lead with this email address. */
async function matchPerson(email: string): Promise<Match | null> {
  const contact = await db.contact.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
  if (contact) return { contactId: contact.id, leadId: null };
  const lead = await db.lead.findFirst({ where: { email: { equals: email, mode: "insensitive" }, status: { not: "CONVERTED" } }, select: { id: true } });
  return lead ? { contactId: null, leadId: lead.id } : null;
}

async function markReplied(m: Match, when: Date) {
  await db.campaignRecipient.updateMany({
    where: { ...(m.contactId ? { contactId: m.contactId } : { leadId: m.leadId }), status: { in: ["SENT", "OPENED"] } },
    data: { status: "REPLIED", repliedAt: when },
  });
}

async function markBounced(m: Match) {
  await db.campaignRecipient.updateMany({
    where: { ...(m.contactId ? { contactId: m.contactId } : { leadId: m.leadId }), status: { in: ["PENDING", "SENT", "OPENED"] } },
    data: { status: "BOUNCED" },
  });
}

const clip = (s: string | undefined | null, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : null);

/** One message → maybe one activity. Returns true when something was logged. */
async function handleMessage(own: string, folder: "inbox" | "sent", msg: FetchMessageObject): Promise<boolean> {
  if (!msg.source) return false;
  const p = await simpleParser(msg.source);
  const when = p.date ?? msg.internalDate ?? new Date();
  const messageId = p.messageId ?? `${folder}-${msg.uid}-${own}`;
  const from = addresses(p.from);
  const to = [...addresses(p.to), ...addresses(p.cc)];
  const subject = clip(p.subject, 200) ?? "(no subject)";
  const text = clip(p.text?.trim(), 20_000);
  const fromLabel = p.from?.text ?? from[0] ?? null;

  if (folder === "inbox") {
    const isBounce = BOUNCE_FROM.test(p.from?.text ?? "") || BOUNCE_SUBJECT.test(p.subject ?? "");
    if (isBounce) {
      // The failed address is in the bounce text; skip our own and the daemon's.
      const found = [...new Set<string>(((p.text ?? "") as string).match(EMAIL_RE)?.map((e) => e.toLowerCase()) ?? [])].filter((e) => e !== own && !BOUNCE_FROM.test(e));
      for (const addr of found) {
        const m = await matchPerson(addr);
        if (!m) continue;
        const reason = clip(((p.text ?? "") as string).match(/(5\d\d[ .-][^\n]{0,160})/)?.[1] ?? "The address does not accept email", 240);
        await recordActivity({
          type: "EMAIL",
          direction: "SENT",
          status: "BOUNCED",
          subject: `Bounced: ${subject.replace(/^(undeliver\w*|delivery status notification[^:]*):?\s*/i, "") || addr}`,
          description: `${addr}: ${reason}`,
          fromAddress: fromLabel,
          toAddress: addr,
          messageId: `${messageId}#${addr}`,
          occurredAt: when,
          ...m,
        });
        await markBounced(m);
        return true;
      }
      return false;
    }
    const sender = from.find((a) => a !== own);
    if (!sender) return false;
    const m = await matchPerson(sender);
    if (!m) return false;
    await recordActivity({ type: "EMAIL", direction: "RECEIVED", subject, body: text, fromAddress: fromLabel, toAddress: to.join(", ") || own, messageId, occurredAt: when, ...m });
    await markReplied(m, when);
    return true;
  }

  // Sent folder: emails you wrote in Spacemail webmail or another app.
  for (const addr of to) {
    if (addr === own) continue;
    const m = await matchPerson(addr);
    if (!m) continue;
    await recordActivity({ type: "EMAIL", direction: "SENT", status: "SENT", subject, body: text, fromAddress: own, toAddress: addr, messageId, occurredAt: when, ...m });
    return true;
  }
  return false;
}

/** Reads new messages from one folder, oldest first, until the time budget runs out. */
async function syncFolder(client: ImapFlow, own: string, folder: "inbox" | "sent", path: string, lastUid: number | null, validity: string | null, deadline: number) {
  const lock = await client.getMailboxLock(path);
  try {
    const box = client.mailbox as { uidValidity?: bigint; uidNext?: number } | false;
    const currentValidity = box && box.uidValidity !== undefined ? String(box.uidValidity) : null;
    let from = validity && currentValidity && validity !== currentValidity ? null : lastUid;
    let uids: number[];
    if (from === null) {
      // First sync: only the last 30 days.
      const since = new Date(Date.now() - 30 * 86_400_000);
      uids = ((await client.search({ since }, { uid: true })) || []) as number[];
    } else {
      uids = ((await client.search({ uid: `${from + 1}:*` }, { uid: true })) || []) as number[];
      uids = uids.filter((u) => u > from!);
    }
    uids.sort((a, b) => a - b);
    let logged = 0;
    let done = true;
    for (const uid of uids) {
      if (Date.now() > deadline) {
        done = false;
        break;
      }
      const msg = await client.fetchOne(String(uid), { uid: true, source: true, internalDate: true }, { uid: true });
      if (msg && (await handleMessage(own, folder, msg))) logged++;
      from = uid;
    }
    if (from === null) from = box && box.uidNext ? box.uidNext - 1 : 0;
    return { lastUid: from, validity: currentValidity, logged, done };
  } finally {
    lock.release();
  }
}

/** Pulls new emails from the inbox and Sent folder and logs them on matching contacts and leads. */
export async function syncMailbox(conn: MailboxConnection, budgetMs = 6_000) {
  const c = configOf(conn);
  const own = c.email.toLowerCase();
  const deadline = Date.now() + budgetMs; // stays inside the hosting time limit; click again for more
  const client = imap(c);
  await client.connect();
  try {
    const inbox = await syncFolder(client, own, "inbox", "INBOX", conn.inboxUid, conn.inboxValidity, deadline);
    const sentPath = await findSentFolder(client);
    const sent = sentPath && Date.now() < deadline ? await syncFolder(client, own, "sent", sentPath, conn.sentUid, conn.sentValidity, deadline) : null;
    await db.mailboxConnection.update({
      where: { id: conn.id },
      data: {
        inboxUid: inbox.lastUid,
        inboxValidity: inbox.validity,
        ...(sent ? { sentUid: sent.lastUid, sentValidity: sent.validity } : {}),
        lastSyncedAt: new Date(),
        lastError: null,
      },
    });
    return { logged: inbox.logged + (sent?.logged ?? 0), done: inbox.done && (sent ? sent.done : !sentPath) };
  } finally {
    await client.logout().catch(() => {});
  }
}
