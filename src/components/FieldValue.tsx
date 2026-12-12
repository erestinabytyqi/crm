import Link from "next/link";
import type { FieldDefinition } from "@prisma/client";
import { date, money } from "@/lib/format";
import { StatusChip, type FieldSpec, type Row } from "@/lib/objects";

/** Shows a standard field's value the right way for its type. */
export function StandardValue({ field, row }: { field: FieldSpec; row: Row }) {
  const v = row[field.key];
  if (field.type === "owner") return <>{row.owner?.name ?? "—"}</>;
  if (field.type === "account") return row.account ? <Link className="text-indigo-600" href={`/accounts/${row.account.id}`}>{row.account.name}</Link> : <>—</>;
  if (v === null || v === undefined || v === "") return <>—</>;
  switch (field.type) {
    case "currency": return <>{money(v)}</>;
    case "date": return <>{date(v)}</>;
    case "select": return <StatusChip value={String(v)} />;
    case "checkbox": return <>{v ? "Yes" : "No"}</>;
    case "url": return <a className="text-indigo-600" href={String(v).startsWith("http") ? String(v) : `https://${v}`} target="_blank" rel="noreferrer">{String(v)}</a>;
    case "email": return <a className="text-indigo-600" href={`mailto:${v}`}>{String(v)}</a>;
    default: return <>{String(v)}</>;
  }
}

export function CustomValue({ def, row }: { def: FieldDefinition; row: Row }) {
  const v = (row.custom as Record<string, unknown> | null)?.[def.key];
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return <>—</>;
  switch (def.type) {
    case "CURRENCY": return <>{money(v)}</>;
    case "DATE": return <>{date(String(v))}</>;
    case "CHECKBOX": return <>{v ? "Yes" : "No"}</>;
    case "MULTI_SELECT": return <>{(v as string[]).join(", ")}</>;
    case "URL": return <a className="text-indigo-600" href={String(v)} target="_blank" rel="noreferrer">{String(v)}</a>;
    default: return <>{String(v)}</>;
  }
}
