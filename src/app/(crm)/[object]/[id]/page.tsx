import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityPanel } from "@/components/ActivityPanel";
import type { FeedItem } from "@/components/ActivityFeed";
import { CustomValue, StandardValue } from "@/components/FieldValue";
import { TrackRecord } from "@/components/OpenRecords";
import { Card, Chip, Field, btnPrimary, btnSecondary, inputCls } from "@/components/ui";
import { clearBounce, convertLead, moveOpportunity } from "@/lib/actions";
import { ago, date, fullName, money } from "@/lib/format";
import { getObject, StatusChip, type Row } from "@/lib/objects";
import { accountOptions, coworkers, customFields, getActivities, getRecord, ownerOptions } from "@/lib/queries";
import { toFeedItem } from "@/lib/feed";
import { db } from "@/lib/db";
import { RecordForm } from "@/components/RecordForm";
import { saveRecord } from "@/lib/actions";
import { can, requireAccess } from "@/lib/permissions";
import { deleteRecord } from "@/lib/actions";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { SendEmailButton } from "@/components/MailForms";
import { myMailbox } from "@/lib/queries";

type Props = { params: Promise<{ object: string; id: string }>; searchParams: Promise<{ edit?: string; activity?: string }> };

const STAGES = ["QUALIFICATION", "CONTACTED", "PROPOSAL", "NEGOTIATION", "WON"] as const;
const STAGE_LABEL: Record<string, string> = { QUALIFICATION: "Qualification", CONTACTED: "Contacted", PROPOSAL: "Proposal sent", NEGOTIATION: "Negotiation", WON: "Won" };

export default async function RecordPage({ params, searchParams }: Props) {
  const { object, id } = await params;
  const { edit, activity: openActivityId } = await searchParams;
  const cfg = getObject(object);
  if (!cfg) notFound();

  const access = await requireAccess();
  const row = await getRecord(access, cfg, id);
  if (!row) notFound();
  const [defs, { items: activities, total: activityTotal }, users] = await Promise.all([customFields(cfg.key), getActivities(cfg, id), coworkers()]);
  const canEdit = can(access, cfg.key, "edit");
  const editing = canEdit && edit === "1";
  const mailbox = (cfg.model === "contact" || cfg.model === "lead") && canEdit ? await myMailbox(access.userId) : null;
  const [accounts, owners] = editing ? await Promise.all([accountOptions(access), ownerOptions(access)]) : [[], []];

  const title = cfg.title(row);
  const headerFields = cfg.fields.filter((f) => f.header);
  const detailFields = cfg.fields.filter((f) => !f.header);
  const feed: FeedItem[] = activities.map((a) => toFeedItem(a, access.userId));

  return (
    <>
      <TrackRecord href={`/${cfg.slug}/${id}`} label={title} kind={cfg.singular} />

      {cfg.model === "contact" && row.emailStatus === "BOUNCED" && <BounceBanner row={row} />}

      {/* Header */}
      <section className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white px-6 py-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-60 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{cfg.singular}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold">{title}</h1>
              {cfg.status && <StatusChip value={String(row[cfg.status.field])} />}
              {cfg.model === "contact" && cfg.status?.field !== "emailStatus" && <StatusChip value={row.emailStatus} />}
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {mailbox && row.email && row.emailStatus !== "BOUNCED" && (
              <SendEmailButton slug={cfg.slug as "contacts" | "leads"} recordId={id} to={String(row.email)} name={title} />
            )}
            {canEdit && !editing && (
              <Link href={`/calendar?new=${cfg.slug}:${id}`} className={btnSecondary}>Schedule</Link>
            )}
            {canEdit && !editing && (
              <Link href={`/${cfg.slug}/${id}?edit=1`} scroll={false} className={btnSecondary}>
                Edit
              </Link>
            )}
            {can(access, cfg.key, "delete") && (
              <ConfirmDelete action={deleteRecord.bind(null, cfg.slug, id)} what={title} className={btnSecondary} />
            )}
            {canEdit && cfg.model === "lead" && row.status !== "CONVERTED" && (
              <form action={convertLead.bind(null, id)}>
                <button className={btnPrimary}>Convert lead</button>
              </form>
            )}
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 border-t border-gray-100 pt-4">
          {headerFields.map((f) => (
            <Field key={f.key} label={f.label}>
              <StandardValue field={f} row={row} />
            </Field>
          ))}
          {cfg.model === "contact" && (
            <>
              <Field label="Last contacted">{ago(row.lastContactedAt)}</Field>
              <Field label="Last reply">{row.lastRepliedAt ? ago(row.lastRepliedAt) : "Never replied"}</Field>
            </>
          )}
        </div>
      </section>

      {cfg.model === "opportunity" && <StagePath id={id} stage={row.stage} />}

      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
          {cfg.model === "contact" && <ContactHistory row={row} />}

          {editing ? (
            <section key="edit" className="animate-in flex flex-col gap-4 rounded-xl border border-indigo-200 bg-white p-5 ring-4 ring-indigo-50">
              <h2 className="text-base font-semibold">Edit {cfg.singular.toLowerCase()}</h2>
              <RecordForm
                variant="inline"
                action={saveRecord.bind(null, cfg.slug, id)}
                fields={cfg.fields}
                customDefs={defs}
                accounts={accounts}
                owners={owners}
                currentUserId={access.userId}
                values={JSON.parse(JSON.stringify(row))}
                cancelHref={`/${cfg.slug}/${id}`}
              />
            </section>
          ) : (
            <Card key="view" title="Details" action={canEdit ? <Link href={`/${cfg.slug}/${id}?edit=1`} scroll={false} className="text-[13px] font-medium text-indigo-600">Edit</Link> : undefined}>
            <div className="grid grid-cols-2 gap-4">
              {detailFields.map((f) => (
                <Field key={f.key} label={f.label}>
                  <StandardValue field={f} row={row} />
                </Field>
              ))}
              {defs.map((d) => (
                <Field key={d.id} label={d.label}>
                  <CustomValue def={d} row={row} />
                </Field>
              ))}
            </div>
          </Card>
          )}

          <Related cfgModel={cfg.model} row={row} />
        </div>

        <div className="flex max-w-[520px] flex-[1_1_400px] flex-col gap-5">
          <ActivityPanel slug={cfg.slug} recordId={id} items={feed} total={activityTotal} canLog={canEdit} users={users} currentUserId={access.userId} openActivityId={openActivityId} />
        </div>
      </div>
    </>
  );
}


