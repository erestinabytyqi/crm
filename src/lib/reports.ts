import "server-only";
import type { FieldDefinition, ObjectKey, Report } from "@prisma/client";
import { db } from "./db";
import { date, fullName, label, money } from "./format";
import { OBJECTS, SLUG_BY_KEY, type ObjectConfig, type Row } from "./objects";
import { can, ownerFilter, type Access } from "./permissions";
import {
  cleanRelated,
  ME,
  OBJECT_LABEL,
  OPS,
  RELATIONS,
  type CatField,
  type ChartKind,
  type DateBucket,
  type Filter,
  type FType,
  type Related,
  type RelKey,
  type ReportDef,
  type ReportObject,
  type ReportResult,
} from "./report-types";

export const REPORT_OBJECTS = (Object.keys(OBJECT_LABEL) as ReportObject[]).map((key) => ({ key, label: OBJECT_LABEL[key] }));
export const configFor = (key: ObjectKey): ObjectConfig | undefined => Object.values(OBJECTS).find((o) => o.key === key);

// ---------- Field catalog ----------

const SELECT = (values: string[]) => values.map((v) => ({ value: v, label: v === "PROPOSAL" ? "Proposal sent" : label(v) }));

/** Built-in fields that aren't on the edit form but are useful in reports. */
const EXTRA: Record<ReportObject | "ACTIVITY", { key: string; label: string; type: FType; options?: string[] }[]> = {
  LEAD: [{ key: "convertedAt", label: "Converted on", type: "date" }],
  ACCOUNT: [],
  CONTACT: [
    { key: "emailStatus", label: "Email status", type: "select", options: ["VALID", "BOUNCED"] },
    { key: "bouncedAt", label: "Bounced on", type: "date" },
    { key: "lastContactedAt", label: "Last contacted", type: "date" },
    { key: "lastRepliedAt", label: "Last reply", type: "date" },
  ],
  OPPORTUNITY: [],
  ACTIVITY: [
    { key: "subject", label: "Subject", type: "text" },
    { key: "type", label: "Type", type: "select", options: ["EMAIL", "CALL", "MEETING", "NOTE"] },
    { key: "direction", label: "Direction", type: "select", options: ["SENT", "RECEIVED"] },
    { key: "status", label: "Email status", type: "select", options: ["SENT", "OPENED", "REPLIED", "BOUNCED"] },
    { key: "occurredAt", label: "Date", type: "date" },
    { key: "fromAddress", label: "From", type: "text" },
    { key: "toAddress", label: "To", type: "text" },
  ],
};

function customType(d: FieldDefinition): FType | null {
  switch (d.type) {
    case "LONG_TEXT": return null;
    case "NUMBER": return "number";
    case "CURRENCY": return "currency";
    case "DATE": return "date";
    case "PICKLIST":
    case "MULTI_SELECT": return "select";
    case "CHECKBOX": return "checkbox";
    default: return "text";
  }
}

type Users = { id: string; name: string }[];

function objectFields(obj: ReportObject | "ACTIVITY", defs: FieldDefinition[], users: Users): Omit<CatField, "group">[] {
  if (obj === "ACTIVITY") return EXTRA.ACTIVITY.map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options && SELECT(f.options) }));
  const userOptions = [{ value: ME, label: "Me (whoever runs the report)" }, ...users.map((u) => ({ value: u.id, label: u.name }))];
  const cfg = configFor(obj)!;
  const out: Omit<CatField, "group">[] = [];
  for (const f of cfg.fields) {
    if (f.type === "longtext") continue;
    if (f.type === "owner") out.push({ key: f.key, label: f.label, type: "user", options: userOptions });
    else if (f.type === "account") out.push({ key: f.key, label: "Account name", type: "text" });
    else if (f.type === "select") out.push({ key: f.key, label: f.label, type: "select", options: SELECT(f.options ?? []) });
    else if (f.type === "number" || f.type === "currency" || f.type === "date" || f.type === "checkbox") out.push({ key: f.key, label: f.label, type: f.type });
    else out.push({ key: f.key, label: f.label, type: "text" });
  }
  if (obj === "LEAD" || obj === "CONTACT") out.unshift({ key: "fullName", label: "Full name", type: "text" });
  for (const x of EXTRA[obj]) out.push({ key: x.key, label: x.label, type: x.type, options: x.options && SELECT(x.options) });
  for (const d of defs.filter((d) => d.object === obj && d.reportable)) {
    const t = customType(d);
    if (!t) continue;
    const opts = Array.isArray(d.options) ? (d.options as unknown[]).map((o) => ({ value: String(o), label: String(o) })) : [];
    out.push({ key: `custom.${d.key}`, label: d.label, type: t, ...(t === "select" ? { options: opts } : {}) });
  }
  out.push({ key: "createdAt", label: "Created", type: "date" }, { key: "updatedAt", label: "Last modified", type: "date" });
  return out;
}

