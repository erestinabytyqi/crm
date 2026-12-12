"use client";

import { useActionState, useEffect } from "react";
import { toast } from "./Toast";
import { saveSettings, type ActionState } from "@/lib/actions";
import { btnPrimary, inputCls } from "./ui";

const GROUPS: { title: string; fields: [string, string][] }[] = [
  { title: "Your profile", fields: [["name", "Full name"], ["email", "Email"], ["phone", "Phone"], ["jobTitle", "Job title"]] },
  { title: "Business", fields: [["businessName", "Business name"], ["services", "Services"], ["website", "Website"], ["taxNumber", "VAT / tax number"]] },
  { title: "Region & formats", fields: [["currency", "Currency (e.g. EUR)"], ["timeZone", "Time zone (e.g. Europe/Belgrade)"], ["dateFormat", "Date format (e.g. 31.12.2026)"]] },
];

export function AccountSettingsForm({ values }: { values: Record<string, string> }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveSettings, {});
  useEffect(() => {
    if (state.ok) toast("Settings saved");
  }, [state]);
  return (
    <form action={action} className="flex max-w-[920px] flex-col gap-5">
      {GROUPS.map((g) => (
        <section key={g.title} className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="text-base font-semibold">{g.title}</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3.5">
            {g.fields.map(([key, label]) => (
              <label key={key} className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
                {label}
                <input name={key} defaultValue={values[key] ?? ""} className={`${inputCls} font-normal`} />
              </label>
            ))}
          </div>
        </section>
      ))}
      <div className="flex items-center justify-end gap-3">
        {state.error && <p role="alert" className="mr-auto text-sm text-red-700">{state.error}</p>}
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  );
}
