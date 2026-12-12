import { NewReportForm } from "@/components/ReportForms";
import { PageHeader } from "@/components/ui";
import { REPORT_OBJECTS } from "@/lib/reports";

export default function NewReportPage() {
  return (
    <>
      <PageHeader title="New report" />
      <div className="max-w-[560px] rounded-xl border border-gray-200 bg-white p-6"><NewReportForm objects={REPORT_OBJECTS} /></div>
    </>
  );
}
