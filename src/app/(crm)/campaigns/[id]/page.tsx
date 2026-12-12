import Link from "next/link";
import { notFound } from "next/navigation";
import { AddStepForm, BuildRecipientsButton, DeleteStepButton, EditCampaignForm, StatusSelect } from "@/components/MarketingForms";
import { ModalButton } from "@/components/Modal";
import { TrackRecord } from "@/components/OpenRecords";
import { Card, Chip, Field, Tile, Tiles, btnPrimary, btnSecondary } from "@/components/ui";
import { deleteCampaign } from "@/lib/marketing-actions";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { campaignFormOptions, TYPE_COLOR } from "@/lib/marketing-queries";
import { db } from "@/lib/db";
import { date, fullName } from "@/lib/format";
import { can, reachesOwner, requireAccess } from "@/lib/permissions";

const RECIPIENT_COLOR = { PENDING: "gray", SENT: "blue", OPENED: "sky", REPLIED: "green", BOUNCED: "red" } as const;

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const { id } = await params;
  const { edit } = await searchParams;
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "read")) notFound();
  const c = await db.campaign.findUnique({
    where: { id },
    include: {
      type: true,
      owner: { select: { name: true } },
      lists: { include: { list: { include: { _count: { select: { members: true } } } } } },
      steps: { orderBy: { order: "asc" } },
      recipients: {
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, account: { select: { name: true } } } },
          lead: { select: { id: true, firstName: true, lastName: true, email: true, company: true } },
        },
      },
    },
  });
  if (!c || !reachesOwner(access, c.ownerId)) notFound();
  const canEdit = can(access, "CAMPAIGN", "edit");
  const editing = canEdit && edit === "1";
  const options = editing ? await campaignFormOptions(access) : null;
  const count = (s: string) => c.recipients.filter((r) => r.status === s).length;
  const sent = c.recipients.filter((r) => r.status !== "PENDING").length;
  const pct = (a: number) => (sent ? `${Math.round((a / sent) * 100)}%` : "—");

  return (
    <>
      <TrackRecord href={`/campaigns/${id}`} label={c.name} kind="Campaign" />
      <section className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white px-6 py-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-60 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Campaign</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold">{c.name}</h1>
              {c.type && <Chip color={TYPE_COLOR[c.type.color] ?? "gray"}>{c.type.name}</Chip>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canEdit && <StatusSelect id={id} status={c.status} />}
            {canEdit && !editing && <Link href={`/campaigns/${id}?edit=1`} scroll={false} className={btnSecondary}>Edit</Link>}
            {can(access, "CAMPAIGN", "delete") && <ConfirmDelete action={deleteCampaign.bind(null, id)} what={c.name} className={btnSecondary} />}
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 border-t border-gray-100 pt-4">
          <Field label="Audience">
            {c.lists.length ? c.lists.map((l) => <Link key={l.listId} href={`/lists/${l.listId}`} className="mr-2 text-indigo-600">{l.list.name} ({l.list._count.members})</Link>) : "No lists yet"}
          </Field>
          <Field label="Starts">{date(c.startsAt)}</Field>
          <Field label="Steps">{c.steps.length}</Field>
          <Field label="Owner">{c.owner?.name ?? "—"}</Field>
        </div>
      </section>

      {editing && options && (
        <EditCampaignForm
          id={id}
          types={options.types}
          lists={options.lists}
          values={{ name: c.name, typeId: c.typeId, startsAt: c.startsAt?.toISOString() ?? null, description: c.description, listIds: c.lists.map((l) => l.listId) }}
        />
      )}

      <Tiles>
        <Tile label="Recipients" value={c.recipients.length} sub={`${count("PENDING")} waiting`} />
        <Tile label="Sent" value={sent} />
        <Tile label="Opened" value={pct(count("OPENED") + count("REPLIED"))} />
        <Tile label="Replied" value={pct(count("REPLIED"))} />
        <Tile label="Bounced" value={count("BOUNCED")} />
      </Tiles>

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-5">
          {c.description && !editing && <Card title="Goal"><p className="whitespace-pre-line text-sm text-gray-700">{c.description}</p></Card>}
          <Card
            title={`Email sequence · ${c.steps.length}`}
            action={canEdit ? (
              <ModalButton label="+ Add email step" title={`Step ${c.steps.length + 1}`} className={btnPrimary.replace("h-11", "h-9")} width={620}>
                <AddStepForm campaignId={id} nextNumber={c.steps.length + 1} />
              </ModalButton>
            ) : undefined}
          >
            <ol className="flex flex-col">
              {c.steps.map((s, i) => (
                <li key={s.id} className="animate-in flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-indigo-600 text-[13px] font-bold text-white">{i + 1}</span>
                    {i < c.steps.length - 1 && <span className="mt-1 w-0.5 flex-1 bg-gray-200" />}
                  </div>
                  <div className="min-w-0 flex-1 pb-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{i === 0 ? "First email" : `Follow-up after ${s.waitDays} day${s.waitDays === 1 ? "" : "s"} without reply`}</span>
                      {canEdit && <DeleteStepButton stepId={s.id} />}
                    </div>
                    <div className="mt-2 rounded-xl border border-gray-200 bg-[#fcfcfd] p-3.5">
                      <div className="text-[13px] font-semibold">{s.subject}</div>
                      <p className="mt-1 line-clamp-4 whitespace-pre-line text-[13px] leading-relaxed text-gray-600">{s.body}</p>
                    </div>
                  </div>
                </li>
              ))}
              {!c.steps.length && <li className="py-4 text-sm text-gray-500">No emails yet. Add the first step.</li>}
            </ol>
          </Card>
        </div>

        <div className="flex max-w-[520px] flex-[1_1_380px] flex-col gap-5">
          <Card title={`Recipients · ${c.recipients.length}`} action={canEdit && c.lists.length ? <BuildRecipientsButton campaignId={id} /> : undefined}>
            <ul className="-mx-1 max-h-[520px] divide-y divide-gray-100 overflow-y-auto">
              {c.recipients.map((r) => {
                const p = r.contact ?? r.lead;
                if (!p) return null;
                return (
                  <li key={r.id} className="flex items-center gap-3 px-1 py-2.5">
                    <div className="min-w-0 flex-1">
                      <Link href={r.contact ? `/contacts/${r.contact.id}` : `/leads/${r.lead!.id}`} className="text-sm font-medium hover:text-indigo-700">{fullName(p)}</Link>
                      <div className="truncate text-xs text-gray-500">{[r.contact?.account?.name ?? r.lead?.company, p.email].filter(Boolean).join(" · ")}</div>
                    </div>
                    <Chip color={RECIPIENT_COLOR[r.status]}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}</Chip>
                  </li>
                );
              })}
              {!c.recipients.length && (
                <li className="px-1 py-4 text-sm text-gray-500">
                  {c.lists.length ? "Click “Add recipients from lists” to fill this from the audience." : "Add a contact or lead list to the campaign first (Edit)."}
                </li>
              )}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
