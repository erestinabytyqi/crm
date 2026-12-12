"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import type { FieldDefinition } from "@prisma/client";
import type { ActionState } from "@/lib/actions";
import type { FieldSpec, Row } from "@/lib/objects";
import { useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

type Props = {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  fields: FieldSpec[];
  customDefs: FieldDefinition[];
  accounts: { id: string; name: string }[];
  owners: { id: string; name: string }[];
  currentUserId: string;
  values?: Row;
  cancelHref: string;
  /** page: full page · modal: inside a pop-up · inline: replaces the Details card on a record page */
  variant?: "page" | "modal" | "inline";
};

const pretty = (v: string) => (v === "PROPOSAL" ? "Proposal sent" : v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, " "));

function toInputValue(v: unknown, type: string): string {
  if (v === null || v === undefined) return "";
  if (type === "date" || type === "DATE") return new Date(String(v)).toISOString().slice(0, 10);
  return String(v);
}

const labelCls = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";

export function RecordForm({ action, fields, customDefs, accounts, owners, currentUserId, values = {}, cancelHref, variant = "page" }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const custom = (values.custom ?? {}) as Row;
  const closeModal = useModalClose();
  const router = useRouter();
  const path = usePathname();

  // Inline edit: after saving, leave edit mode and confirm.
  useEffect(() => {
    if (variant === "inline" && state.ok) {
      toast("Saved");
      router.replace(path, { scroll: false });
    }
  }, [state, variant, router, path]);

  const grid = variant === "page" ? "grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-4" : "grid grid-cols-1 gap-4 sm:grid-cols-2";
  const box = variant === "page" ? "rounded-xl border border-gray-200 bg-white p-6" : "";

  return (
    <form action={formAction} className={`flex flex-col gap-5 ${variant === "page" ? "max-w-[920px]" : ""}`}>
      {variant === "inline" && <input type="hidden" name="_inline" value="1" />}
      <section className={`${grid} ${box}`}>
        {fields.map((f) => (
          <label key={f.key} className={`${labelCls} ${f.type === "longtext" ? "col-span-full" : ""}`}>
            <span>
              {f.label}
              {f.required && <span className="text-red-700"> *</span>}
            </span>
            {f.type === "longtext" ? (
              <textarea name={f.key} rows={4} defaultValue={toInputValue(values[f.key], f.type)} className={`${inputCls} h-auto py-2.5 font-normal`} />
            ) : f.type === "select" ? (
              <select name={f.key} defaultValue={toInputValue(values[f.key], f.type) || f.options?.[0]} className={`${inputCls} font-normal`}>
                {f.options?.map((o) => (
                  <option key={o} value={o}>{pretty(o)}</option>
                ))}
              </select>
            ) : f.type === "account" ? (
              <select name={f.key} defaultValue={toInputValue(values[f.key], f.type)} className={`${inputCls} font-normal`}>
                <option value="">No account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            ) : f.type === "owner" ? (
              <select name={f.key} defaultValue={toInputValue(values[f.key], f.type) || currentUserId} className={`${inputCls} font-normal`}>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            ) : f.type === "checkbox" ? (
              <input type="checkbox" name={f.key} defaultChecked={values[f.key] ?? true} className="h-5 w-5 accent-indigo-600" />
            ) : (
              <input
                name={f.key}
                required={f.required}
                type={{ number: "number", currency: "number", date: "date", email: "email", phone: "tel", url: "text" }[f.type as string] ?? "text"}
                step={f.type === "currency" ? "0.01" : undefined}
                defaultValue={toInputValue(values[f.key], f.type)}
                className={`${inputCls} font-normal`}
              />
            )}
          </label>
        ))}
      </section>

      {customDefs.length > 0 && (
        <section className={`flex flex-col gap-4 ${box}`}>
          <h2 className="text-base font-semibold">Your fields</h2>
          <div className={grid}>
            {customDefs.map((d) => {
              const name = `custom.${d.key}`;
              const v = custom[d.key];
              const options = (d.options ?? []) as unknown as string[];
              return (
                <label key={d.id} className={`${labelCls} ${d.type === "LONG_TEXT" ? "col-span-full" : ""}`}>
                  <span>
                    {d.label}
                    {d.required && <span className="text-red-700"> *</span>}
                  </span>
                  {d.type === "LONG_TEXT" ? (
                    <textarea name={name} rows={3} defaultValue={toInputValue(v, d.type)} className={`${inputCls} h-auto py-2.5 font-normal`} />
                  ) : d.type === "PICKLIST" ? (
                    <select name={name} defaultValue={toInputValue(v, d.type)} className={`${inputCls} font-normal`}>
                      <option value="">—</option>
                      {options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : d.type === "MULTI_SELECT" ? (
                    <select name={name} multiple defaultValue={(v as string[]) ?? []} className={`${inputCls} h-24 py-1 font-normal`}>
                      {options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : d.type === "CHECKBOX" ? (
                    <input type="checkbox" name={name} defaultChecked={Boolean(v)} className="h-5 w-5 accent-indigo-600" />
                  ) : (
                    <input
                      name={name}
                      required={d.required}
                      type={{ NUMBER: "number", CURRENCY: "number", DATE: "date", EMAIL: "email", PHONE: "tel", URL: "url" }[d.type as string] ?? "text"}
                      step={d.type === "CURRENCY" ? "0.01" : undefined}
                      defaultValue={toInputValue(v, d.type)}
                      className={`${inputCls} font-normal`}
                    />
                  )}
                </label>
              );
            })}
          </div>
        </section>
      )}

      <div className={`flex items-center justify-end gap-2.5 ${variant === "modal" ? "sticky bottom-0 -mx-6 -mb-5 border-t border-gray-100 bg-white px-6 py-4" : ""}`}>
        {state.error && <p role="alert" className="animate-in mr-auto text-sm text-red-700">{state.error}</p>}
        {variant === "modal" ? (
          <button type="button" onClick={closeModal} className={btnSecondary}>Cancel</button>
        ) : variant === "inline" ? (
          <button type="button" onClick={() => router.replace(path, { scroll: false })} className={btnSecondary}>Cancel</button>
        ) : (
          <Link href={cancelHref} className={btnSecondary}>Cancel</Link>
        )}
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}
