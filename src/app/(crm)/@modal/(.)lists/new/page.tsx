import { RouteModal } from "@/components/Modal";
import { NewMarketingListForm } from "@/components/MarketingForms";

export default function NewListModal() {
  return (
    <RouteModal title="New list" width={520}>
      <NewMarketingListForm />
    </RouteModal>
  );
}
