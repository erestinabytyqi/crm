"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { useModalClose } from "./Modal";
import { toast } from "./Toast";
import { createUser, resetPassword, updateUser, type AdminState } from "@/lib/admin-actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

type SetOption = { id: string; name: string; grantable: boolean };

function Sets({ sets, checked }: { sets: SetOption[]; checked: string[] }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-[13px] font-semibold text-gray-700">Permission sets</legend>
      {sets.map((s) => (
        <label key={s.id} className={`flex items-center gap-2.5 text-sm ${s.grantable ? "" : "text-gray-400"}`} title={s.grantable ? undefined : "Has rights you don't have yourself"}>
          <input type="checkbox" name="sets" value={s.id} defaultChecked={checked.includes(s.id)} disabled={!s.grantable} className="h-4 w-4 accent-indigo-600" />
          {s.name}
          {!s.grantable && <span className="text-xs">(you can&apos;t give this)</span>}
        </label>
      ))}
    </fieldset>
  );
}

function Status({ state }: { state: AdminState }) {
  if (state.error) return <p role="alert" className="text-sm text-red-700">{state.error}</p>;
  if (state.message) return <p className="text-sm text-green-700">{state.message}</p>;
  return null;
}

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";
const card = "flex flex-col gap-3.5 rounded-xl border border-gray-200 bg-white p-5";

export function NewUserForm({ roles, sets }: { roles: { id: string; name: string }[]; sets: SetOption[] }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(createUser, {});
  const close = useModalClose();
  useEffect(() => {
    if (state.ok) {
      toast(state.message ?? "Person added");
      close();
    }
  }, [state, close]);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className={label}>Name<input name="name" required className={`${inputCls} font-normal`} /></label>
      <label className={label}>Email<input name="email" type="email" required className={`${inputCls} font-normal`} /></label>
      <label className={label}>
        Temporary password
        <input name="password" type="text" required minLength={10} autoComplete="off" className={`${inputCls} font-normal`} />
        <span className="text-xs font-normal text-gray-500">Share it privately. They must change it after signing in.</span>
      </label>
      <label className={label}>
        Role in the hierarchy
        <select name="roleId" className={`${inputCls} font-normal`}>
          <option value="">Not in hierarchy (admins only)</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
      <Sets sets={sets} checked={[]} />
      <Status state={state} />
      <button disabled={pending} className={btnPrimary}>{pending ? "Adding…" : "Add person"}</button>
    </form>
  );
}

export function UserEditForm({ user, sets }: { user: { id: string; name: string; email: string; active: boolean; setIds: string[] }; sets: SetOption[] }) {
  const [state, action, pending] = useActionState<AdminState, FormData>(updateUser.bind(null, user.id), {});
  const [pwState, pwAction, pwPending] = useActionState<AdminState, FormData>(resetPassword.bind(null, user.id), {});
  const router = useRouter();
  useEffect(() => {
    if (state.ok) toast("Saved");
  }, [state]);
  useEffect(() => {
    if (pwState.ok) toast("Temporary password set");
  }, [pwState]);
  return (
    <>
      <form action={action} className={`${card} animate-in`}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Edit {user.name}</h2>
          <button type="button" onClick={() => router.push("/settings/users", { scroll: false })} className="text-[13px] text-gray-600 hover:text-gray-900">Close</button>
        </div>
        <p className="text-sm text-gray-600">{user.email}</p>
        <label className={label}>Name<input name="name" defaultValue={user.name} required className={`${inputCls} font-normal`} /></label>
        <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="active" defaultChecked={user.active} className="h-4 w-4 accent-indigo-600" />Active (can sign in)</label>
        <Sets sets={sets} checked={user.setIds} />
        <p className="text-xs text-gray-500">To change their role, drag them in Settings › Hierarchy.</p>
        <Status state={state} />
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save"}</button>
      </form>
      <form action={pwAction} className={card}>
        <h2 className="text-base font-semibold">Reset password</h2>
        <label className={label}>New temporary password<input name="password" type="text" required minLength={10} autoComplete="off" className={`${inputCls} font-normal`} /></label>
        <Status state={pwState} />
        <button disabled={pwPending} className={btnSecondary}>{pwPending ? "Saving…" : "Set temporary password"}</button>
      </form>
    </>
  );
}
