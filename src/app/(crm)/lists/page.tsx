import Link from "next/link";
import { TrackRecord } from "@/components/OpenRecords";
import { DataTable } from "@/components/DataTable";
import { MarketingTabs } from "@/components/MarketingTabs";
import { NoAccess } from "@/components/NoAccess";
import { Chip, LinkButton, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import type { Column } from "@/lib/objects";
import { can, ownerFilter, requireAccess } from "@/lib/permissions";
import { deleteMarketingLists } from "@/lib/marketing-actions";

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  const { kind, q } = await searchParams;
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "read")) return <NoAccess what="campaigns and lists" />;

  const lists = await db.marketingList.findMany({
    where: {
      ...ownerFilter(access),
      ...(kind === "CONTACT" || kind === "LEAD" ? { kind } : {}),
      ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
    },
    include: { _count: { select: { members: true, campaigns: true } }, owner: { select: { name: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const columns: Column[] = [
    { key: "name", label: "List", width: 34, render: (r) => <div><Link href={`/lists/${r.id}`} className="font-semibold hover:text-indigo-700">{r.name}</Link>{r.description && <div className="text-xs text-gray-500">{r.description}</div>}</div> },
    { key: "kind", label: "Holds", width: 14, render: (r) => <Chip color={r.kind === "CONTACT" ? "blue" : "amber"}>{r.kind === "CONTACT" ? "Contacts" : "Leads"}</Chip> },
    { key: "members", label: "People", width: 12, render: (r) => r._count.members },
    { key: "campaigns", label: "Used in", width: 14, render: (r) => `${r._count.campaigns} campaign${r._count.campaigns === 1 ? "" : "s"}` },
    { key: "owner", label: "Owner", width: 14, render: (r) => r.owner?.name ?? "—" },
    { key: "updated", label: "Updated", width: 12, render: (r) => <span className="text-gray-500">{ago(r.updatedAt)}</span> },
  ];
  const pill = (value: string | undefined, text: string) => (
    <Link key={text} href={value ? `/lists?kind=${value}` : "/lists"} className={`flex h-9 items-center rounded-full border px-3.5 text-[13px] ${(kind ?? "") === (value ?? "") ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800" : "border-gray-200 bg-white font-medium text-gray-700"}`}>{text}</Link>
  );

  return (
    <>
      <TrackRecord href="/lists" label="Marketing lists" kind="List" />
      <PageHeader title="AI campaigns" subtitle="Group contacts or leads into lists, then use the lists as a campaign's audience.">
        {can(access, "CAMPAIGN", "create") && <LinkButton href="/lists/new" primary scroll={false}>+ New list</LinkButton>}
      </PageHeader>
      <MarketingTabs />
      <div className="flex flex-wrap items-center gap-2">
        {pill(undefined, "All")}
        {pill("CONTACT", "Contact lists")}
        {pill("LEAD", "Lead lists")}
        <form className="ml-auto" role="search">
          {kind && <input type="hidden" name="kind" value={kind} />}
          <label className="sr-only" htmlFor="list-q">Search lists</label>
          <input id="list-q" name="q" defaultValue={q} placeholder="Search lists…" className="h-9 w-60 rounded-lg border border-gray-200 bg-white px-3 text-sm" />
        </form>
      </div>
      <DataTable columns={columns} rows={lists} select={can(access, "CAMPAIGN", "delete") ? { id: "lists", noun: "list", onDelete: deleteMarketingLists } : undefined} empty="No lists yet. Create one to group contacts or leads for a campaign." />
    </>
  );
}
