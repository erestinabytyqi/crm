import Link from "next/link";
import type { ObjectKey } from "@prisma/client";
import { Chip } from "@/components/ui";
import { NewFieldForm } from "@/components/NewFieldForm";
import { ModalButton } from "@/components/Modal";
import { btnPrimary } from "@/components/ui";
import { deleteField } from "@/lib/actions";
import { db } from "@/lib/db";
import { label } from "@/lib/format";
import { MAX_CUSTOM_FIELDS } from "@/lib/limits";
import { OBJECTS } from "@/lib/objects";
import { requireAccess } from "@/lib/permissions";
import { NoAccess } from "@/components/NoAccess";

const OBJECT_KEYS: ObjectKey[] = ["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY"];
const NAMES: Record<string, string> = { LEAD: "Leads", ACCOUNT: "Accounts", CONTACT: "Contacts", OPPORTUNITY: "Opportunities" };

export default async function FieldsPage({ searchParams }: { searchParams: Promise<{ object?: string }> }) {
  const { object: raw } = await searchParams;
  const access = await requireAccess();
  if (!access.manageSettings) return <NoAccess what="custom fields (needs Manage settings)" />;
  const object = (OBJECT_KEYS.includes(raw as ObjectKey) ? raw : "ACCOUNT") as ObjectKey;

  const [defs, counts] = await Promise.all([
    db.fieldDefinition.findMany({ where: { object }, orderBy: { position: "asc" } }),
    db.fieldDefinition.groupBy({ by: ["object"], _count: { _all: true } }),
  ]);
  const countOf = (k: string) => counts.find((c) => c.object === k)?._count._all ?? 0;
  const standard = Object.values(OBJECTS).find((o) => o.key === object)?.fields ?? [];
  const used = defs.length;

  return (
    <div className="flex flex-wrap items-start gap-5">
      <nav aria-label="Objects" className="flex max-w-[220px] flex-[1_1_200px] flex-col gap-0.5">
        <div className="px-3 pb-1.5 text-xs font-semibold text-gray-500">Objects · custom fields</div>
        {OBJECT_KEYS.map((k) => (
          <Link
            key={k}
            href={`/settings/fields?object=${k}`}
            aria-current={k === object ? "true" : undefined}
            className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm ${k === object ? "bg-indigo-50 font-semibold text-indigo-800" : "font-medium text-gray-700 hover:bg-gray-50"}`}
          >
            {NAMES[k]}
            <span className="text-xs font-medium text-gray-500">{countOf(k)}/{MAX_CUSTOM_FIELDS}</span>
          </Link>
        ))}
      </nav>

      <div className="flex min-w-0 flex-[999_1_520px] flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">{NAMES[object]} · {standard.length + used} fields</h2>
            {used < MAX_CUSTOM_FIELDS && (
              <ModalButton label="+ New field" title={`New field · ${NAMES[object]}`} className={btnPrimary.replace("h-11", "h-9")} width={480}>
                <NewFieldForm object={object} objectName={NAMES[object]} used={used} max={MAX_CUSTOM_FIELDS} />
              </ModalButton>
            )}
          </div>
          <div className="flex min-w-[220px] flex-col gap-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="font-semibold">Custom fields</span>
              <span><strong>{used}</strong> of {MAX_CUSTOM_FIELDS} used</span>
            </div>
            <div className="h-2 rounded bg-gray-100">
              <div className="h-2 rounded bg-indigo-600" style={{ width: `${(used / MAX_CUSTOM_FIELDS) * 100}%` }} />
            </div>
          </div>
        </div>
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="crm-table">
            <thead>
              <tr>
                <th scope="col" style={{ width: "34%" }}>Field</th>
                <th scope="col" style={{ width: "20%" }}>Type</th>
                <th scope="col" style={{ width: "16%" }}>Kind</th>
                <th scope="col" style={{ width: "16%" }}>Required</th>
                <th scope="col" style={{ width: "14%" }}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {standard.map((f) => (
                <tr key={f.key}>
                  <td className="font-semibold">{f.label}</td>
                  <td>{label(f.type)}</td>
                  <td><Chip>Standard</Chip></td>
                  <td>{f.required ? <span className="font-semibold text-green-700">Yes</span> : <span className="text-gray-500">No</span>}</td>
                  <td />
                </tr>
              ))}
              {defs.map((d) => (
                <tr key={d.id}>
                  <td className="font-semibold">{d.label}</td>
                  <td>{label(d.type)}</td>
                  <td><Chip color="blue">Custom</Chip></td>
                  <td>{d.required ? <span className="font-semibold text-green-700">Yes</span> : <span className="text-gray-500">No</span>}</td>
                  <td>
                    <form action={deleteField.bind(null, d.id)}>
                      <button className="text-[13px] font-medium text-red-700">Delete</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

    </div>
  );
}
