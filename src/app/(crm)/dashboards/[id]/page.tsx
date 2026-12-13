import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { DashboardBoard } from "@/components/DashboardBoard";
import { TrackRecord } from "@/components/OpenRecords";
import { Chip, btnPrimary, btnSecondary } from "@/components/ui";
import { copyDashboard, deleteDashboard } from "@/lib/dashboard-actions";
import { loadDashboard, pickableReports, widgetData } from "@/lib/dashboards";
import { ago } from "@/lib/format";
import { requireAccess } from "@/lib/permissions";

export default async function DashboardPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const access = await requireAccess();
  const d = await loadDashboard(access, id);
  if (!d) notFound();
  const isOwner = d.ownerId === access.userId;
  const editing = isOwner && edit === "1";
  const [tiles, reports] = await Promise.all([widgetData(access, d.widgets, d.shared), isOwner ? pickableReports(access) : Promise.resolve([])]);

  return (
    <>
      <TrackRecord href={`/dashboards/${id}`} label={d.name} kind="Dashboard" />
      <div>
        <Link href="/dashboards" className="text-[13px] font-medium text-indigo-600">← Dashboards</Link>
      </div>
      {!editing && (
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[26px] font-bold tracking-tight">{d.name}</h1>
              {d.shared && <Chip>Shared</Chip>}
            </div>
            <p className="mt-1 text-sm text-gray-500">by {d.owner?.name ?? "—"} · updated {ago(d.updatedAt).toLowerCase()} · numbers are live</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <form action={copyDashboard.bind(null, id)}>
              <button className={btnSecondary}>Save a copy</button>
            </form>
            {isOwner && <ConfirmDelete action={deleteDashboard.bind(null, id)} what={d.name} className={btnSecondary} />}
            {isOwner && <Link href={`/dashboards/${id}?edit=1`} scroll={false} className={btnPrimary}>Edit dashboard</Link>}
          </div>
        </header>
      )}
      <DashboardBoard
        key={editing ? "edit" : "view"}
        id={id}
        initial={{ name: d.name, description: d.description, shared: d.shared }}
        tiles={tiles}
        reports={reports}
        canEdit={isOwner}
        startEditing={editing}
      />
    </>
  );
}