function BounceBanner({ row }: { row: Row }) {
  return (
    <section role="alert" className="flex flex-wrap items-center gap-3.5 rounded-xl border border-red-200 bg-red-50 px-5 py-4">
      <div className="min-w-0 flex-[1_1_360px]">
        <div className="text-sm font-bold text-red-800">Flagged: email bounced on {date(row.bouncedAt)}</div>
        <div className="mt-0.5 text-[13px] text-red-900">
          {row.email} {row.bounceReason ? `— ${row.bounceReason}` : ""}. This contact is left out of campaigns until you update the address.
        </div>
      </div>
      <form action={clearBounce.bind(null, row.id)} className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="new-email">New email address</label>
        <input id="new-email" name="email" type="email" placeholder="New email address" className={`${inputCls} h-10 w-64`} />
        <button className="h-10 rounded-[10px] bg-red-700 px-4 text-sm font-semibold text-white">Update &amp; clear flag</button>
      </form>
    </section>
  );
}

function StagePath({ id, stage }: { id: string; stage: string }) {
  const current = STAGES.indexOf(stage as (typeof STAGES)[number]);
  return (
    <section className="flex flex-wrap gap-1.5 rounded-xl border border-gray-200 bg-white px-5 py-4">
      {STAGES.map((s, i) => (
        <form key={s} action={moveOpportunity.bind(null, id, s)} className="flex-[1_1_120px]">
          <button
            aria-current={i === current ? "step" : undefined}
            className={`h-10 w-full rounded-lg text-[13px] font-semibold ${
              i < current ? "bg-indigo-100 text-indigo-800" : i === current ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {i < current ? "✓ " : ""}
            {STAGE_LABEL[s]}
          </button>
        </form>
      ))}
    </section>
  );
}

async function ContactHistory({ row }: { row: Row }) {
  const [sent, received] = await Promise.all([
    db.activity.count({ where: { contactId: row.id, type: "EMAIL", direction: "SENT" } }),
    db.activity.count({ where: { contactId: row.id, type: "EMAIL", direction: "RECEIVED" } }),
  ]);
  const stat = (l: string, v: string, s?: string, cls = "") => (
    <div className="rounded-[10px] border border-gray-200 p-3.5">
      <div className="text-xs text-gray-500">{l}</div>
      <div className={`mt-1 text-base font-bold ${cls}`}>{v}</div>
      {s && <div className="mt-0.5 text-xs text-gray-600">{s}</div>}
    </div>
  );
  return (
    <Card title="Contact history">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        {stat("Last contacted", ago(row.lastContactedAt))}
        {stat("Last reply", row.lastRepliedAt ? ago(row.lastRepliedAt) : "None", undefined, row.lastRepliedAt ? "text-green-700" : "text-gray-500")}
        {stat("Reply rate", sent ? `${Math.round((Math.min(received, sent) / sent) * 100)}%` : "—", `${received} replies to ${sent} emails`)}
        {stat("Email status", row.emailStatus === "BOUNCED" ? "Bounced" : "Valid", undefined, row.emailStatus === "BOUNCED" ? "text-red-700" : "text-green-700")}
      </div>
    </Card>
  );
}

function Related({ cfgModel, row }: { cfgModel: string; row: Row }) {
  if (cfgModel === "account") {
    return (
      <>
        <Card title={`Contacts · ${row.contacts.length}`} action={<Link href="/contacts/new" className="text-[13px] font-medium text-indigo-600">+ Add contact</Link>}>
          <ul className="divide-y divide-gray-100">
            {row.contacts.map((c: Row) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link href={`/contacts/${c.id}`} className="font-semibold">{fullName(c as never)}</Link>
                <span className="text-gray-500">{c.title ?? ""}</span>
                {c.emailStatus === "BOUNCED" ? <Chip color="red">Bounced</Chip> : <span className="text-gray-500">{c.email ?? ""}</span>}
              </li>
            ))}
            {!row.contacts.length && <li className="py-2.5 text-sm text-gray-500">No contacts yet.</li>}
          </ul>
        </Card>
        <Card title={`Opportunities · ${row.opportunities.length}`} action={<Link href="/opportunities/new" className="text-[13px] font-medium text-indigo-600">+ New</Link>}>
          <ul className="divide-y divide-gray-100">
            {row.opportunities.map((o: Row) => (
              <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <Link href={`/opportunities/${o.id}`} className="font-semibold">{o.name}</Link>
                <StatusChip value={o.stage} />
                <strong>{money(o.amount)}</strong>
              </li>
            ))}
            {!row.opportunities.length && <li className="py-2.5 text-sm text-gray-500">No opportunities yet.</li>}
          </ul>
        </Card>
      </>
    );
  }
  if (cfgModel === "contact") {
    return (
      <Card title={`Opportunities · ${row.opportunityRoles.length}`}>
        <ul className="divide-y divide-gray-100">
          {row.opportunityRoles.map((r: Row) => (
            <li key={r.opportunityId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Link href={`/opportunities/${r.opportunityId}`} className="font-semibold">{r.opportunity.name}</Link>
              <Chip color="blue">{r.role}</Chip>
              <StatusChip value={r.opportunity.stage} />
            </li>
          ))}
          {!row.opportunityRoles.length && <li className="py-2.5 text-sm text-gray-500">Not part of any opportunity yet.</li>}
        </ul>
      </Card>
    );
  }
  if (cfgModel === "opportunity") {
    return (
      <Card title="Contact roles">
        <ul className="divide-y divide-gray-100">
          {row.contacts.map((r: Row) => (
            <li key={r.contactId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <Link href={`/contacts/${r.contactId}`} className="font-semibold">{fullName(r.contact)}</Link>
              <Chip color="blue">{r.role}</Chip>
              <span className="text-gray-500">{ago(r.contact.lastContactedAt)}</span>
            </li>
          ))}
          {!row.contacts.length && <li className="py-2.5 text-sm text-gray-500">No contacts linked.</li>}
        </ul>
      </Card>
    );
  }
  if (cfgModel === "lead" && row.status !== "CONVERTED") {
    return (
      <section className="flex flex-col gap-3 rounded-xl border border-indigo-200 bg-[#fafaff] p-5">
        <h2 className="text-base font-semibold">When you convert this lead</h2>
        <p className="text-[13px] text-gray-600">
          A new account ({row.company || fullName(row as never)}), a contact ({fullName(row as never)}) and an opportunity are created. All logged emails and activity move with it.
        </p>
        <form action={convertLead.bind(null, row.id)}>
          <button className={btnSecondary}>Convert now</button>
        </form>
      </section>
    );
  }
  return null;
}
