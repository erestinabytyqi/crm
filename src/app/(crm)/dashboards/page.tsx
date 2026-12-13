import Link from "next/link";
import { TrackRecord } from "@/components/OpenRecords";
import { DataTable } from "@/components/DataTable";
import { ReportsTabs } from "@/components/ReportsTabs";
import { Chip, LinkButton, PageHeader } from "@/components/ui";
import { cleanWidgets } from "@/lib/dashboard-types";
import { deleteDashboards } from "@/lib/dashboard-actions";
import { visibleDashboardsWhere } from "@/lib/dashboards";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import type { Column } from "@/lib/objects";
import { requireAccess } from "@/lib/permissions";

export default async function DashboardsPage() {
  const access = await requireAccess();
  const dashboards = await db.dashboard.findMany({ where: visibleDashboardsWhere(access), include: { owner: { select: { name: true } } }, orderBy: { updatedAt: "desc" } });
  const columns: Column[] = [
    { key: "name", label: "Dashboard", width: 36, render: (d) => <div><Link href={`/dashboards/${d.id}`} className="font-semibold hover:text-indigo-700">{d.name}</Link>{d.description && <div className="text-xs text-gray-500">{d.description}</div>}</div> },
    { key: "tiles", label: "Tiles", width: 12, render: (d) => cleanWidgets(d.widgets).length },
    { key: "owner", label: "Owner", width: 30, render: (d) => <span>{d.owner?.name ?? "—"}{d.shared && <span className="ml-1.5"><Chip>Shared</Chip></span>}</span> },
    { key: "updated", label: "Updated", width: 22, render: (d) => <span className="text-gray-500">{ago(d.updatedAt)}</span> },
  ];
  return (
    <>
      <TrackRecord href="/dashboards" label="Dashboards" kind="List" />
      <PageHeader title="Dashboards" subtitle="Put your reports side by side: charts, key numbers and short tables on one page.">
        <LinkButton href="/dashboards/new" primary scroll={false}>+ New dashboard</LinkButton>
      </PageHeader>
      <ReportsTabs />
      <DataTable columns={columns} rows={dashboards} select={{ id: "dashboards", noun: "dashboard", onDelete: deleteDashboards }} empty="No dashboards yet. Create one from your reports." />
    </>
  );
}
