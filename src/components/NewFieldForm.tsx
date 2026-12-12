"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createField, type ActionState } from "@/lib/actions";
import { btnPrimary, inputCls } from "./ui";
import { useModalClose } from "./Modal";
import { toast } from "./Toast";

const TYPES = [
  ["TEXT", "Text"], ["LONG_TEXT", "Long text"], ["NUMBER", "Number"], ["CURRENCY", "Currency"], ["DATE", "Date"], ["PICKLIST", "Picklist"],
  ["MULTI_SELECT", "Multi-select"], ["CHECKBOX", "Checkbox"], ["EMAIL", "Email"], ["PHONE", "Phone"], ["URL", "URL"],
] as const;

export function NewFieldForm({ object, objectName, used, max }: { object: string; objectName: string; used: number; max: number }) {
  const [type, setType] = useState("TEXT");
  const [state, action, pending] = useActionState<ActionState, FormData>(createField, {});
  const ref = useRef<HTMLFormElement>(null);
  const close = useModalClose();
  useEffect(() => {
    if (state.ok) {
      toast("Field created");
      close();
    }
  }, [state, close]);
  const full = used >= max;

  return (
    <form ref={ref} action={action} aria-label="New field" className="flex flex-col gap-3.5">
      <input type="hidden" name="object" value={object} />
      <input type="hidden" name="type" value={type} />
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
        Field label
        <input name="label" required maxLength={60} placeholder="e.g. Billing cycle" className={`${inputCls} font-normal`} />
      </label>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Type</legend>
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map(([v, l]) => (
            <button
              key={v}
              type="button"
              aria-pressed={type === v}
              onClick={() => setType(v)}
              className={`h-9 rounded-lg border px-2.5 text-[13px] ${type === v ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800" : "border-gray-200 bg-white font-medium text-gray-700"}`}
            >
              {l}
            </button>
          ))}
        </div>
      </fieldset>
      {(type === "PICKLIST" || type === "MULTI_SELECT") && (
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
          Options (comma separated)
          <input name="options" placeholder="Monthly, Yearly, One-off project" className={`${inputCls} font-normal`} />
        </label>
      )}
      <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="required" className="h-4 w-4 accent-indigo-600" />Required</label>
      <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="reportable" defaultChecked className="h-4 w-4 accent-indigo-600" />Can be used in lists, filters and reports</label>
      <p className="rounded-lg bg-gray-50 px-3 py-2.5 text-xs text-gray-600">
        {full ? `${objectName} already has ${max} custom fields.` : `This will be custom field ${used + 1} of ${max} for ${objectName}.`}
      </p>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending || full} className={btnPrimary}>{pending ? "Creating…" : "Create field"}</button>
    </form>
  );
}
