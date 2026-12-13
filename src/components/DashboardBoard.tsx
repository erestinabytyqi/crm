"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loadWidget, saveDashboard } from "@/lib/dashboard-actions";
import { SIZE_LABEL, SIZE_SPAN, type Widget, type WidgetData } from "@/lib/dashboard-types";
import { ReportChart } from "./ReportChart";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const small = "h-8 rounded-md border border-gray-200 bg-white px-1.5 text-xs";

type ReportOption = { id: string; name: string; folder: string; object: string; groupBy: string | null };

function fmt(n: number | null, currency: boolean) {
  if (n === null || n === undefined) return "—";
  return currency ? eur.format(n) : n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
}

// ---------- One tile ----------

function Tile({ data }: { data: WidgetData }) {
  const { widget: w, result } = data;
  if (data.missing) return <p className="py-6 text-center text-sm text-gray-500">This report was deleted.</p>;
  if (!result) return <p className="py-6 text-center text-sm text-gray-500">You don&apos;t have access to this report&apos;s records.</p>;
  const currency = result.valueType === "currency";
  const measure = result.valueLabel ?? `${data.objectLabel} rows`;
  const headline = result.valueLabel ? result.value : result.total;

  const groups = result.groups ?? [];
  const points = groups.map((g) => ({
    label: g.label,
    value: result.valueLabel ? g.value ?? 0 : g.count,
    count: g.count,
    display: result.valueLabel ? fmt(g.value, currency) : String(g.count),
  }));

  if (w.display === "metric" || (w.display === "chart" && !result.groups)) {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <div className="text-[34px] font-bold leading-tight tracking-tight text-gray-900">{fmt(headline, currency)}</div>
          <div className="text-[13px] text-gray-500">{measure}</div>
        </div>
        {groups.length > 0 && (
          <ul className="flex flex-col gap-1 border-t border-gray-100 pt-2 text-[13px]">
            {groups.slice(0, 4).map((g) => (
              <li key={g.label} className="flex justify-between gap-3">
                <span className="truncate text-gray-600">{g.label}</span>
                <span className="font-semibold tabular-nums">{result.valueLabel ? fmt(g.value, currency) : g.count}</span>
              </li>
            ))}
          </ul>
        )}
        {w.display === "chart" && !result.groups && <p className="text-xs text-gray-400">Group the report to draw a chart here.</p>}
      </div>
    );
  }

  if (w.display === "chart") {
    const kind = w.chart ?? (data.chart === "table" ? "bar" : data.chart);
    return <ReportChart kind={kind} data={points} measure={result.valueLabel ?? "Records"} currency={currency} />;
  }

  // Table
  if (groups.length)
    return (
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-xs text-gray-500">
            <th className="pb-1.5 font-medium">{data.groupLabel}</th>
            <th className="pb-1.5 text-right font-medium">Records</th>
            {result.valueLabel && <th className="pb-1.5 text-right font-medium">{result.valueLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {groups.slice(0, 8).map((g) => (
            <tr key={g.label} className="border-t border-gray-100">
              <td className="py-1.5">{g.label}</td>
              <td className="py-1.5 text-right tabular-nums">{g.count}</td>
              {result.valueLabel && <td className="py-1.5 text-right font-semibold tabular-nums">{fmt(g.value, currency)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    );
  const cols = result.columns.slice(0, 3);
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-gray-500">
          {cols.map((c) => (
            <th key={c.key} className="pb-1.5 font-medium">{c.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.rows.slice(0, 8).map((r) => (
          <tr key={r.id} className="border-t border-gray-100">
            {cols.map((_, i) => (
              <td key={i} className="max-w-[180px] truncate py-1.5">
                {i === 0 ? <Link href={r.href} className="font-medium hover:text-indigo-700">{r.cells[i] || "—"}</Link> : r.cells[i] || "—"}
              </td>
            ))}
          </tr>
        ))}
        {!result.rows.length && (
          <tr>
            <td colSpan={cols.length} className="py-4 text-center text-gray-500">Nothing yet.</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

// ---------- The board ----------

export function DashboardBoard({
  id,
  initial,
  tiles,
  reports,
  canEdit,
  startEditing,
}: {
  id: string;
  initial: { name: string; description: string | null; shared: boolean };
  tiles: WidgetData[];
  reports: ReportOption[];
  canEdit: boolean;
  startEditing: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(canEdit && startEditing);
  const [meta, setMeta] = useState(initial);
  const [items, setItems] = useState<WidgetData[]>(tiles);
  const [adding, setAdding] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [loadingAdd, setLoadingAdd] = useState(false);

  const updateWidget = (wid: string, patch: Partial<Widget>) => setItems((list) => list.map((d) => (d.widget.id === wid ? { ...d, widget: { ...d.widget, ...patch } } : d)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((list) => {
      const next = [...list];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  };

  const add = async () => {
    if (!adding) return;
    setLoadingAdd(true);
    const rep = reports.find((r) => r.id === adding);
    const widget: Widget = { id: Math.random().toString(36).slice(2, 10), reportId: adding, display: rep?.groupBy ? "chart" : "metric", size: "m" };
    const data = await loadWidget(widget);
    setLoadingAdd(false);
    if (!data) {
      toast("Couldn't load that report", "error");
      return;
    }
    setItems((list) => [...list, data]);
    setAdding("");
  };

  const save = () =>
    startSave(async () => {
      const res = await saveDashboard(id, { ...meta, widgets: items.map((d) => d.widget) });
      if (res.error) {
        toast(res.error, "error");
        return;
      }
      toast("Dashboard saved");
      setEditing(false);
      router.replace(`/dashboards/${id}`, { scroll: false });
      router.refresh();
    });

  const cancel = () => {
    setItems(tiles);
    setMeta(initial);
    setEditing(false);
    router.replace(`/dashboards/${id}`, { scroll: false });
  };

  return (
    <div className="flex flex-col gap-4">
      {editing ? (
        <div className="sticky top-0 z-30 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center gap-3">
            <input aria-label="Dashboard name" value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} className={`${inputCls} max-w-md flex-1 text-base font-semibold`} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={meta.shared} onChange={(e) => setMeta({ ...meta, shared: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
              Share with everyone
            </label>
            <span className="flex-1" />
            <button type="button" onClick={cancel} className={btnSecondary}>Cancel</button>
            <button type="button" onClick={save} disabled={saving} className={btnPrimary}>{saving ? "Saving…" : "Save dashboard"}</button>
          </div>
          <input aria-label="Description" value={meta.description ?? ""} onChange={(e) => setMeta({ ...meta, description: e.target.value })} placeholder="What is this dashboard for? (optional)" className={`${inputCls} text-sm`} />
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Report to add" value={adding} onChange={(e) => setAdding(e.target.value)} className={`${inputCls} max-w-md flex-1`}>
              <option value="">Add a tile from a report…</option>
              {[...new Set(reports.map((r) => r.folder))].map((folder) => (
                <optgroup key={folder} label={folder}>
                  {reports.filter((r) => r.folder === folder).map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button type="button" onClick={add} disabled={!adding || loadingAdd} className={btnSecondary}>{loadingAdd ? "Adding…" : "+ Add tile"}</button>
            <Link href="/reports/new" className="text-[13px] font-semibold text-indigo-600">or build a new report</Link>
          </div>
          <p className="text-xs text-indigo-900/70">Drag tiles to reorder them. Each tile shows a saved report; change the report itself to change what it counts.</p>
        </div>
      ) : (
        meta.description && <p className="-mt-2 text-sm text-gray-600">{meta.description}</p>
      )}

      {!items.length && (
        <div className="rounded-xl border-2 border-dashed border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          {canEdit ? (editing ? "Pick a report above to add your first tile." : "This dashboard is empty. Click “Edit dashboard” to add tiles.") : "This dashboard is empty."}
          {!reports.length && canEdit && (
            <div className="mt-2">
              You have no reports yet. <Link href="/reports/new" className="font-semibold text-indigo-600">Build one first</Link>.
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {items.map((d, i) => {
          const w = d.widget;
          return (
            <section
              key={w.id}
              aria-label={w.title || d.reportName}
              draggable={editing}
              onDragStart={() => setDragId(w.id)}
              onDragOver={(e) => editing && e.preventDefault()}
              onDrop={() => {
                const from = items.findIndex((x) => x.widget.id === dragId);
                if (from >= 0) move(from, i);
                setDragId(null);
              }}
              onDragEnd={() => setDragId(null)}
              className={`animate-in flex min-w-0 flex-col gap-3 rounded-xl border bg-white p-4 ${SIZE_SPAN[w.size]} ${
                editing ? `cursor-grab border-dashed ${dragId === w.id ? "border-indigo-400 opacity-60" : "border-gray-300"}` : "border-gray-200"
              }`}
              style={{ animationDelay: `${i * 40}ms` }}
            >
              <header className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {editing ? (
                    <input
                      aria-label="Tile title"
                      value={w.title ?? ""}
                      placeholder={d.reportName}
                      onChange={(e) => updateWidget(w.id, { title: e.target.value })}
                      className="w-full rounded-md border border-gray-200 px-2 py-1 text-sm font-semibold"
                    />
                  ) : (
                    <h2 className="truncate text-[15px] font-semibold">{w.title || d.reportName}</h2>
                  )}
                  <div className="truncate text-xs text-gray-500">
                    {d.objectLabel}
                    {d.groupLabel && ` · by ${d.groupLabel}`}
                  </div>
                </div>
                {!editing && !d.missing && (
                  <Link href={`/reports/${w.reportId}`} className="shrink-0 text-xs font-semibold text-indigo-600 hover:text-indigo-800">View report →</Link>
                )}
              </header>

              {editing && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select aria-label="Show as" value={w.display} onChange={(e) => updateWidget(w.id, { display: e.target.value as Widget["display"] })} className={small}>
                    <option value="chart">Chart</option>
                    <option value="metric">Number</option>
                    <option value="table">Table</option>
                  </select>
                  {w.display === "chart" && (
                    <select aria-label="Chart type" value={w.chart ?? ""} onChange={(e) => updateWidget(w.id, { chart: (e.target.value || undefined) as Widget["chart"] })} className={small}>
                      <option value="">Report&apos;s chart</option>
                      <option value="bar">Bars</option>
                      <option value="pie">Pie</option>
                      <option value="line">Line</option>
                    </select>
                  )}
                  <select aria-label="Size" value={w.size} onChange={(e) => updateWidget(w.id, { size: e.target.value as Widget["size"] })} className={small}>
                    {(Object.keys(SIZE_LABEL) as Widget["size"][]).map((s) => (
                      <option key={s} value={s}>{SIZE_LABEL[s]}</option>
                    ))}
                  </select>
                  <span className="flex-1" />
                  <button type="button" aria-label="Move earlier" onClick={() => move(i, i - 1)} className="h-8 w-8 rounded-md text-gray-500 hover:bg-gray-100">←</button>
                  <button type="button" aria-label="Move later" onClick={() => move(i, i + 1)} className="h-8 w-8 rounded-md text-gray-500 hover:bg-gray-100">→</button>
                  <button type="button" aria-label="Remove tile" onClick={() => setItems((list) => list.filter((x) => x.widget.id !== w.id))} className="h-8 w-8 rounded-md text-gray-500 hover:bg-red-50 hover:text-red-700">×</button>
                </div>
              )}

              <div className={editing ? "pointer-events-none" : undefined}>
                <Tile data={d} />
              </div>
            </section>
          );
        })}
      </div>

    </div>
  );
}
