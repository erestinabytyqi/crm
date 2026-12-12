import { notFound } from "next/navigation";
import { RouteModal } from "@/components/Modal";
import { RecordForm } from "@/components/RecordForm";
import { saveRecord } from "@/lib/actions";
import { getObject } from "@/lib/objects";
import { can, requireAccess } from "@/lib/permissions";
import { accountOptions, customFields, ownerOptions } from "@/lib/queries";

// Opened from inside the app (e.g. "+ New lead"): the form pops up over the current page.
export default async function NewRecordModal({ params }: { params: Promise<{ object: string }> }) {
  const { object } = await params;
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
