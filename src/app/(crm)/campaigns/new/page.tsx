import { NewCampaignForm } from "@/components/MarketingForms";
import { PageHeader } from "@/components/ui";
import { campaignFormOptions } from "@/lib/marketing-queries";
import { requireAccess } from "@/lib/permissions";

export default async function NewCampaignPage() {
  const access = await requireAccess();
  const { types, lists } = await campaignFormOptions(access);
  return (
    <>
      <PageHeader title="New campaign" />
      <div className="max-w-[640px] rounded-xl border border-gray-200 bg-white p-6"><NewCampaignForm types={types} lists={lists} /></div>
    </>
  );
}
