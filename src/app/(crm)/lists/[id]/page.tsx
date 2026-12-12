import Link from "next/link";
import { notFound } from "next/navigation";
import { AddMembersForm, RemoveMemberButton } from "@/components/MarketingForms";
import { ModalButton } from "@/components/Modal";
import { TrackRecord } from "@/components/OpenRecords";
import { Chip, Field, btnPrimary, btnSecondary } from "@/components/ui";
import { deleteMarketingList } from "@/lib/marketing-actions";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { db } from "@/lib/db";
import { ago, fullName } from "@/lib/format";
import { can, ownerFilter, reachesOwner, requireAccess } from "@/lib/permissions";

export default async function ListDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "read")) notFound();
  const list = await db.marketingList.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      campaigns: { include: { campaign: { select: { id: true, name: true } } } },
      members: {
        orderBy: { addedAt: "desc" },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, email: true, emailStatus: true, emailOptIn: true, account: { select: { name: true } } } },
          lead: { select: { id: true, firstName: true, lastName: true, email: true, company: true, status: true } },
        },
      },
    },
  });
  if (!list || !reachesOwner(access, list.ownerId)) notFound();
  const canEdit = can(access, "CAMPAIGN", "edit");
  const isContacts = list.kind === "CONTACT";

  // People you can add: those you can see and who aren't in the list yet.
  const inList = new Set(list.members.map((m) => m.contactId ?? m.leadId));
  const candidates = canEdit
    ? isContacts
      ? (await db.contact.findMany({ where: ownerFilter(access), select: { id: true, firstName: true, lastName: true, email: true, account: { select: { name: true } } }, orderBy: { lastName: "asc" }, take: 2000 }))
          .filter((c) => !inList.has(c.id))
          .map((c) => ({ id: c.id, name: fullName(c), sub: [c.account?.name, c.email].filter(Boolean).join(" · ") }))
      : (await db.lead.findMany({ where: { ...ownerFilter(access), status: { not: "CONVERTED" } }, select: { id: true, firstName: true, lastName: true, email: true, company: true }, orderBy: { lastName: "asc" }, take: 2000 }))
          .filter((l) => !inList.has(l.id))
          .map((l) => ({ id: l.id, name: fullName(l), sub: [l.company, l.email].filter(Boolean).join(" · ") }))
    : [];
  const unreachable = list.members.filter((m) => (m.contact ? m.contact.emailStatus === "BOUNCED" || !m.contact.emailOptIn || !m.contact.email : !m.lead?.email)).length;

  return (
    <>
      <TrackRecord href={`/lists/${id}`} label={list.name} kind={isContacts ? "Contact list" : "Lead list"} />
      <div><Link href="/lists" className="text-[13px] font-medium text-indigo-600">← Lists</Link></div>
      <section className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white px-6 py-5">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-60 flex-1">
            <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">{isContacts ? "Contact list" : "Lead list"}</div>
            <h1 className="mt-0.5 text-2xl font-bold">{list.name}</h1>
            {list.description && <p className="mt-1 text-sm text-gray-600">{list.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2.5">
            {canEdit && (
              <ModalButton label={`+ Add ${isContacts ? "contacts" : "leads"}`} title={`Add ${isContacts ? "contacts" : "leads"} to ${list.name}`} className={btnPrimary} width={560}>
                <AddMembersForm listId={id} candidates={candidates} kindLabel={isContacts ? "Contacts" : "Leads"} />
              </ModalButton>
            )}
            {can(access, "CAMPAIGN", "delete") && (
              <ConfirmDelete action={deleteMarketingList.bind(null, id)} what={list.name} label="Delete list" className={btnSecondary} />
            )}
          </div>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-4 border-t border-gray-100 pt-4">
          <Field label="People">{list.members.length}</Field>
          <Field label="Can't be emailed">{unreachable ? <span className="text-red-700">{unreachable} (bounced, opted out or no email)</span> : "None"}</Field>
          <Field label="Used in">{list.campaigns.length ? list.campaigns.map((c) => <Link key={c.campaign.id} href={`/campaigns/${c.campaign.id}`} className="mr-2 text-indigo-600">{c.campaign.name}</Link>) : "No campaigns yet"}</Field>
          <Field label="Owner">{list.owner?.name ?? "—"}</Field>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="crm-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: "30%" }}>Name</th>
              <th scope="col" style={{ width: "24%" }}>{isContacts ? "Account" : "Company"}</th>
              <th scope="col" style={{ width: "24%" }}>Email</th>
              <th scope="col" style={{ width: "12%" }}>Added</th>
              <th scope="col" style={{ width: "10%" }}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {list.members.map((m) => {
              const person = m.contact ?? m.lead;
              if (!person) return null;
              const href = m.contact ? `/contacts/${m.contact.id}` : `/leads/${m.lead!.id}`;
              return (
                <tr key={m.id}>
                  <td><Link href={href} className="font-semibold hover:text-indigo-700">{fullName(person)}</Link></td>
                  <td>{m.contact ? m.contact.account?.name ?? "—" : m.lead?.company ?? "—"}</td>
                  <td>
                    {person.email ?? <span className="text-gray-500">No email</span>}
                    {m.contact?.emailStatus === "BOUNCED" && <span className="ml-2"><Chip color="red">Bounced</Chip></span>}
                    {m.contact && !m.contact.emailOptIn && m.contact.emailStatus !== "BOUNCED" && <span className="ml-2"><Chip color="gray">Opted out</Chip></span>}
                  </td>
                  <td className="text-gray-500">{ago(m.addedAt)}</td>
                  <td>{canEdit && <RemoveMemberButton memberId={m.id} />}</td>
                </tr>
              );
            })}
            {!list.members.length && (
              <tr><td colSpan={5} className="py-10 text-center text-gray-500">Nobody in this list yet.</td></tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
