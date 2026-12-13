import { RouteModal } from "@/components/Modal";
import { NewDashboardForm } from "@/components/NewDashboardForm";
import { pickableReports } from "@/lib/dashboards";
import { requireAccess } from "@/lib/permissions";

export default async function NewDashboardModal() {
  const access = await requireAccess();
  const reports = await pickableReports(access);
  return (
    <RouteModal title="New dashboard" width={560}>
      <NewDashboardForm reports={reports} />
    </RouteModal>
  );
}
