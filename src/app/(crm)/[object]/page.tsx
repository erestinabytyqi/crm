import Link from "next/link";
import { notFound } from "next/navigation";
import { DataTable } from "@/components/DataTable";
import { ListToolbar } from "@/components/ListToolbar";
import { LinkButton, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { label } from "@/lib/format";
import { getObject, type Column } from "@/lib/objects";
import { customFields, listRecords, listViews, statusCounts, type ViewFilter } from "@/lib/queries";
import { can, requireAccess } from "@/lib/permissions";
import { NoAccess } from "@/components/NoAccess";
import { TrackRecord } from "@/components/OpenRecords";
import { deleteRecords } from "@/lib/actions";

type Props = {
  params: Promise<{ object: string }>;
  searchParams: Promise<{ q?: string; status?: string; view?: string }>;
};

export default async function ListPage({ params, searchParams }: Props) {
  const { object } = await params;
  const { q, status, view: viewId } = await searchParams;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const access = await requireAccess();
  if (!can(access, cfg.key, "read")) return <NoAccess what={cfg.label} />;

  const view = viewId ? await db.listView.findUnique({ where: { id: viewId } }) : null;
  const filters = (view?.filters ?? []) as unknown as ViewFilter[];

  const [{ rows, total }, counts, views, defs] = await Promise.all([
    listRecords(access, cfg, { q, status, filters }),
    statusCounts(access, cfg),
    listViews(cfg.key),
    customFields(cfg.key),
  ]);

  // Columns: the saved view's choice, or the defaults. Custom fields can be columns too.
  const customCols: Column[] = defs.map((d) => ({
    key: `custom.${d.key}`,
    label: d.label,
    width: 12,
    render: (r) => String((r.custom as Record<string, unknown>)?.[d.key] ?? "—"),
  }));
  const chosen = (view?.columns ?? []) as unknown as string[];
  const columns = chosen.length ? [...cfg.columns, ...customCols].filter((c) => chosen.includes(c.key)) : cfg.columns;

  const pill = (value: string | undefined, text: string) => {
    const active = (status ?? "") === (value ?? "");
    const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(viewId ? { view: viewId } : {}), ...(value ? { status: value } : {}) });
    return (
      <Link
        key={text}
        href={`/${cfg.slug}${qs.size ? `?${qs}` : ""}`}
        className={`flex h-9 items-center rounded-full border px-3.5 text-[13px] ${
          active ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800" : "border-gray-200 bg-white font-medium text-gray-700"
        }`}
      >
        {text}
      </Link>
    );
  };

  return (
    <>
      {/* A saved list view opens as its own tab in the Open records row. */}
      {view ? <TrackRecord href={`/${cfg.slug}?view=${view.id}`} label={view.name} kind={`${cfg.label} list`} /> : <TrackRecord href={`/${cfg.slug}`} label={cfg.label} kind="List" />}
      <PageHeader title={view ? view.name : cfg.label} subtitle={view ? `${cfg.label} · saved list view` : cfg.subtitle}>
        {cfg.slug === "opportunities" && <LinkButton href="/pipeline">Board view</LinkButton>}
        {cfg.slug === "contacts" && <LinkButton href="/settings/email">Import from email</LinkButton>}
        {can(access, cfg.key, "create") && (
          <LinkButton href={`/${cfg.slug}/new`} primary scroll={false}>
            + New {cfg.singular.toLowerCase()}
          </LinkButton>
        )}
      </PageHeader>

      <ListToolbar slug={cfg.slug} placeholder={cfg.searchPlaceholder} q={q} view={viewId} status={status} views={views} allLabel={`All ${cfg.label.toLowerCase()}`} />

      {cfg.status && (
        <div className="flex flex-wrap items-center gap-2">
          {pill(undefined, cfg.status.defaultExclude ? "All open" : "All")}
          {cfg.status.values.map((v) => pill(v, `${v === "PROPOSAL" ? "Proposal sent" : label(v)} · ${counts[v] ?? 0}`))}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        select={can(access, cfg.key, "delete") ? { id: cfg.slug, noun: cfg.singular.toLowerCase(), onDelete: deleteRecords.bind(null, cfg.slug) } : undefined}
        empty={q ? `No ${cfg.label.toLowerCase()} match “${q}”.` : `No ${cfg.label.toLowerCase()} yet.`} />
      <p className="text-xs text-gray-500">
        {total} {total === 1 ? cfg.singular.toLowerCase() : cfg.label.toLowerCase()}
        {view ? ` in “${view.name}”` : ""}
      </p>
    </>
  );
}
