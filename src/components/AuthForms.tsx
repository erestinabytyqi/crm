"use client";

import { useActionState } from "react";
import { login, setupFirstAdmin, verifyCode, type FormState } from "@/lib/auth-actions";
import { btnPrimary, inputCls } from "./ui";

function Input(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
      {label}
      <input {...rest} className={`${inputCls} font-normal`} />
    </label>
  );
}

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(login, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <Input label="Email" name="email" type="email" autoComplete="username" required />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required />
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={btnPrimary}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

export function VerifyForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyCode, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <Input label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={btnPrimary}>{pending ? "Checking…" : "Continue"}</button>
    </form>
  );
}

export function SetupForm({ needsToken }: { needsToken: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(setupFirstAdmin, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      {needsToken && <Input label="Setup code (SETUP_TOKEN)" name="token" type="password" required autoComplete="off" />}
      <Input label="Your name" name="name" required autoComplete="name" />
      <Input label="Email" name="email" type="email" required autoComplete="username" />
      <Input label="Password (10+ characters, with a number)" name="password" type="password" required minLength={10} autoComplete="new-password" />
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create admin account"}</button>
    </form>
  );
}
