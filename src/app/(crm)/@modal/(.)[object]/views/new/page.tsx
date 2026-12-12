import { notFound } from "next/navigation";
import { RouteModal } from "@/components/Modal";
import { NewListForm } from "@/components/NewListForm";
import { getObject } from "@/lib/objects";
import { customFields } from "@/lib/queries";
import { listFormOptions } from "@/lib/list-options";

export default async function NewListModal({ params }: { params: Promise<{ object: string }> }) {
  const { object } = await params;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const { filterFields, columns } = listFormOptions(cfg, await customFields(cfg.key));
  return (
    <RouteModal title={`New list view · ${cfg.label}`} width={720}>
      <NewListForm slug={cfg.slug} filterFields={filterFields} columns={columns} />
    </RouteModal>
  );
}
