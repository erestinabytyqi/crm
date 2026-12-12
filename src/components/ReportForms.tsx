"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { createReport, saveReport, type RState } from "@/lib/report-actions";
import { useInModal, useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";

export function NewReportForm({ objects }: { objects: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<RState, FormData>(createReport, {});
  const inModal = useInModal();
  const close = useModalClose();
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className={label}>Report name<input name="name" required autoFocus placeholder="e.g. Opportunities by stage" className={`${inputCls} font-normal`} /></label>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Report on</legend>
        <div className="grid grid-cols-2 gap-2">
          {objects.map((o, i) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-gray-200 p-3 text-sm font-medium has-[:checked]:border-indigo-300 has-[:checked]:bg-indigo-50">
              <input type="radio" name="object" value={o.key} defaultChecked={i === 0} className="accent-indigo-600" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>Folder<input name="folder" placeholder="My reports" className={`${inputCls} font-normal`} /></label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex justify-end gap-2.5">
        {inModal ? <button type="button" onClick={close} className={btnSecondary}>Cancel</button> : <Link href="/reports" className={btnSecondary}>Cancel</Link>}
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create report"}</button>
      </div>
    </form>
  );
}

type Field = { key: string; label: string };
type Saved = { name: string; columns: string[]; filters: { field: string; op: string; value: string }[]; groupBy: string | null; chart: string; shared: boolean };
const OPS = [["equals", "is"], ["not", "is not"], ["contains", "contains"], ["gt", "greater than"], ["lt", "less than"]];

export function ReportBuilder({ id, fields, saved }: { id: string; fields: Field[]; saved: Saved }) {
  const [state, action, pending] = useActionState<RState, FormData>(saveReport.bind(null, id), {});
  const [filters, setFilters] = useState(saved.filters.length ? saved.filters : []);
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      toast("Report updated");
      router.refresh();
    }
  }, [state, router]);
  const filterable = fields.filter((f) => !f.key.startsWith("custom."));

  return (
    <form action={action} className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5">
      <label className={label}>Name<input name="name" defaultValue={saved.name} className={`${inputCls} font-normal`} /></label>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Columns</legend>
        <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto rounded-xl border border-gray-200 p-2">
          {fields.map((f) => (
            <label key={f.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50">
              <input type="checkbox" name="columns" value={f.key} defaultChecked={saved.columns.length ? saved.columns.includes(f.key) : false} className="h-4 w-4 accent-indigo-600" />
              {f.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-500">None ticked = the list's usual columns.</p>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-semibold text-gray-700">Filters · all must match</legend>
        {filters.map((f, i) => (
          <div key={i} className="animate-in grid grid-cols-[1fr_1fr_1fr_28px] gap-1.5">
            <select name="filter.field" defaultValue={f.field} aria-label="Field" className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-[13px]">
              {filterable.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
            <select name="filter.op" defaultValue={f.op} aria-label="Operator" className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-[13px]">
              {OPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input name="filter.value" defaultValue={f.value} aria-label="Value" className="h-9 rounded-lg border border-gray-200 px-2 text-[13px]" />
            <button type="button" aria-label="Remove filter" onClick={() => setFilters((list) => list.filter((_, j) => j !== i))} className="text-gray-500 hover:text-red-700">×</button>
          </div>
        ))}
        <button type="button" onClick={() => setFilters((l) => [...l, { field: filterable[0]?.key ?? "", op: "equals", value: "" }])} className="self-start text-[13px] font-semibold text-indigo-600">
          + Add filter
        </button>
        <p className="text-xs text-gray-500">For choice fields use the stored value, e.g. Stage is PROPOSAL, Status is NEW.</p>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Group by
          <select name="groupBy" defaultValue={saved.groupBy ?? ""} className={`${inputCls} font-normal`}>
            <option value="">No grouping</option>
            {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label className={label}>
          Show as
          <select name="chart" defaultValue={saved.chart} className={`${inputCls} font-normal`}>
            <option value="bar">Bar chart + table</option>
            <option value="table">Table only</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="shared" defaultChecked={saved.shared} className="h-4 w-4 accent-indigo-600" />Share with everyone (each person only sees records they have access to)</label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button disabled={pending} className={btnPrimary}>{pending ? "Running…" : "Save & run"}</button>
    </form>
  );
}
