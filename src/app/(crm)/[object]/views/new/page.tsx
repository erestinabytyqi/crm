import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getObject } from "@/lib/objects";
import { customFields } from "@/lib/queries";
import { NewListForm } from "@/components/NewListForm";
import { listFormOptions } from "@/lib/list-options";

// Full-page version (opened directly by URL). From inside the app it opens as a pop-up instead.
export default async function NewListPage({ params }: { params: Promise<{ object: string }> }) {
  const { object } = await params;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const { filterFields, columns } = listFormOptions(cfg, await customFields(cfg.key));

  return (
    <>
      <div>
        <Link href={`/${cfg.slug}`} className="text-[13px] font-medium text-indigo-600">← {cfg.label}</Link>
      </div>
      <PageHeader title={`New list view · ${cfg.label}`} subtitle="Save a filtered list with the columns you want to see." />
      <div className="max-w-[760px] rounded-xl border border-gray-200 bg-white p-6">
        <NewListForm slug={cfg.slug} filterFields={filterFields} columns={columns} />
      </div>
    </>
  );
}
