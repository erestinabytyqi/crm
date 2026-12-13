import { PageHeader, LinkButton } from "@/components/ui";
import { TrackRecord } from "@/components/OpenRecords";
import { PipelineBoard, type BoardCard } from "@/components/PipelineBoard";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { ownerFilter, requireAccess } from "@/lib/permissions";

export default async function PipelinePage() {
  const access = await requireAccess();
  const opps = await db.opportunity.findMany({
    where: { ...ownerFilter(access), stage: { not: "LOST" } },
    include: { account: { select: { name: true } } },
    orderBy: { closeDate: "asc" },
  });
  const cards: BoardCard[] = opps.map((o) => ({
    id: o.id,
    name: o.name,
    account: o.account?.name ?? "",
    amount: Number(o.amount),
    stage: o.stage,
    nextStep: o.nextStep ?? "",
  }));
  const open = cards.filter((c) => c.stage !== "WON");

  return (
    <>
      <TrackRecord href="/pipeline" label="Pipeline" kind="Board" />
      <PageHeader title="Opportunities" subtitle={`${open.length} open opportunities worth ${money(open.reduce((s, c) => s + c.amount, 0))}. Drag a card to move it to another stage.`}>
        <LinkButton href="/opportunities">List view</LinkButton>
        <LinkButton href="/opportunities/new" primary scroll={false}>+ New opportunity</LinkButton>
      </PageHeader>
      <PipelineBoard cards={cards} />
    </>
  );
}
