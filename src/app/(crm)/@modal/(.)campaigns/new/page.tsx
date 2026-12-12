import { RouteModal } from "@/components/Modal";
import { NewCampaignForm } from "@/components/MarketingForms";
import { campaignFormOptions } from "@/lib/marketing-queries";
import { requireAccess } from "@/lib/permissions";

export default async function NewCampaignModal() {
  const access = await requireAccess();
  const { types, lists } = await campaignFormOptions(access);
  return (
    <RouteModal title="New campaign" width={600}>
      <NewCampaignForm types={types} lists={lists} />
    </RouteModal>
  );
}
