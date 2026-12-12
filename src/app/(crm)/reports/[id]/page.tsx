import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportBuilder } from "@/components/ReportForms";
import { TrackRecord } from "@/components/OpenRecords";
import { Chip, Tile, Tiles, btnSecondary } from "@/components/ui";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { requireAccess } from "@/lib/permissions";
import { deleteReport } from "@/lib/report-actions";
import { configFor, reportFields, runReport, visibleReportsWhere } from "@/lib/reports";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAccess();
  const report = await db.report.findFirst({ where: { id, ...visibleReportsWhere(access) }, include: { owner: { select: { name: true } } } });
  if (!report) notFound();
  const cfg = configFor(report.object);
  if (!cfg) notFound();
  const [result, { fields }] = await Promise.all([runReport(access, report), reportFields(cfg)]);
  const isOwner = report.ownerId === access.userId;
  const maxValue = result?.groups ? Math.max(1, ...result.groups.map((g) => (result.sum !== null ? g.sum : g.count))) : 1;

  return (
    <>
      <TrackRecord href={`/reports/${id}`} label={report.name} kind="Report" />
      <div><Link href="/reports" className="text-[13px] font-medium text-indigo-600">← Reports</Link></div>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-bold tracking-tight">{report.name}</h1>
            <Chip color="blue">{cfg.label}</Chip>
            {report.shared && <Chip>Shared</Chip>}
          </div>
          <p className="mt-1 text-sm text-gray-500">{report.folder} · by {report.owner?.name ?? "—"}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a href={`/reports/${id}/export`} className={btnSecondary}>Export to Excel (CSV)</a>
          {isOwner && <form action={deleteReport.bind(null, id)}><button className={btnSecondary}>Delete</button></form>}
        </div>
      </header>

      {!result ? (
        <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">You don&apos;t have access to {cfg.label.toLowerCase()}.</p>
      ) : (
        <div className="flex flex-wrap items-start gap-5">
          {isOwner && (
            <div className="max-w-[420px] flex-[1_1_340px]">
              <ReportBuilder
                id={id}
                fields={fields}
                saved={{
                  name: report.name,
                  columns: report.columns as unknown as string[],
                  filters: report.filters as unknown as { field: string; op: string; value: string }[],
                  groupBy: report.groupBy,
                  chart: report.chart,
                  shared: report.shared,
                }}
              />
            </div>
          )}
          <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
            <Tiles>
              <Tile label={`${cfg.label} found`} value={result.total} sub={result.truncated ? "Showing the first 2,000" : undefined} />
              {result.sum !== null && <Tile label="Total amount" value={money(result.sum)} />}
              {result.groups && <Tile label="Groups" value={result.groups.length} />}
            </Tiles>

            {result.groups && report.chart === "bar" && (
              <section className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-5" aria-label="Chart">
                <h2 className="text-base font-semibold">By {fields.find((f) => f.key === report.groupBy)?.label.toLowerCase()}</h2>
                {result.groups.map((g, i) => {
                  const v = result.sum !== null ? g.sum : g.count;
                  return (
                    <div key={g.label} className="animate-in grid grid-cols-[minmax(110px,180px)_1fr_auto] items-center gap-3 text-sm" style={{ animationDelay: `${i * 40}ms` }}>
                      <span className="truncate">{g.label}</span>
                      <div className="h-6 rounded-md bg-gray-100">
                        <div className="h-6 rounded-md bg-indigo-500 transition-[width] duration-700" style={{ width: `${Math.max(2, (v / maxValue) * 100)}%` }} />
                      </div>
                      <span className="w-28 text-right font-semibold">{result.sum !== null ? money(g.sum) : g.count}<span className="ml-1 text-xs font-normal text-gray-500">{result.sum !== null ? `· ${g.count}` : ""}</span></span>
                    </div>
                  );
                })}
              </section>
            )}

            <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="overflow-x-auto">
                <table className="crm-table">
                  <thead>
                    <tr>{result.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr>
                  </thead>
                  <tbody>
                    {result.rows.slice(0, 500).map((r) => (
                      <tr key={r.id}>
                        {r.cells.map((cell, i) => (
                          <td key={i}>{i === 0 ? <Link href={`/${cfg.slug}/${r.id}`} className="font-medium hover:text-indigo-700">{cell || "—"}</Link> : cell || "—"}</td>
                        ))}
                      </tr>
                    ))}
                    {!result.rows.length && <tr><td colSpan={result.columns.length} className="py-10 text-center text-gray-500">Nothing matches these filters.</td></tr>}
                  </tbody>
                </table>
              </div>
              {result.rows.length > 500 && <p className="border-t border-gray-100 px-4 py-2.5 text-xs text-gray-500">Showing 500 rows here. The export has all {result.rows.length}.</p>}
            </section>
          </div>
        </div>
      )}
    </>
  );
}
