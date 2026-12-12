import { ModalButton } from "@/components/Modal";
import { NewCampaignTypeForm } from "@/components/MarketingForms";
import { NoAccess } from "@/components/NoAccess";
import { Chip, btnPrimary } from "@/components/ui";
import { deleteCampaignType, renameCampaignType, toggleCampaignType } from "@/lib/marketing-actions";
import { TYPE_COLOR } from "@/lib/marketing-queries";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/permissions";

export default async function CampaignTypesPage() {
  const access = await requireAccess();
  if (!access.manageSettings) return <NoAccess what="campaign types (needs Manage settings)" />;
  const types = await db.campaignType.findMany({ orderBy: { position: "asc" }, include: { _count: { select: { campaigns: true } } } });

  return (
    <div className="flex max-w-[760px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-600">The choices for a campaign&apos;s type. Turning one off hides it from new campaigns; existing campaigns keep it.</p>
        <ModalButton label="+ New type" title="New campaign type" className={btnPrimary} width={440}>
          <NewCampaignTypeForm />
        </ModalButton>
      </div>
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="crm-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: "40%" }}>Type</th>
              <th scope="col" style={{ width: "16%" }}>Shown as</th>
              <th scope="col" style={{ width: "14%" }}>Campaigns</th>
              <th scope="col" style={{ width: "30%" }}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {types.map((t) => (
              <tr key={t.id}>
                <td>
                  <form action={renameCampaignType.bind(null, t.id)} className="flex gap-1.5">
                    <label className="sr-only" htmlFor={`type-${t.id}`}>Name</label>
                    <input id={`type-${t.id}`} name="name" defaultValue={t.name} className="h-9 w-full rounded-lg border border-transparent bg-transparent px-2 text-sm font-semibold hover:border-gray-200 focus:border-indigo-300 focus:bg-white" />
                    <button className="h-9 rounded-lg px-2 text-xs font-semibold text-indigo-600">Save</button>
                  </form>
                </td>
                <td><Chip color={t.active ? TYPE_COLOR[t.color] ?? "gray" : "gray"}>{t.active ? t.name : "Off"}</Chip></td>
                <td>{t._count.campaigns}</td>
                <td>
                  <div className="flex justify-end gap-3">
                    <form action={toggleCampaignType.bind(null, t.id)}><button className="text-[13px] font-medium text-gray-600 hover:text-gray-900">{t.active ? "Turn off" : "Turn on"}</button></form>
                    {t._count.campaigns === 0 && <form action={deleteCampaignType.bind(null, t.id)}><button className="text-[13px] font-medium text-gray-600 hover:text-red-700">Delete</button></form>}
                  </div>
                </td>
              </tr>
            ))}
            {!types.length && <tr><td colSpan={4} className="py-8 text-center text-gray-500">No types yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
