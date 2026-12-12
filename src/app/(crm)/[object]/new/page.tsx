import { notFound } from "next/navigation";
import { RecordForm } from "@/components/RecordForm";
import { PageHeader } from "@/components/ui";
import { saveRecord } from "@/lib/actions";
import { getObject } from "@/lib/objects";
import { accountOptions, customFields, ownerOptions } from "@/lib/queries";
import { can, requireAccess } from "@/lib/permissions";
import { NoAccess } from "@/components/NoAccess";

export default async function NewRecordPage({ params }: { params: Promise<{ object: string }> }) {
  const { object } = await params;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const access = await requireAccess();
  if (!can(access, cfg.key, "create")) return <NoAccess what={`new ${cfg.label.toLowerCase()}`} />;
  const [defs, accounts, owners] = await Promise.all([customFields(cfg.key), accountOptions(access), ownerOptions(access)]);

  return (
    <>
      <PageHeader title={`New ${cfg.singular.toLowerCase()}`} />
      <RecordForm action={saveRecord.bind(null, cfg.slug, null)} fields={cfg.fields} customDefs={defs} accounts={accounts} owners={owners} currentUserId={access.userId} cancelHref={`/${cfg.slug}`} />
    </>
  );
}
