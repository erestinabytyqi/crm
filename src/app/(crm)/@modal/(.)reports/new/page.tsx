import { RouteModal } from "@/components/Modal";
import { NewReportForm } from "@/components/ReportForms";
import { REPORT_OBJECTS } from "@/lib/reports";

export default function NewReportModal() {
  return (
    <RouteModal title="New report" width={600}>
      <NewReportForm objects={REPORT_OBJECTS} />
    </RouteModal>
  );
}
