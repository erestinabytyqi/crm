"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createDashboard, type DState } from "@/lib/dashboard-actions";
import { useInModal, useModalClose } from "./Modal";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";

export function NewDashboardForm({ reports }: { reports: { id: string; name: string; folder: string }[] }) {
  const [state, action, pending] = useActionState<DState, FormData>(createDashboard, {});
  const [q, setQ] = useState("");
  const inModal = useInModal();
  const close = useModalClose();
  const shown = reports.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className={label}>Dashboard name<input name="name" required autoFocus placeholder="e.g. Sales overview" className={`${inputCls} font-normal`} /></label>
      <label className={label}>Description <span className="font-normal text-gray-500">(optional)</span><input name="description" className={`${inputCls} font-normal`} /></label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Start with these reports <span className="font-normal text-gray-500">(you can add more later)</span></legend>
        {reports.length > 6 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search reports…" aria-label="Search reports" className="h-9 rounded-lg border border-gray-200 px-3 text-[13px]" />}
        <div className="flex max-h-64 flex-col gap-0.5 overflow-y-auto rounded-xl border border-gray-200 p-2">
          {shown.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50">
              <input type="checkbox" name="reports" value={r.id} className="h-4 w-4 accent-indigo-600" />
              <span className="flex-1">{r.name}</span>
              <span className="text-xs text-gray-400">{r.folder}</span>
            </label>
          ))}
          {!reports.length && (
            <p className="px-2 py-3 text-sm text-gray-500">
              No reports yet. <Link href="/reports/new" className="font-semibold text-indigo-600">Build a report</Link> first, or create an empty dashboard.
            </p>
          )}
        </div>
      </fieldset>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex justify-end gap-2.5">
        {inModal ? <button type="button" onClick={close} className={btnSecondary}>Cancel</button> : <Link href="/dashboards" className={btnSecondary}>Cancel</Link>}
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create dashboard"}</button>
      </div>
    </form>
  );
}
