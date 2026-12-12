"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { connectMailbox, sendEmail, syncNow, type MailState } from "@/lib/mail-actions";
import { syncMyCalendar } from "@/lib/calendar-actions";
import { ModalButton, useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";

/** Settings › Email: connect (or reconnect) your Spacemail mailbox. */
export function ConnectMailboxForm({ defaults }: { defaults: { email?: string; displayName?: string | null; imapHost: string; imapPort: number; smtpHost: string; smtpPort: number } }) {
  const [state, action, pending] = useActionState<MailState, FormData>(connectMailbox, {});
  const [advanced, setAdvanced] = useState(false);
  const close = useModalClose();
  const router = useRouter();

  useEffect(() => {
    if (state.ok) {
      toast(state.message ?? "Mailbox connected");
      close();
      router.refresh();
    }
  }, [state, close, router]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-sm text-gray-600">
        Use the same email and password you use to sign in to Spacemail webmail. The password is stored encrypted and is only used to send and read your email.
      </p>
      <label className={label}>
        Email address
        <input name="email" type="email" required defaultValue={defaults.email} autoComplete="username" placeholder="you@codeitbitbybit.com" className={inputCls} />
      </label>
      <label className={label}>
        Mailbox password
        <input name="password" type="password" required autoComplete="current-password" className={inputCls} />
      </label>
      <label className={label}>
        Your name on emails <span className="font-normal text-gray-500">(optional)</span>
        <input name="displayName" defaultValue={defaults.displayName ?? ""} placeholder="e.g. Erestine Bytyqi" className={inputCls} />
      </label>

      <button type="button" onClick={() => setAdvanced((a) => !a)} className="self-start text-[13px] font-semibold text-indigo-600" aria-expanded={advanced}>
        {advanced ? "Hide" : "Show"} server settings
      </button>
      {advanced && (
        <div className="animate-in grid grid-cols-[1fr_110px] gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
          <label className={label}>Incoming (IMAP) server<input name="imapHost" defaultValue={defaults.imapHost} className={inputCls} /></label>
          <label className={label}>Port<input name="imapPort" type="number" defaultValue={defaults.imapPort} className={inputCls} /></label>
          <label className={label}>Outgoing (SMTP) server<input name="smtpHost" defaultValue={defaults.smtpHost} className={inputCls} /></label>
          <label className={label}>Port<input name="smtpPort" type="number" defaultValue={defaults.smtpPort} className={inputCls} /></label>
          <p className="col-span-2 text-xs text-gray-500">Spacemail: mail.spacemail.com, IMAP 993 and SMTP 465. Only change these for another provider.</p>
        </div>
      )}

      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Checking login…" : "Connect mailbox"}</button>
      </div>
    </form>
  );
}

/** Pulls new emails from the mailbox and logs them. */
export function SyncButton({ className = btnSecondary }: { className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() =>
        start(async () => {
          const res = await syncNow();
          if (res.error) toast(res.error, "error");
          else toast(res.message ?? "Synced");
          router.refresh();
        })
      }
    >
      {pending ? "Syncing…" : "Sync now"}
    </button>
  );
}

/** Syncs the Spacemail calendar now. */
export function CalendarSyncButton({ className = btnSecondary }: { className?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={() =>
        start(async () => {
          const res = await syncMyCalendar();
          if (res.error) toast(res.error, "error");
          else toast(res.message ?? "Calendar synced");
          router.refresh();
        })
      }
    >
      {pending ? "Syncing…" : "Sync calendar"}
    </button>
  );
}

function ComposeForm({ slug, recordId, to }: { slug: "contacts" | "leads"; recordId: string; to: string }) {
  const [state, action, pending] = useActionState<MailState, FormData>(sendEmail.bind(null, slug, recordId), {});
  const close = useModalClose();
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      toast(state.message ?? "Email sent");
      close();
      router.refresh();
    }
  }, [state, close, router]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="text-sm"><span className="text-gray-500">To </span><strong>{to}</strong></div>
      <label className={label}>
        Subject
        <input name="subject" required maxLength={200} className={inputCls} />
      </label>
      <label className={label}>
        Message
        <textarea name="body" required rows={10} className={`${inputCls} h-auto resize-y py-2.5`} />
      </label>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>}
      <div className="flex items-center justify-end gap-2.5">
        <span className="mr-auto text-xs text-gray-500">Sent from your mailbox and logged in Activity.</span>
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Sending…" : "Send email"}</button>
      </div>
    </form>
  );
}

/** "Send email" button on a contact or lead. */
export function SendEmailButton({ slug, recordId, to, name }: { slug: "contacts" | "leads"; recordId: string; to: string; name: string }) {
  return (
    <ModalButton label="Send email" title={`Email ${name}`} width={620} className={btnPrimary}>
      <ComposeForm slug={slug} recordId={recordId} to={to} />
    </ModalButton>
  );
}
