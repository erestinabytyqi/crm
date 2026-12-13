import { ConfirmDelete } from "@/components/ConfirmDelete";
import { CalendarSyncButton, ConnectMailboxForm, SyncButton } from "@/components/MailForms";
import { MailImport } from "@/components/MailImport";
import { ModalButton } from "@/components/Modal";
import { Card, Chip, btnPrimary, btnSecondary } from "@/components/ui";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import { SPACEMAIL_DEFAULTS } from "@/lib/mail";
import { disconnectMailbox } from "@/lib/mail-actions";
import { requireAccess } from "@/lib/permissions";

export default async function EmailSettingsPage() {
  const access = await requireAccess();
  const [mine, user] = await Promise.all([
    db.mailboxConnection.findUnique({ where: { userId: access.userId } }),
    db.user.findUnique({ where: { id: access.userId }, select: { email: true, name: true } }),
  ]);
  const defaults = {
    email: mine?.email ?? user?.email,
    displayName: mine?.displayName ?? user?.name,
    imapHost: mine?.imapHost ?? SPACEMAIL_DEFAULTS.imapHost,
    imapPort: mine?.imapPort ?? SPACEMAIL_DEFAULTS.imapPort,
    smtpHost: mine?.smtpHost ?? SPACEMAIL_DEFAULTS.smtpHost,
    smtpPort: mine?.smtpPort ?? SPACEMAIL_DEFAULTS.smtpPort,
  };

  return (
    <div className="flex max-w-[920px] flex-col gap-5">
      <Card title="Your mailbox">
        <p className="text-sm text-gray-600">
          Connect your Spacemail mailbox to send emails from contacts and leads, log their replies automatically, and flag addresses that bounce.
          Each person connects their own mailbox.
        </p>
        <div className={`flex flex-wrap items-center gap-3.5 rounded-xl border p-4 ${mine ? "border-indigo-300 ring-4 ring-indigo-50" : "border-gray-200"}`}>
          <div className="min-w-0 flex-[1_1_260px]">
            <div className="flex items-center gap-2 text-[15px] font-semibold">
              Spacemail
              {mine ? (mine.lastError ? <Chip color="red">Needs attention</Chip> : <Chip color="green">Connected</Chip>) : <Chip>Not connected</Chip>}
            </div>
            <div className="text-[13px] text-gray-600">
              {mine ? `${mine.email} · ${mine.lastSyncedAt ? `last synced ${ago(mine.lastSyncedAt)}` : "not synced yet"}` : "Send, log replies and flag bounces"}
            </div>
            {mine?.lastError && <div className="mt-1 text-[13px] text-red-700">{mine.lastError}</div>}
          </div>
          {mine && <SyncButton />}
          {mine && (
            <ModalButton label="Import contacts & emails" title="Import from Spacemail" width={860} className={btnSecondary}>
              <MailImport />
            </ModalButton>
          )}
          <ModalButton label={mine ? "Change" : "Connect Spacemail"} title="Connect Spacemail" width={520} className={mine ? btnSecondary : btnPrimary}>
            <ConnectMailboxForm defaults={defaults} />
          </ModalButton>
          {mine && <ConfirmDelete action={disconnectMailbox} what={mine.email} label="Disconnect" message={`The CRM stops sending and syncing with ${mine.email}. Emails already logged stay.`} className={btnSecondary} />}
        </div>
      </Card>

      <Card title="Your calendar">
        <div className={`flex flex-wrap items-center gap-3.5 rounded-xl border p-4 ${mine?.caldavUrl ? "border-indigo-300 ring-4 ring-indigo-50" : "border-gray-200"}`}>
          <div className="min-w-0 flex-[1_1_260px]">
            <div className="flex items-center gap-2 text-[15px] font-semibold">
              Spacemail calendar
              {!mine ? <Chip>Connect the mailbox first</Chip> : mine.calendarError ? <Chip color="red">Needs attention</Chip> : mine.caldavUrl ? <Chip color="green">Syncing</Chip> : <Chip>Not synced yet</Chip>}
            </div>
            <div className="text-[13px] text-gray-600">
              {mine
                ? `Two-way: events you add here appear in Spacemail and on your phone, and Spacemail events show here.${mine.calendarSyncedAt ? ` Last synced ${ago(mine.calendarSyncedAt).toLowerCase()}.` : ""}`
                : "Uses the same login as your mailbox (caldav.spacemail.com)."}
            </div>
            {mine?.calendarError && <div className="mt-1 text-[13px] text-red-700">{mine.calendarError}</div>}
          </div>
          {mine && <CalendarSyncButton />}
        </div>
      </Card>

      <Card title="How it works">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-gray-700">
          <li><strong>Send:</strong> open a contact or lead and click “Send email”. It goes out from your mailbox, lands in your Sent folder and is logged in Activity.</li>
          <li><strong>Replies:</strong> “Sync now” reads new emails in your inbox and Sent folder. Emails from or to a contact or lead are logged on that record. Other emails are ignored.</li>
          <li><strong>Bounces:</strong> “Undelivered” messages flag the contact as bounced, so campaigns skip them.</li>
          <li><strong>Calendar:</strong> syncs automatically when you open the Calendar (at most every 5 minutes), or with “Sync calendar”. Invitations go out from your mailbox.</li>
          <li>The first email sync looks back 30 days.</li>
        </ul>
      </Card>
    </div>
  );
}
