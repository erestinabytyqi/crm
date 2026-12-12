"use client";

import Link from "next/link";
import { useTransition } from "react";
import type { ChartKind, ReportResult } from "@/lib/report-types";
import { ReportChart } from "./ReportChart";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex min-w-[150px] flex-1 flex-col gap-1 rounded-xl border border-gray-200 bg-white px-4 py-3">
      <span className="text-[13px] text-gray-500">{label}</span>
      <span className="text-[22px] font-bold tracking-tight text-gray-900">{value}</span>
      {sub && <span className="text-xs text-gray-500">{sub}</span>}
    </div>
  );
}

/** Tiles, chart and table of a report result. Used on the report page and in the builder preview. */
export function ReportResultView({
  result,
  chart,
  groupLabel,
  objectLabel,
  sortBy,
  sortDir,
  onSort,
  maxRows = 500,
  preview = false,
}: {
  result: ReportResult;
  chart: ChartKind;
  groupLabel: string | null;
  objectLabel: string;
  sortBy?: string | null;
  sortDir?: "asc" | "desc";
  onSort?: (key: string) => Promise<void> | void;
  maxRows?: number;
  preview?: boolean;
}) {
  const [sorting, startSort] = useTransition();
  const currency = result.valueType === "currency";
  const fmt = (n: number | null) => (n === null ? "—" : currency ? eur.format(n) : n.toLocaleString("en-GB", { maximumFractionDigits: 1 }));
  const measure = result.valueLabel ?? "Records";
  const points = (result.groups ?? []).map((g) => {
    const v = result.valueLabel ? g.value ?? 0 : g.count;
    return { label: g.label, value: v, count: g.count, display: result.valueLabel ? fmt(g.value) : String(g.count) };
  });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Tile label={`${objectLabel} rows`} value={result.total.toLocaleString("en-GB")} sub={result.truncated ? "Limited to the first 5,000 records" : preview ? "Preview shows the first 50 rows" : undefined} />
        {result.valueLabel && <Tile label={result.valueLabel} value={fmt(result.value)} />}
        {result.groups && <Tile label="Groups" value={String(result.groups.length)} />}
      </div>

      {result.groups && chart !== "table" && (
        <section className="animate-in flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-5" aria-label="Chart">
          <h2 className="text-base font-semibold">
            {measure} by {groupLabel?.toLowerCase()}
          </h2>
          <ReportChart kind={chart} data={points} measure={measure} currency={currency} />
        </section>
      )}

      {result.groups && (
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white" aria-label="Summary table">
          <table className="crm-table">
            <thead>
              <tr>
                <th scope="col">{groupLabel}</th>
                <th scope="col" className="text-right">Records</th>
                {result.valueLabel && <th scope="col" className="text-right">{result.valueLabel}</th>}
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g) => (
                <tr key={g.label}>
                  <td className="font-medium">{g.label}</td>
                  <td className="text-right">{g.count}</td>
                  {result.valueLabel && <td className="text-right font-semibold">{fmt(g.value)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className={`overflow-hidden rounded-xl border border-gray-200 bg-white ${sorting ? "opacity-60" : ""}`} aria-label="Rows">
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                {result.columns.map((c) => (
                  <th key={c.key} scope="col" aria-sort={sortBy === c.key ? (sortDir === "desc" ? "descending" : "ascending") : undefined}>
                    {onSort ? (
                      <button type="button" onClick={() => startSort(() => onSort(c.key))} className="inline-flex items-center gap-1 hover:text-gray-900">
                        {c.label}
                        <span aria-hidden className="text-[10px]">{sortBy === c.key ? (sortDir === "desc" ? "▼" : "▲") : "↕"}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        {c.label}
                        {sortBy === c.key && <span aria-hidden className="text-[10px]">{sortDir === "desc" ? "▼" : "▲"}</span>}
                      </span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.slice(0, maxRows).map((r) => (
                <tr key={r.id}>
                  {r.cells.map((cell, i) => (
                    <td key={i} className={result.columns[i]?.type === "currency" || result.columns[i]?.type === "number" ? "text-right tabular-nums" : undefined}>
                      {i === 0 ? (
                        <Link href={r.href} className="font-medium hover:text-indigo-700">{cell || "—"}</Link>
                      ) : (
                        cell || <span className="text-gray-400">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {!result.rows.length && (
                <tr>
                  <td colSpan={Math.max(1, result.columns.length)} className="py-10 text-center text-gray-500">Nothing matches these filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {result.rows.length > maxRows && (
          <p className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">Showing {maxRows} rows here. The export has all {result.rows.length.toLocaleString("en-GB")}.</p>
        )}
      </section>
    </div>
  );
}
