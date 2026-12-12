"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createListView, type ActionState } from "@/lib/actions";
import { btnPrimary, btnSecondary, inputCls } from "./ui";
import { useInModal, useModalClose } from "./Modal";

type Props = {
  slug: string;
  filterFields: { key: string; label: string; options?: string[] }[];
  columns: { key: string; label: string }[];
};

const OPS = [
  { value: "equals", label: "is" },
  { value: "not", label: "is not" },
  { value: "contains", label: "contains" },
  { value: "gt", label: "greater than" },
  { value: "lt", label: "less than" },
];

export function NewListForm({ slug, filterFields, columns }: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createListView.bind(null, slug), {});
  const [rows, setRows] = useState(1);
  const inModal = useInModal();
  const close = useModalClose();

  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
        List name
        <input name="name" required placeholder="e.g. Hot leads from AI campaigns" className={`${inputCls} font-normal`} />
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[13px] font-semibold text-gray-700">Filters · show records where all match</legend>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="animate-in grid grid-cols-3 gap-2">
            <select name="filter.field" aria-label="Field" className={inputCls}>
              {filterFields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <select name="filter.op" aria-label="Operator" className={inputCls}>
              {OPS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <input name="filter.value" aria-label="Value" placeholder="Value (e.g. NEW, 75, AI campaign)" className={inputCls} />
          </div>
        ))}
        <button type="button" onClick={() => setRows((n) => n + 1)} className="self-start text-[13px] font-semibold text-indigo-600">
          + Add filter
        </button>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-gray-700">Columns</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
          {columns.map((c, i) => (
            <label key={c.key} className="flex items-center gap-2.5 rounded-lg border border-gray-200 px-2.5 py-2 text-sm">
              <input type="checkbox" name="columns" value={c.key} defaultChecked={i < 6} className="h-4 w-4 accent-indigo-600" />
              {c.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-center justify-end gap-2.5">
        {state.error && <p className="mr-auto text-sm text-red-700">{state.error}</p>}
        {inModal ? (
          <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        ) : (
          <Link href={`/${slug}`} className={btnSecondary}>Cancel</Link>
        )}
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save list"}</button>
      </div>
    </form>
  );
}
