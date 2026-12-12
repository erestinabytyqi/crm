import Link from "next/link";
import { Card, PageHeader, Tile, Tiles, LinkButton } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { db } from "@/lib/db";
import { ago, money } from "@/lib/format";
import { OBJECTS } from "@/lib/objects";
import { ownerFilter, requireAccess } from "@/lib/permissions";

const STAGES = [
  { key: "QUALIFICATION", label: "Qualification", color: "bg-indigo-300" },
  { key: "CONTACTED", label: "Contacted", color: "bg-indigo-400" },
  { key: "PROPOSAL", label: "Proposal sent", color: "bg-indigo-500" },
  { key: "NEGOTIATION", label: "Negotiation", color: "bg-indigo-700" },
] as const;

export default async function DashboardPage() {
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const access = await requireAccess();
  const mine = ownerFilter(access); // only records this person reaches

  const [openLeads, newLeads, byStage, wonMonth, flagged, recentLeads, recent] = await Promise.all([
    db.lead.count({ where: { ...mine, status: { notIn: ["CONVERTED", "DISQUALIFIED"] } } }),
    db.lead.count({ where: { ...mine, createdAt: { gte: weekAgo } } }),
    db.opportunity.groupBy({ by: ["stage"], where: { ...mine, stage: { notIn: ["WON", "LOST"] } }, _sum: { amount: true }, _count: { _all: true } }),
    db.opportunity.aggregate({ where: { ...mine, stage: "WON", updatedAt: { gte: monthStart } }, _sum: { amount: true }, _count: { _all: true } }),
    db.contact.count({ where: { ...mine, emailStatus: "BOUNCED" } }),
    db.lead.findMany({ where: { ...mine, status: { not: "CONVERTED" } }, orderBy: { createdAt: "desc" }, take: 5 }),
    db.activity.findMany({ where: access.ownerIds ? { OR: [{ contact: mine }, { lead: mine }, { account: mine }, { opportunity: mine }] } : {}, orderBy: { occurredAt: "desc" }, take: 6, include: { contact: true, lead: true } }),
  ]);

  const pipeline = byStage.reduce((s, g) => s + Number(g._sum.amount ?? 0), 0);
  const openCount = byStage.reduce((s, g) => s + g._count._all, 0);
  const max = Math.max(1, ...byStage.map((g) => Number(g._sum.amount ?? 0)));
  const stage = (k: string) => byStage.find((g) => g.stage === k);

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Your leads, accounts and opportunities at a glance.">
        <LinkButton href="/leads/new" primary scroll={false}>+ New lead</LinkButton>
      </PageHeader>

      <Tiles>
        <Tile label="Open leads" value={openLeads} sub={<span className="text-green-700">+{newLeads} this week</span>} />
        <Tile label="Pipeline value" value={money(pipeline)} sub={`${openCount} open opportunities`} />
        <Tile label="Won this month" value={money(wonMonth._sum.amount)} sub={`${wonMonth._count._all} opportunities won`} />
        <Tile label="Flagged contacts" value={flagged} sub={flagged ? <Link href="/contacts?status=BOUNCED" className="text-red-700">Emails bounced</Link> : "All emails valid"} />
      </Tiles>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(340px,1fr))] gap-4">
        <Card title="Opportunities by stage" action={<Link href="/pipeline" className="text-[13px] font-medium text-indigo-600">Open board</Link>}>
          <div className="flex flex-col gap-3.5 text-[13px]">
            {STAGES.map((s) => {
              const g = stage(s.key);
              const amount = Number(g?._sum.amount ?? 0);
              return (
                <div key={s.key}>
                  <div className="mb-1.5 flex justify-between">
                    <span>{s.label} · {g?._count._all ?? 0}</span>
                    <span className="text-gray-500">{money(amount)}</span>
                  </div>
                  <div className="h-2 rounded bg-gray-100">
                    <div className={`h-2 rounded ${s.color}`} style={{ width: `${(amount / max) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card title="Latest activity">
          <ul className="divide-y divide-gray-100">
            {recent.map((a) => {
              const who = a.contact ? `${a.contact.firstName} ${a.contact.lastName}` : a.lead ? `${a.lead.firstName} ${a.lead.lastName}` : "";
              const href = a.contactId ? `/contacts/${a.contactId}` : a.leadId ? `/leads/${a.leadId}` : a.opportunityId ? `/opportunities/${a.opportunityId}` : "#";
              return (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link href={href} className="text-sm font-medium">{a.subject}</Link>
                    <div className="text-xs text-gray-500">{[a.type.toLowerCase(), who].filter(Boolean).join(" · ")}</div>
                  </div>
                  <span className="text-xs text-gray-500">{ago(a.occurredAt)}</span>
                </li>
              );
            })}
            {!recent.length && <li className="py-2.5 text-sm text-gray-500">No activity yet.</li>}
          </ul>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Newest leads</h2>
        <Link href="/leads" className="text-[13px] font-medium text-indigo-600">View all</Link>
      </div>
      <DataTable columns={OBJECTS.leads.columns} rows={recentLeads} />
    </>
  );
}
