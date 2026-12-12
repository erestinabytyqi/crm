import { NewMarketingListForm } from "@/components/MarketingForms";
import { PageHeader } from "@/components/ui";

export default function NewListPage() {
  return (
    <>
      <PageHeader title="New list" />
      <div className="max-w-[560px] rounded-xl border border-gray-200 bg-white p-6"><NewMarketingListForm /></div>
    </>
  );
}
