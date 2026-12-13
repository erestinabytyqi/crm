import Link from "next/link";
import { TrackRecord } from "@/components/OpenRecords";
import { DataTable } from "@/components/DataTable";
import { ReportsTabs } from "@/components/ReportsTabs";
import { Chip, LinkButton, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import type { Column } from "@/lib/objects";
import { requireAccess } from "@/lib/permissions";
import { REPORT_OBJECTS, visibleReportsWhere } from "@/lib/reports";
import { deleteReports } from "@/lib/report-actions";
import { cleanRelated, reportTypeName, type ReportObject } from "@/lib/report-types";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ folder?: string; q?: string }> }) {
  const { folder, q } = await searchParams;
  const access = await requireAccess();
  const all = await db.report.findMany({
    where: { ...visibleReportsWhere(access), ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}) },
    include: { owner: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const folders: string[] = [...new Set(all.map((r) => r.folder))].sort();
  const reports = folder ? all.filter((r) => r.folder === folder) : all;
  const typeName = (r: { object: string; related: unknown }) =>
    REPORT_OBJECTS.some((o) => o.key === r.object) ? reportTypeName(r.object as ReportObject, cleanRelated(r.object as ReportObject, r.related)) : r.object;

  const columns: Column[] = [
    { key: "name", label: "Report", width: 30, render: (r) => <Link href={`/reports/${r.id}`} className="font-semibold hover:text-indigo-700">{r.name}</Link> },
    { key: "object", label: "Report type", width: 22, render: (r) => <Chip color="blue">{typeName(r as { object: string; related: unknown })}</Chip> },
    { key: "folder", label: "Folder", width: 14, render: (r) => r.folder },
    { key: "owner", label: "Owner", width: 18, render: (r) => <span>{r.owner?.name ?? "—"}{r.shared && <span className="ml-1.5"><Chip>Shared</Chip></span>}</span> },
    { key: "updated", label: "Updated", width: 16, render: (r) => <span className="text-gray-500">{ago(r.updatedAt)}</span> },
  ];

  return (
    <>
      <TrackRecord href="/reports" label="Reports" kind="List" />
      <PageHeader title="Reports" subtitle="Build your own reports on leads, accounts, contacts and opportunities, with related records. Everyone only sees the records they're allowed to.">
        <LinkButton href="/reports/new" primary scroll={false}>+ New report</LinkButton>
      </PageHeader>
      <ReportsTabs />
      <div className="flex flex-wrap items-start gap-5">
        <nav aria-label="Report folders" className="flex max-w-[240px] flex-[1_1_200px] flex-col gap-0.5">
          <div className="px-3 pb-1.5 text-xs font-semibold text-gray-500">Folders</div>
          {[undefined, ...folders].map((f) => (
            <Link
              key={f ?? "all"}
              href={f ? `/reports?folder=${encodeURIComponent(f)}` : "/reports"}
              aria-current={(folder ?? undefined) === f ? "true" : undefined}
              className={`flex justify-between rounded-lg px-3 py-2.5 text-sm ${(folder ?? undefined) === f ? "bg-indigo-50 font-semibold text-indigo-800" : "font-medium text-gray-700 hover:bg-gray-50"}`}
            >
              {f ?? "All reports"}
              <span className="text-gray-500">{f ? all.filter((r) => r.folder === f).length : all.length}</span>
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-3">
          <form role="search">
            {folder && <input type="hidden" name="folder" value={folder} />}
            <label className="sr-only" htmlFor="report-q">Search reports</label>
            <input id="report-q" name="q" defaultValue={q} placeholder="Search reports…" className="h-10 w-full max-w-md rounded-[10px] border border-gray-200 bg-white px-3 text-sm" />
          </form>
          <DataTable columns={columns} rows={reports} select={{ id: "reports", noun: "report", onDelete: deleteReports }} empty="No reports yet. Create your first one." />
        </div>
      </div>
    </>
  );
}
