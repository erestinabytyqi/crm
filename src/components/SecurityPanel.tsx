"use client";

import { useActionState, useState, useTransition } from "react";
import { changePassword, confirmTwoStep, disableTwoStep, startTwoStep, type FormState } from "@/lib/auth-actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const card = "flex flex-col gap-3.5 rounded-xl border border-gray-200 bg-white p-5";
const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";

export function SecurityPanel({ twoStepOn, mustChange }: { twoStepOn: boolean; mustChange: boolean }) {
  const [pw, pwAction, pwPending] = useActionState<FormState, FormData>(changePassword, {});
  const [confirm, confirmAction, confirmPending] = useActionState<FormState, FormData>(confirmTwoStep, {});
  const [off, offAction, offPending] = useActionState<FormState, FormData>(disableTwoStep, {});
  const [setup, setSetup] = useState<FormState | null>(null);
  const [starting, start] = useTransition();
  const enabled = (twoStepOn && !off.ok) || confirm.ok;

  return (
    <div className="flex max-w-[460px] flex-[1_1_360px] flex-col gap-5">
      <form action={pwAction} className={`${card} ${mustChange && !pw.ok ? "border-amber-300 ring-4 ring-amber-50" : ""}`}>
        <h2 className="text-base font-semibold">{mustChange && !pw.ok ? "Choose your own password" : "Change password"}</h2>
        <label className={label}>Current password<input name="current" type="password" required autoComplete="current-password" className={`${inputCls} font-normal`} /></label>
        <label className={label}>New password (10+ characters, with a number)<input name="next" type="password" required minLength={10} autoComplete="new-password" className={`${inputCls} font-normal`} /></label>
        {pw.error && <p role="alert" className="text-sm text-red-700">{pw.error}</p>}
        {pw.ok && <p className="text-sm text-green-700">Password changed. Other devices were signed out.</p>}
        <button disabled={pwPending} className={btnPrimary}>{pwPending ? "Saving…" : "Change password"}</button>
      </form>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Two-step verification</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${enabled ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{enabled ? "On" : "Off"}</span>
        </div>
        {enabled ? (
          <form action={offAction} className="flex flex-col gap-3">
            <p className="text-sm text-gray-600">Every sign-in asks for a code from your authenticator app.</p>
            <label className={label}>Password to turn it off<input name="password" type="password" required className={`${inputCls} font-normal`} /></label>
            {off.error && <p role="alert" className="text-sm text-red-700">{off.error}</p>}
            <button disabled={offPending} className={btnSecondary}>Turn off</button>
          </form>
        ) : setup?.qr ? (
          <form action={confirmAction} className="flex flex-col gap-3">
            <p className="text-sm text-gray-600">Scan this with Google Authenticator, Microsoft Authenticator or 1Password, then enter the 6-digit code.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={setup.qr} alt="QR code for your authenticator app" width={220} height={220} className="self-center rounded-lg border border-gray-200" />
            <p className="break-all text-center font-mono text-xs text-gray-500">Can&apos;t scan? Key: {setup.secret}</p>
            <label className={label}>Code from the app<input name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={7} className={`${inputCls} font-normal`} /></label>
            {confirm.error && <p role="alert" className="text-sm text-red-700">{confirm.error}</p>}
            <button disabled={confirmPending} className={btnPrimary}>Turn on</button>
          </form>
        ) : (
          <>
            <p className="text-sm text-gray-600">Protect your account with a code from your phone, even if someone learns your password.</p>
            <button disabled={starting} onClick={() => start(async () => setSetup(await startTwoStep()))} className={btnPrimary}>
              {starting ? "Preparing…" : "Set up two-step verification"}
            </button>
          </>
        )}
      </section>
    </div>
  );
}
