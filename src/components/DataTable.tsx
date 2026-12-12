import type { Column, Row } from "@/lib/objects";
import { BulkDelete, type DeleteResult } from "./ConfirmDelete";

type Selectable = {
  /** Unique per table on the page, e.g. "leads" */
  id: string;
  /** "lead" → "3 leads selected" */
  noun: string;
  /** Bound server action that deletes the given ids */
  onDelete: (ids: string[]) => Promise<DeleteResult>;
};

export function DataTable({ columns, rows, empty = "Nothing here yet.", select }: { columns: Column[]; rows: Row[]; empty?: string; select?: Selectable }) {
  const span = columns.length + (select ? 1 : 0);
  return (
    <>
      {select && <BulkDelete formId={select.id} noun={select.noun} action={select.onDelete} />}
      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="overflow-x-auto">
          <table className="crm-table">
            <thead>
              <tr>
                {select && (
                  <th scope="col" style={{ width: 44 }}>
                    <input type="checkbox" data-bulk-all={select.id} aria-label="Select all rows" className="h-4 w-4 accent-indigo-600" disabled={!rows.length} />
                  </th>
                )}
                {columns.map((c) => (
                  <th key={c.key} scope="col" style={{ width: `${c.width}%` }}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  {select && (
                    <td>
                      <input type="checkbox" data-bulk={select.id} value={r.id} aria-label="Select row" className="h-4 w-4 accent-indigo-600" />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key}>{c.render(r)}</td>
                  ))}
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={span} className="py-10 text-center text-gray-500">
                    {empty}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
