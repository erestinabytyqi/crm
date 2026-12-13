import { notFound } from "next/navigation";
import { RouteModal } from "@/components/Modal";
import { RecordForm } from "@/components/RecordForm";
import { saveRecord } from "@/lib/actions";
import { getObject } from "@/lib/objects";
import { can, requireAccess } from "@/lib/permissions";
import { accountOptions, customFields, ownerOptions } from "@/lib/queries";
import NewCampaignModal from "../../(.)campaigns/new/page";
import NewListModal from "../../(.)lists/new/page";
import NewReportModal from "../../(.)reports/new/page";
import NewDashboardModal from "../../(.)dashboards/new/page";

// The dynamic [object] segment also catches /reports/new, /campaigns/new and /lists/new,
// so those pop-ups are handed off from here.
const OTHER: Record<string, () => unknown> = { reports: NewReportModal, campaigns: NewCampaignModal, lists: NewListModal, dashboards: NewDashboardModal };

// Opened from inside the app (e.g. "+ New lead"): the form pops up over the current page.
export default async function NewRecordModal({ params }: { params: Promise<{ object: string }> }) {
  const { object } = await params;
  const Other = OTHER[object] as (() => React.ReactNode) | undefined;
  if (Other) return <Other />;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const access = await requireAccess();
  if (!can(access, cfg.key, "create")) return null;
  const [defs, accounts, owners] = await Promise.all([customFields(cfg.key), accountOptions(access), ownerOptions(access)]);

  return (
    <RouteModal title={`New ${cfg.singular.toLowerCase()}`} width={760}>
      <RecordForm
        variant="modal"
        action={saveRecord.bind(null, cfg.slug, null)}
        fields={cfg.fields}
        customDefs={defs}
        accounts={accounts}
        owners={owners}
        currentUserId={access.userId}
        cancelHref={`/${cfg.slug}`}
      />
    </RouteModal>
  );
}
