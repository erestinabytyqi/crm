import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { TrackRecord } from "@/components/OpenRecords";
import { ReportResultView } from "@/components/ReportResultView";
import { Chip, btnPrimary, btnSecondary } from "@/components/ui";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import { requireAccess } from "@/lib/permissions";
import { copyReport, deleteReport, sortReport } from "@/lib/report-actions";
import { OBJECT_LABEL, reportTypeName } from "@/lib/report-types";
import { allowedRelated, defOf, reportCatalog, runReportDef, visibleReportsWhere } from "@/lib/reports";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAccess();
  const report = await db.report.findFirst({ where: { id, ...visibleReportsWhere(access) }, include: { owner: { select: { name: true } } } });
  if (!report) notFound();
  const def = defOf(report);
  const [result, catalog] = await Promise.all([runReportDef(access, def), reportCatalog(def.object, allowedRelated(access, def.object, def.related))]);
  const isOwner = report.ownerId === access.userId;
  const groupLabel = def.groupBy ? catalog.find((f) => f.key === def.groupBy)?.label ?? null : null;

  return (
    <>
      <TrackRecord href={`/reports/${id}`} label={report.name} kind="Report" />
      <div>
        <Link href="/reports" className="text-[13px] font-medium text-indigo-600">← Reports</Link>
      </div>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-bold tracking-tight">{report.name}</h1>
            <Chip color="blue">{reportTypeName(def.object, def.related)}</Chip>
            {report.shared && <Chip>Shared</Chip>}
          </div>
          <p className="mt-1 text-sm text-gray-500">
            {report.folder} · by {report.owner?.name ?? "—"} · updated {ago(report.updatedAt).toLowerCase()}
            {def.filters.length > 0 && ` · ${def.filters.length} filter${def.filters.length > 1 ? "s" : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <a href={`/reports/${id}/export`} className={btnSecondary}>Export (CSV)</a>
          <form action={copyReport.bind(null, id)}>
            <button className={btnSecondary}>Save a copy</button>
          </form>
          {isOwner && <ConfirmDelete action={deleteReport.bind(null, id)} what={report.name} className={btnSecondary} />}
          {isOwner && <Link href={`/reports/${id}/edit`} className={btnPrimary}>Edit report</Link>}
        </div>
      </header>

      {!result ? (
        <p className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-gray-600">You don&apos;t have access to {OBJECT_LABEL[def.object].toLowerCase()}.</p>
      ) : (
        <ReportResultView
          result={JSON.parse(JSON.stringify(result))}
          chart={def.chart}
          groupLabel={groupLabel}
          objectLabel={OBJECT_LABEL[def.object]}
          sortBy={def.sortBy}
          sortDir={def.sortDir}
          onSort={isOwner ? sortReport.bind(null, id) : undefined}
        />
      )}
    </>
  );
}
