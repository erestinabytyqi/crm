import Link from "next/link";
import { TrackRecord } from "@/components/OpenRecords";
import { DataTable } from "@/components/DataTable";
import { MarketingTabs } from "@/components/MarketingTabs";
import { NoAccess } from "@/components/NoAccess";
import { Chip, LinkButton, PageHeader, Tile, Tiles } from "@/components/ui";
import { db } from "@/lib/db";
import { date } from "@/lib/format";
import { TYPE_COLOR } from "@/lib/marketing-queries";
import { StatusChip, type Column } from "@/lib/objects";
import { can, ownerFilter, requireAccess } from "@/lib/permissions";
import { deleteCampaigns } from "@/lib/marketing-actions";

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ status?: string; type?: string }> }) {
  const { status, type } = await searchParams;
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "read")) return <NoAccess what="campaigns" />;

  const [campaigns, types] = await Promise.all([
    db.campaign.findMany({
      where: { ...ownerFilter(access), ...(status ? { status: status as never } : {}), ...(type ? { typeId: type } : {}) },
      orderBy: { updatedAt: "desc" },
      include: { recipients: { select: { status: true } }, type: true, _count: { select: { steps: true } } },
    }),
    db.campaignType.findMany({ orderBy: { position: "asc" } }),
  ]);
  const rows = campaigns.map((c) => {
    const n = (s: string) => c.recipients.filter((r) => r.status === s).length;
    const sent = c.recipients.filter((r) => r.status !== "PENDING").length;
    return { ...c, total: c.recipients.length, sent, replied: n("REPLIED"), bounced: n("BOUNCED"), opened: n("OPENED") + n("REPLIED") };
  });
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const totals = rows.reduce((t, r) => ({ sent: t.sent + r.sent, replied: t.replied + r.replied, opened: t.opened + r.opened, bounced: t.bounced + r.bounced }), { sent: 0, replied: 0, opened: 0, bounced: 0 });

  const columns: Column[] = [
    { key: "name", label: "Campaign", width: 28, render: (r) => <div><Link href={`/campaigns/${r.id}`} className="font-semibold hover:text-indigo-700">{r.name}</Link><div className="text-xs text-gray-500">{r.audience ?? "No audience yet"}</div></div> },
    { key: "type", label: "Type", width: 13, render: (r) => (r.type ? <Chip color={TYPE_COLOR[r.type.color] ?? "gray"}>{r.type.name}</Chip> : <span className="text-gray-500">—</span>) },
    { key: "status", label: "Status", width: 12, render: (r) => <StatusChip value={r.status} /> },
    { key: "recipients", label: "Recipients", width: 11, render: (r) => r.total },
    { key: "opened", label: "Opened", width: 10, render: (r) => pct(r.opened, r.sent) },
    { key: "replied", label: "Replied", width: 10, render: (r) => pct(r.replied, r.sent) },
    { key: "bounced", label: "Bounced", width: 8, render: (r) => (r.bounced ? <span className="font-semibold text-red-700">{r.bounced}</span> : 0) },
    { key: "start", label: "Starts", width: 8, render: (r) => <span className="text-gray-500">{date(r.startsAt)}</span> },
  ];
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ status, type, ...patch }).filter(([, v]) => v) as [string, string][]);
    return p.size ? `/campaigns?${p}` : "/campaigns";
  };
  const pill = (active: boolean, href: string, text: string) => (
    <Link key={href + text} href={href} className={`flex h-9 items-center rounded-full border px-3.5 text-[13px] ${active ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800" : "border-gray-200 bg-white font-medium text-gray-700"}`}>{text}</Link>
  );

  return (
    <>
      <TrackRecord href="/campaigns" label="Campaigns" kind="List" />
      <PageHeader title="AI campaigns" subtitle="Email campaigns to your contact and lead lists. Campaign sending comes next; one-to-one emails already go out from your mailbox.">
        {can(access, "CAMPAIGN", "create") && <LinkButton href="/campaigns/new" primary scroll={false}>+ New campaign</LinkButton>}
      </PageHeader>
      <MarketingTabs />
      <Tiles>
        <Tile label="Emails sent" value={totals.sent} />
        <Tile label="Open rate" value={pct(totals.opened, totals.sent)} />
        <Tile label="Reply rate" value={pct(totals.replied, totals.sent)} />
        <Tile label="Bounced" value={totals.bounced} />
      </Tiles>
      <div className="flex flex-wrap items-center gap-2">
        {pill(!status, qs({ status: undefined }), "All")}
        {["DRAFT", "SCHEDULED", "ACTIVE", "PAUSED", "COMPLETED"].map((s) => pill(status === s, qs({ status: s }), s.charAt(0) + s.slice(1).toLowerCase()))}
        <span className="mx-1 h-6 w-px bg-gray-200" />
        {pill(!type, qs({ type: undefined }), "All types")}
        {types.filter((t) => t.active).map((t) => pill(type === t.id, qs({ type: t.id }), t.name))}
      </div>
      <DataTable columns={columns} rows={rows} empty="No campaigns yet." select={can(access, "CAMPAIGN", "delete") ? { id: "campaigns", noun: "campaign", onDelete: deleteCampaigns } : undefined} />
    </>
  );
}
