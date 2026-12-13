import { NewDashboardForm } from "@/components/NewDashboardForm";
import { PageHeader } from "@/components/ui";
import { pickableReports } from "@/lib/dashboards";
import { requireAccess } from "@/lib/permissions";

export default async function NewDashboardPage() {
  const access = await requireAccess();
  const reports = await pickableReports(access);
  return (
    <>
      <PageHeader title="New dashboard" />
      <div className="max-w-[600px] rounded-xl border border-gray-200 bg-white p-6"><NewDashboardForm reports={reports} /></div>
    </>
  );
}