/** Relations this person may use: they need read access to the related object. */
export function allowedRelated(access: Access, object: ReportObject, related: unknown): Related[] {
  return cleanRelated(object, related).filter((r) => {
    const spec = RELATIONS[object].find((s) => s.rel === r.rel)!;
    return spec.object === "ACTIVITY" || can(access, spec.object, "read");
  });
}

const singular = (s: string) => (s === "Opportunities" ? "Opportunity" : s === "Activities" ? "Activity" : s.replace(/s$/, ""));

/** Every field the report can show, filter, group or sum, grouped by object. */
export async function reportCatalog(object: ReportObject, related: Related[]): Promise<CatField[]> {
  const [defs, users] = await Promise.all([
    db.fieldDefinition.findMany({ orderBy: { position: "asc" } }),
    db.user.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const out: CatField[] = objectFields(object, defs, users).map((f) => ({ ...f, group: OBJECT_LABEL[object] }));
  for (const r of related) {
    const spec = RELATIONS[object].find((s) => s.rel === r.rel);
    if (!spec) continue;
    const prefix = spec.kind === "parent" ? spec.label : singular(spec.label);
    for (const f of objectFields(spec.object, defs, users)) {
      if (f.key === "accountId") continue; // the main object already shows the account
      out.push({ ...f, key: `${r.rel}.${f.key}`, label: `${prefix}: ${f.label}`, group: spec.label });
    }
    if ((object === "OPPORTUNITY" && r.rel === "contacts") || (object === "CONTACT" && r.rel === "opportunities")) {
      out.push({ key: `${r.rel}.role`, label: "Contact role", type: "text", group: spec.label });
    }
  }
  return out;
}

// ---------- Saved report → definition ----------

/** Turns a saved report (old ones too) into a clean definition. */
export function defOf(report: Report): ReportDef {
  const object = (["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY"].includes(report.object) ? report.object : "LEAD") as ReportObject;
  const summary = (report.summary ?? {}) as unknown as ReportDef["summary"];
  return {
    name: report.name,
    folder: report.folder,
    object,
    related: cleanRelated(object, report.related),
    columns: Array.isArray(report.columns) ? (report.columns as unknown[]).map(String) : [],
    filters: Array.isArray(report.filters) ? (report.filters as unknown as Filter[]) : [],
    logic: report.logic === "any" ? "any" : "all",
    groupBy: report.groupBy || null,
    dateBucket: (report.dateBucket as DateBucket | null) || null,
    summary: summary?.field ? summary : object === "OPPORTUNITY" ? { field: "amount", fn: "sum" } : {},
    sortBy: report.sortBy || null,
    sortDir: report.sortDir === "desc" ? "desc" : "asc",
    chart: (["bar", "pie", "line", "table"].includes(report.chart) ? report.chart : "bar") as ChartKind,
    shared: report.shared,
  };
}

// ---------- Running ----------

type Flat = { main: Row; parent: Row | null; child: Row | null };

const LIMIT = 5000;
const ROW_LIMIT = 20000;

function childInclude(access: Access, object: ReportObject, rel: RelKey): Row {
  const owner = { select: { id: true, name: true } };
  if (rel === "activities") return { activities: { orderBy: { occurredAt: "desc" }, take: 500 } };
  if (object === "ACCOUNT" && rel === "contacts") return { contacts: { where: ownerFilter(access), include: { owner } } };
  if (object === "ACCOUNT" && rel === "opportunities") return { opportunities: { where: ownerFilter(access), include: { owner } } };
  if (object === "CONTACT" && rel === "opportunities") return { opportunityRoles: { where: { opportunity: ownerFilter(access) }, include: { opportunity: { include: { owner } } } } };
  if (object === "OPPORTUNITY" && rel === "contacts") return { contacts: { where: { contact: ownerFilter(access) }, include: { contact: { include: { owner } } } } };
  return {};
}

function childrenOf(object: ReportObject, rel: RelKey, rec: Row): Row[] {
  if (rel === "activities") return rec.activities ?? [];
  if (object === "CONTACT" && rel === "opportunities") return (rec.opportunityRoles ?? []).map((r: Row) => ({ ...r.opportunity, role: r.role }));
  if (object === "OPPORTUNITY" && rel === "contacts") return (rec.contacts ?? []).map((r: Row) => ({ ...r.contact, role: r.role }));
  return rec[rel] ?? [];
}

const REL_PREFIXES = new Set(["account", "contacts", "opportunities", "activities"]);

/** The raw value behind a field key on one flattened row. */
function rawValue(flat: Flat, key: string): unknown {
  const dot = key.indexOf(".");
  const prefix = dot > 0 ? key.slice(0, dot) : "";
  let rec: Row | null = flat.main;
  let field = key;
  if (REL_PREFIXES.has(prefix)) {
    rec = prefix === "account" ? flat.parent : flat.child;
    field = key.slice(dot + 1);
  }
  if (!rec) return null;
  if (field.startsWith("custom.")) {
    const v = (rec.custom as Row | null)?.[field.slice(7)];
    return v === "" || v === undefined ? null : v;
  }
  if (field === "fullName") return rec.firstName !== undefined ? fullName(rec as { firstName: string; lastName: string }) : null;
  if (field === "accountId") return rec.account?.name ?? null;
  const v = rec[field];
  if (v === undefined || v === null) return null;
  if (typeof v === "object" && !(v instanceof Date) && typeof (v as { toNumber?: unknown }).toNumber === "function") return Number(v); // Prisma Decimal
  return v;
}

function asDate(v: unknown): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** [from, to) for a relative date like "thisMonth". Weeks start on Monday. */
export function relativeRange(name: string, now = new Date()): [Date, Date] | null {
  const today = dayStart(now);
  const monday = addDays(today, -((today.getDay() + 6) % 7));
  const y = today.getFullYear();
  const m = today.getMonth();
  const q = Math.floor(m / 3) * 3;
  switch (name) {
    case "today": return [today, addDays(today, 1)];
    case "yesterday": return [addDays(today, -1), today];
    case "thisWeek": return [monday, addDays(monday, 7)];
    case "lastWeek": return [addDays(monday, -7), monday];
    case "thisMonth": return [new Date(y, m, 1), new Date(y, m + 1, 1)];
    case "lastMonth": return [new Date(y, m - 1, 1), new Date(y, m, 1)];
    case "nextMonth": return [new Date(y, m + 1, 1), new Date(y, m + 2, 1)];
    case "thisQuarter": return [new Date(y, q, 1), new Date(y, q + 3, 1)];
    case "lastQuarter": return [new Date(y, q - 3, 1), new Date(y, q, 1)];
    case "thisYear": return [new Date(y, 0, 1), new Date(y + 1, 0, 1)];
    case "lastYear": return [new Date(y - 1, 0, 1), new Date(y, 0, 1)];
    case "last7": return [addDays(today, -6), addDays(today, 1)];
    case "last30": return [addDays(today, -29), addDays(today, 1)];
    case "last90": return [addDays(today, -89), addDays(today, 1)];
    case "next7": return [today, addDays(today, 7)];
    case "next30": return [today, addDays(today, 30)];
    case "next90": return [today, addDays(today, 90)];
    default: return null;
  }
}

/** Old reports stored simple ops (equals / not / contains / gt / lt); map them to the new set. */
function normalizeFilter(f: Filter, type: FType): Filter {
  const v = Array.isArray(f.value) ? f.value.map(String) : f.value === undefined || f.value === null ? "" : String(f.value);
  if (OPS[type].some((o) => o.op === f.op)) return { field: f.field, op: f.op, value: v };
  const one = Array.isArray(v) ? v[0] ?? "" : v;
  if (type === "select" || type === "user") return { field: f.field, op: f.op === "not" ? "notIn" : "in", value: [one] };
  if (type === "number" || type === "currency") return { field: f.field, op: ({ equals: "eq", not: "ne", gt: "gt", lt: "lt" } as Record<string, string>)[f.op] ?? "eq", value: one };
  if (type === "date") return { field: f.field, op: ({ gt: "after", lt: "before" } as Record<string, string>)[f.op] ?? "on", value: one };
  if (type === "checkbox") return { field: f.field, op: /^(true|yes|1)$/i.test(one) ? "isTrue" : "isFalse" };
  return { field: f.field, op: f.op === "not" ? "not" : f.op === "equals" ? "equals" : "contains", value: one };
}

function matches(raw: unknown, f: Filter, type: FType, access: Access): boolean {
  const empty = raw === null || raw === undefined || raw === "" || (Array.isArray(raw) && raw.length === 0);
  if (f.op === "empty") return empty;
  if (f.op === "notEmpty") return !empty;
  const one = Array.isArray(f.value) ? f.value[0] ?? "" : f.value ?? "";
  const many = (Array.isArray(f.value) ? f.value : f.value ? [f.value] : []).map((x) => (x === ME ? access.userId : x));
  switch (type) {
    case "checkbox":
      return f.op === "isTrue" ? raw === true : raw !== true;
    case "select":
    case "user": {
      const vals = Array.isArray(raw) ? raw.map(String) : empty ? [] : [String(raw)];
      const hit = vals.some((x) => many.includes(x));
      return f.op === "notIn" ? !hit : hit;
    }
    case "number":
    case "currency": {
      if (empty) return f.op === "ne";
      const a = Number(raw);
      const b = Number(String(one).replace(",", "."));
      if (Number.isNaN(b)) return true;
      return ({ eq: a === b, ne: a !== b, gt: a > b, gte: a >= b, lt: a < b, lte: a <= b } as Record<string, boolean>)[f.op] ?? true;
    }
    case "date": {
      const d = asDate(raw);
      if (!d) return false;
      if (f.op === "range") {
        const r = relativeRange(one);
        return r ? d >= r[0] && d < r[1] : true;
      }
      const ref = asDate(one);
      if (!ref) return true;
      const s = dayStart(ref);
      if (f.op === "on") return d >= s && d < addDays(s, 1);
      if (f.op === "before") return d < s;
      if (f.op === "after") return d >= addDays(s, 1);
      return true;
    }
    default: {
      const a = (Array.isArray(raw) ? raw.join(", ") : String(raw ?? "")).toLowerCase();
      const b = String(one).toLowerCase();
      if (f.op === "equals") return a === b;
      if (f.op === "not") return a !== b;
      if (f.op === "notContains") return !a.includes(b);
      if (f.op === "starts") return a.startsWith(b);
      return a.includes(b);
    }
  }
}

function display(raw: unknown, type: FType, users: Map<string, string>): string {
  if (raw === null || raw === undefined || raw === "") return "";
  switch (type) {
    case "currency": return money(raw);
    case "number": return Number(raw).toLocaleString("en-GB");
    case "date": { const d = asDate(raw); return d ? date(d) : ""; }
    case "checkbox": return raw === true ? "Yes" : "No";
    case "user": return users.get(String(raw)) ?? "";
    case "select": {
      const one = (x: unknown) => (x === "PROPOSAL" ? "Proposal sent" : /^[A-Z_]+$/.test(String(x)) ? label(String(x)) : String(x));
      return Array.isArray(raw) ? raw.map(one).join(", ") : one(raw);
    }
    default: return Array.isArray(raw) ? raw.join(", ") : String(raw);
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Group key + label for a date; the key sorts in time order. */
function bucket(d: Date, b: DateBucket): [string, string] {
  const y = d.getFullYear();
  const m = d.getMonth();
  const pad = (n: number) => String(n).padStart(2, "0");
  switch (b) {
    case "day": return [`${y}-${pad(m + 1)}-${pad(d.getDate())}`, date(d)];
    case "week": {
      const mo = addDays(dayStart(d), -((d.getDay() + 6) % 7));
      return [`${mo.getFullYear()}-${pad(mo.getMonth() + 1)}-${pad(mo.getDate())}`, `Week of ${mo.getDate()} ${MONTHS[mo.getMonth()]}`];
    }
    case "quarter": return [`${y}-Q${Math.floor(m / 3) + 1}`, `Q${Math.floor(m / 3) + 1} ${y}`];
    case "year": return [`${y}`, `${y}`];
    default: return [`${y}-${pad(m + 1)}`, `${MONTHS[m]} ${y}`];
  }
}

function aggregate(values: number[], fn: string): number | null {
  if (!values.length) return null;
  if (fn === "avg") return values.reduce((a, b) => a + b, 0) / values.length;
  if (fn === "min") return Math.min(...values);
  if (fn === "max") return Math.max(...values);
  return values.reduce((a, b) => a + b, 0);
}

const FN_LABEL: Record<string, string> = { sum: "Total", avg: "Average", min: "Lowest", max: "Highest" };

type Delegate = { findMany: (a: unknown) => Promise<Row[]>; count: (a: unknown) => Promise<number> };

/** Runs a report definition for this person. Only records they may reach are included. */
export async function runReportDef(access: Access, def: ReportDef, opts: { previewRows?: number } = {}): Promise<ReportResult | null> {
  const object = def.object;
  const cfg = configFor(object);
  if (!cfg || !can(access, cfg.key, "read")) return null;
  const related = allowedRelated(access, object, def.related);
  const catalog = await reportCatalog(object, related);
  const byKey = new Map(catalog.map((f) => [f.key, f]));
  const users = new Map((catalog.find((f) => f.type === "user")?.options ?? []).map((o) => [o.value, o.label]));

  // Load the main records (only those this person can reach) with their related records
  const parentRel = related.find((r) => r.rel === "account");
  const childRel = related.find((r) => r.rel !== "account");
  const include: Row = { owner: { select: { id: true, name: true } } };
  if (object === "CONTACT" || object === "OPPORTUNITY") include.account = { include: { owner: { select: { id: true, name: true } } } };
  if (childRel) Object.assign(include, childInclude(access, object, childRel.rel));
  const delegate = (db as unknown as Record<string, Delegate>)[cfg.model];
  const where = ownerFilter(access);
  const [records, total] = await Promise.all([delegate.findMany({ where, include, orderBy: { createdAt: "desc" }, take: LIMIT }), delegate.count({ where })]);

  // One row per related child record when a child list is part of the report
  let flat: Flat[] = [];
  for (const main of records) {
    const parent = (main.account as Row | null) ?? null;
    if (parentRel?.mode === "with" && !parent) continue;
    if (!childRel) {
      flat.push({ main, parent, child: null });
      continue;
    }
    const kids = childrenOf(object, childRel.rel, main);
    if (!kids.length) {
      if (childRel.mode === "optional") flat.push({ main, parent, child: null });
      continue;
    }
    for (const child of kids) flat.push({ main, parent, child });
    if (flat.length > ROW_LIMIT) break;
  }

  // Filters
  const filters = def.filters
    .filter((f) => f && byKey.has(f.field))
    .map((f) => normalizeFilter(f, byKey.get(f.field)!.type))
    .filter((f) => {
      const need = OPS[byKey.get(f.field)!.type].find((o) => o.op === f.op)?.needs;
      if (!need) return false;
      if (need === "none") return true;
      return Array.isArray(f.value) ? f.value.length > 0 : f.value !== undefined && f.value !== "";
    });
  if (filters.length) {
    flat = flat.filter((r) => {
      const results = filters.map((f) => matches(rawValue(r, f.field), f, byKey.get(f.field)!.type, access));
      return def.logic === "any" ? results.some(Boolean) : results.every(Boolean);
    });
  }

  // Sorting
  const sortField = def.sortBy ? byKey.get(def.sortBy) : undefined;
  if (sortField) {
    const dir = def.sortDir === "desc" ? -1 : 1;
    const key = (r: Flat): string | number | null => {
      const v = rawValue(r, sortField.key);
      if (v === null || v === undefined || v === "") return null;
      if (sortField.type === "date") return asDate(v)?.getTime() ?? null;
      if (sortField.type === "number" || sortField.type === "currency") return Number(v);
      if (sortField.type === "user") return (users.get(String(v)) ?? "").toLowerCase();
      return String(v).toLowerCase();
    };
    flat.sort((a, b) => {
      const x = key(a);
      const y = key(b);
      if (x === null) return y === null ? 0 : 1; // empty values last
      if (y === null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }

  // Columns (none picked = the list's usual columns)
  const defaults = cfg.columns
    .map((c) => (c.key === "name" && (object === "LEAD" || object === "CONTACT") ? "fullName" : c.key === "account" ? "accountId" : c.key))
    .filter((k) => byKey.has(k));
  // With a related list, show its key fields too, so each row says what it is about
  const CHILD_DEFAULTS: Record<string, string[]> = {
    activities: ["activities.occurredAt", "activities.type", "activities.subject", "activities.direction"],
    contacts: ["contacts.fullName", "contacts.email", "contacts.title"],
    opportunities: ["opportunities.name", "opportunities.stage", "opportunities.amount"],
  };
  if (childRel) defaults.splice(Math.min(defaults.length, 2), 0, ...(CHILD_DEFAULTS[childRel.rel] ?? []).filter((k) => byKey.has(k)));
  const picked = def.columns.filter((k) => byKey.has(k));
  const keys = (picked.length ? picked : defaults).slice(0, 30);
  const columns = keys.map((k) => ({ key: k, label: byKey.get(k)!.label, type: byKey.get(k)!.type }));

  // Summary (sum / average / lowest / highest of a number field)
  const sumField = def.summary.field ? byKey.get(def.summary.field) : undefined;
  const numeric = sumField && (sumField.type === "number" || sumField.type === "currency") ? sumField : null;
  const fn = def.summary.fn ?? "sum";
  const nums = (rows: Flat[]) =>
    numeric ? rows.map((r) => rawValue(r, numeric.key)).filter((v) => v !== null && v !== "" && !Number.isNaN(Number(v))).map(Number) : [];

  // Grouping
  let groups: ReportResult["groups"] = null;
  const groupField = def.groupBy ? byKey.get(def.groupBy) : undefined;
  if (groupField) {
    const map = new Map<string, { label: string; rows: Flat[] }>();
    const add = (k: string, l: string, r: Flat) => {
      const g = map.get(k) ?? { label: l, rows: [] };
      g.rows.push(r);
      map.set(k, g);
    };
    for (const r of flat) {
      const raw = rawValue(r, groupField.key);
      if (groupField.type === "date") {
        const d = asDate(raw);
        const [k, l] = d ? bucket(d, def.dateBucket ?? "month") : ["~", "(no date)"];
        add(k, l, r);
      } else if (Array.isArray(raw) && raw.length) {
        for (const v of raw) add(String(v), display(v, groupField.type, users) || "(empty)", r); // multi-select: counted in each value
      } else {
        const empty = raw === null || raw === undefined || raw === "" || Array.isArray(raw);
        add(empty ? "~" : String(raw), empty ? "(empty)" : display(raw, groupField.type, users) || "(empty)", r);
      }
    }
    const list = [...map.entries()].map(([k, g]) => ({ k, label: g.label, count: g.rows.length, value: numeric ? aggregate(nums(g.rows), fn) : null }));
    if (groupField.type === "date") list.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
    else list.sort((a, b) => (numeric ? (b.value ?? 0) - (a.value ?? 0) : b.count - a.count));
    groups = list.map(({ label: l, count, value }) => ({ label: l, count, value }));
  }

  const slug = SLUG_BY_KEY[cfg.key];
  const shown = opts.previewRows ? flat.slice(0, opts.previewRows) : flat;
  return {
    columns,
    rows: shown.map((r, i) => ({
      id: `${r.main.id}:${r.child?.id ?? ""}:${i}`,
      href: `/${slug}/${r.main.id}`,
      cells: keys.map((k) => display(rawValue(r, k), byKey.get(k)!.type, users)),
    })),
    groups,
    total: flat.length,
    value: numeric ? aggregate(nums(flat), fn) : null,
    valueLabel: numeric ? `${FN_LABEL[fn] ?? "Total"} ${numeric.label.toLowerCase()}` : null,
    valueType: numeric ? numeric.type : null,
    truncated: total > LIMIT || flat.length > ROW_LIMIT,
  };
}

/** Runs a saved report. */
export function runReport(access: Access, report: Report) {
  return runReportDef(access, defOf(report));
}

/** Reports you can open: your own, plus shared ones. */
export function visibleReportsWhere(access: Access) {
  return { OR: [{ ownerId: access.userId }, { shared: true }] };
}
