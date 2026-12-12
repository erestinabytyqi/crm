import "server-only";
import type { FieldDefinition, ObjectKey, Report } from "@prisma/client";
import { db } from "./db";
import { date, label, money } from "./format";
import { OBJECTS, type FieldSpec, type ObjectConfig, type Row } from "./objects";
import { listRecords, type ViewFilter } from "./queries";
import type { Access } from "./permissions";

export const REPORT_OBJECTS = Object.values(OBJECTS).map((o) => ({ key: o.key, label: o.label }));
export const configFor = (key: ObjectKey): ObjectConfig | undefined => Object.values(OBJECTS).find((o) => o.key === key);

/** Every field a report on this object can show, filter or group by. */
export async function reportFields(cfg: ObjectConfig) {
  const defs = await db.fieldDefinition.findMany({ where: { object: cfg.key, reportable: true }, orderBy: { position: "asc" } });
  return {
    defs,
    fields: [
      ...cfg.fields.filter((f) => f.type !== "longtext").map((f) => ({ key: f.key, label: f.label })),
      ...defs.map((d) => ({ key: `custom.${d.key}`, label: d.label })),
    ],
  };
}

function text(cfg: ObjectConfig, defs: FieldDefinition[], key: string, row: Row): string {
  if (key.startsWith("custom.")) {
    const def = defs.find((d) => `custom.${d.key}` === key);
    const v = (row.custom as Row | null)?.[key.slice(7)];
    if (v === null || v === undefined || v === "") return "";
    if (def?.type === "CURRENCY") return money(v);
    if (def?.type === "DATE") return date(String(v));
    if (def?.type === "CHECKBOX") return v ? "Yes" : "No";
    return Array.isArray(v) ? v.join(", ") : String(v);
  }
  const f = cfg.fields.find((x) => x.key === key) as FieldSpec | undefined;
  const v = row[key];
  if (f?.type === "account") return row.account?.name ?? "";
  if (f?.type === "owner") return row.owner?.name ?? "";
  if (v === null || v === undefined) return "";
  switch (f?.type) {
    case "select": return v === "PROPOSAL" ? "Proposal sent" : label(String(v));
    case "currency": return money(v);
    case "date": return date(v);
    case "checkbox": return v ? "Yes" : "No";
    default: return String(v);
  }
}

export type ReportResult = {
  columns: { key: string; label: string }[];
  rows: { id: string; cells: string[] }[];
  groups: { label: string; count: number; sum: number }[] | null;
  total: number;
  sum: number | null; // total amount, for opportunities
  truncated: boolean;
};

const LIMIT = 2000;

/** Runs a saved report for this person. Only records they're allowed to reach are counted. */
export async function runReport(access: Access, report: Report): Promise<ReportResult | null> {
  const cfg = configFor(report.object);
  if (!cfg || !access.objects[cfg.key].read) return null;
  const { fields, defs } = await reportFields(cfg);
  const keys = ((report.columns ?? []) as unknown as string[]).filter((k) => fields.some((f) => f.key === k));
  const columns = (keys.length ? keys : cfg.columns.map((c) => c.key).filter((k) => fields.some((f) => f.key === k)).slice(0, 5)).map((k) => ({
    key: k,
    label: fields.find((f) => f.key === k)!.label,
  }));
  const filters = ((report.filters ?? []) as unknown as ViewFilter[]).filter((f) => !f.field.startsWith("custom."));

  const { rows: data, total } = await listRecords(access, cfg, { filters, take: LIMIT });
  const hasAmount = cfg.model === "opportunity";
  const rows = data.map((r) => ({ id: r.id as string, cells: columns.map((c) => text(cfg, defs, c.key, r)) }));

  let groups: ReportResult["groups"] = null;
  if (report.groupBy && fields.some((f) => f.key === report.groupBy)) {
    const map = new Map<string, { count: number; sum: number }>();
    for (const r of data) {
      const g = text(cfg, defs, report.groupBy, r) || "(empty)";
      const cur = map.get(g) ?? { count: 0, sum: 0 };
      cur.count++;
      if (hasAmount) cur.sum += Number(r.amount ?? 0);
      map.set(g, cur);
    }
    groups = [...map.entries()].map(([k, v]) => ({ label: k, ...v })).sort((a, b) => (hasAmount ? b.sum - a.sum : b.count - a.count));
  }
  return {
    columns,
    rows,
    groups,
    total,
    sum: hasAmount ? data.reduce((s, r) => s + Number(r.amount ?? 0), 0) : null,
    truncated: total > LIMIT,
  };
}

/** Reports you can open: your own, plus shared ones. */
export function visibleReportsWhere(access: Access) {
  return { OR: [{ ownerId: access.userId }, { shared: true }] };
}
