"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { createPermissionSet, deletePermissionSet, savePermissionSet, type AdminState } from "@/lib/admin-actions";
import { useEffect } from "react";
import { useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

type Rights = Partial<Record<"read" | "create" | "edit" | "delete", boolean>>;
type SetData = {
  id: string; name: string; description: string; objects: Partial<Record<string, Rights>>;
  viewAllData: boolean; manageUsers: boolean; manageSettings: boolean; users: number;
};

const OBJECTS = [["LEAD", "Leads"], ["ACCOUNT", "Accounts"], ["CONTACT", "Contacts"], ["OPPORTUNITY", "Opportunities"], ["CAMPAIGN", "Campaigns"]] as const;
const ACTIONS = ["read", "create", "edit", "delete"] as const;
const SYSTEM = [
  ["viewAllData", "View all data", "Sees and edits every record, not just their part of the hierarchy"],
  ["manageUsers", "Manage users", "Adds and edits anyone and changes the whole hierarchy"],
  ["manageSettings", "Manage settings", "Custom fields, account settings, and (with Manage users) permission sets"],
] as const;

export function PermissionSetForm({ set }: { set: SetData | null }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<AdminState, FormData>(savePermissionSet.bind(null, set?.id ?? null), {});
  useEffect(() => {
    if (state.ok) toast("Permission set saved");
  }, [state]);
  return (
    <form action={action} className="animate-in flex min-w-0 flex-[999_1_560px] flex-col gap-5 rounded-xl border border-gray-200 bg-white p-6">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3.5">
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
          Name<input name="name" defaultValue={set?.name} required className={`${inputCls} font-normal`} />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
          Description<input name="description" defaultValue={set?.description} className={`${inputCls} font-normal`} />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="crm-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: "36%" }}>Object</th>
              {ACTIONS.map((a) => <th key={a} scope="col" style={{ width: "16%" }} className="capitalize">{a}</th>)}
            </tr>
          </thead>
          <tbody>
            {OBJECTS.map(([key, label]) => (
              <tr key={key}>
                <th scope="row" style={{ background: "#fff", color: "#111827", fontSize: 14, borderBottomColor: "#f1f2f4" }}>{label}</th>
                {ACTIONS.map((a) => (
                  <td key={a}>
                    <input type="checkbox" name={`${key}.${a}`} defaultChecked={Boolean(set?.objects?.[key]?.[a])} aria-label={`${label}: ${a}`} className="h-[18px] w-[18px] accent-indigo-600" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="-mt-2 text-xs text-gray-500">Create, edit or delete automatically include read.</p>

      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-1 text-[13px] font-semibold text-gray-700">Admin rights</legend>
        {SYSTEM.map(([key, label, help]) => (
          <label key={key} className="flex items-start gap-3">
            <input type="checkbox" name={key} defaultChecked={Boolean(set?.[key])} className="mt-0.5 h-[18px] w-[18px] accent-indigo-600" />
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className="block text-[13px] text-gray-600">{help}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {state.error && <p role="alert" className="mr-auto text-sm text-red-700">{state.error}</p>}
        {set && set.users === 0 && (
          <button type="button" onClick={async () => { await deletePermissionSet(set.id); router.push("/settings/permissions"); }} className={btnSecondary}>Delete</button>
        )}
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : set ? "Save" : "Create permission set"}</button>
      </div>
    </form>
  );
}

export function NewPermissionSetForm() {
  const [state, action, pending] = useActionState<AdminState, FormData>(createPermissionSet, {});
  const close = useModalClose();
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
        Name<input name="name" required autoFocus placeholder="e.g. Freelancer" className={`${inputCls} font-normal`} />
      </label>
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
        Description<input name="description" placeholder="What this set is for" className={`${inputCls} font-normal`} />
      </label>
      <p className="text-xs text-gray-500">It starts with no rights. You tick the boxes on the next screen.</p>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create"}</button>
      </div>
    </form>
  );
}
