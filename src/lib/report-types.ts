/**
 * Report definitions shared by the server engine and the builder in the browser.
 * A report = one main object + related objects you pick (like Salesforce report types).
 */

export type ReportObject = "LEAD" | "ACCOUNT" | "CONTACT" | "OPPORTUNITY";
export type RelKey = "account" | "contacts" | "opportunities" | "activities";
/** "with" = only rows that have one; "optional" = with or without */
export type RelMode = "with" | "optional";
export type Related = { rel: RelKey; mode: RelMode };

export const OBJECT_LABEL: Record<ReportObject, string> = { LEAD: "Leads", ACCOUNT: "Accounts", CONTACT: "Contacts", OPPORTUNITY: "Opportunities" };

export type RelationSpec = { rel: RelKey; label: string; object: ReportObject | "ACTIVITY"; kind: "parent" | "child"; hint: string };

/** What can be added to each main object. A report can have the parent (Account) plus one child list. */
export const RELATIONS: Record<ReportObject, RelationSpec[]> = {
  LEAD: [{ rel: "activities", label: "Activities", object: "ACTIVITY", kind: "child", hint: "One row per logged email, call, meeting or note" }],
  ACCOUNT: [
    { rel: "contacts", label: "Contacts", object: "CONTACT", kind: "child", hint: "One row per contact at the account" },
    { rel: "opportunities", label: "Opportunities", object: "OPPORTUNITY", kind: "child", hint: "One row per opportunity of the account" },
    { rel: "activities", label: "Activities", object: "ACTIVITY", kind: "child", hint: "One row per activity on the account" },
  ],
  CONTACT: [
    { rel: "account", label: "Account", object: "ACCOUNT", kind: "parent", hint: "Adds the contact's account fields" },
    { rel: "opportunities", label: "Opportunities", object: "OPPORTUNITY", kind: "child", hint: "One row per opportunity the contact is part of" },
    { rel: "activities", label: "Activities", object: "ACTIVITY", kind: "child", hint: "One row per activity with the contact" },
  ],
  OPPORTUNITY: [
    { rel: "account", label: "Account", object: "ACCOUNT", kind: "parent", hint: "Adds the opportunity's account fields" },
    { rel: "contacts", label: "Contacts", object: "CONTACT", kind: "child", hint: "One row per contact role on the opportunity" },
    { rel: "activities", label: "Activities", object: "ACTIVITY", kind: "child", hint: "One row per activity on the opportunity" },
  ],
};

/** Keeps at most the parent and one child, in a valid shape. */
export function cleanRelated(object: ReportObject, related: unknown): Related[] {
  const allowed = RELATIONS[object] ?? [];
  const list = Array.isArray(related) ? (related as Related[]) : [];
  const out: Related[] = [];
  let child = false;
  for (const r of list) {
    const spec = allowed.find((a) => a.rel === r?.rel);
    if (!spec || out.some((o) => o.rel === spec.rel)) continue;
    if (spec.kind === "child") {
      if (child) continue;
      child = true;
    }
    out.push({ rel: spec.rel, mode: r.mode === "with" ? "with" : "optional" });
  }
  return out;
}

export function reportTypeName(object: ReportObject, related: Related[]): string {
  if (!related.length) return OBJECT_LABEL[object];
  const parts = related.map((r) => {
    const spec = RELATIONS[object].find((s) => s.rel === r.rel);
    return `${r.mode === "with" ? "with" : "with or without"} ${spec?.label ?? r.rel}`;
  });
  return `${OBJECT_LABEL[object]} ${parts.join(" and ")}`;
}

// ---------- Fields ----------

export type FType = "text" | "number" | "currency" | "date" | "select" | "checkbox" | "user";
export type CatField = { key: string; label: string; group: string; type: FType; options?: { value: string; label: string }[] };

// ---------- Filters ----------

export type Filter = { field: string; op: string; value?: string | string[] };

export const OPS: Record<FType, { op: string; label: string; needs: "none" | "one" | "many" | "date" }[]> = {
  text: [
    { op: "contains", label: "contains", needs: "one" },
    { op: "equals", label: "is", needs: "one" },
    { op: "not", label: "is not", needs: "one" },
    { op: "notContains", label: "does not contain", needs: "one" },
    { op: "starts", label: "starts with", needs: "one" },
    { op: "empty", label: "is empty", needs: "none" },
    { op: "notEmpty", label: "is not empty", needs: "none" },
  ],
  number: [
    { op: "eq", label: "=", needs: "one" },
    { op: "ne", label: "≠", needs: "one" },
    { op: "gt", label: ">", needs: "one" },
    { op: "gte", label: "≥", needs: "one" },
    { op: "lt", label: "<", needs: "one" },
    { op: "lte", label: "≤", needs: "one" },
    { op: "empty", label: "is empty", needs: "none" },
    { op: "notEmpty", label: "is not empty", needs: "none" },
  ],
  currency: [],
  date: [
    { op: "range", label: "is in", needs: "date" },
    { op: "on", label: "is on", needs: "one" },
    { op: "before", label: "is before", needs: "one" },
    { op: "after", label: "is after", needs: "one" },
    { op: "empty", label: "is empty", needs: "none" },
    { op: "notEmpty", label: "is not empty", needs: "none" },
  ],
  select: [
    { op: "in", label: "is any of", needs: "many" },
    { op: "notIn", label: "is none of", needs: "many" },
    { op: "empty", label: "is empty", needs: "none" },
    { op: "notEmpty", label: "is not empty", needs: "none" },
  ],
  user: [
    { op: "in", label: "is any of", needs: "many" },
    { op: "notIn", label: "is none of", needs: "many" },
    { op: "empty", label: "is empty", needs: "none" },
  ],
  checkbox: [
    { op: "isTrue", label: "is checked", needs: "none" },
    { op: "isFalse", label: "is not checked", needs: "none" },
  ],
};
OPS.currency = OPS.number;

export const RELATIVE_DATES: { value: string; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "thisWeek", label: "This week" },
  { value: "lastWeek", label: "Last week" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "nextMonth", label: "Next month" },
  { value: "thisQuarter", label: "This quarter" },
  { value: "lastQuarter", label: "Last quarter" },
  { value: "thisYear", label: "This year" },
  { value: "lastYear", label: "Last year" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "last90", label: "Last 90 days" },
  { value: "next7", label: "Next 7 days" },
  { value: "next30", label: "Next 30 days" },
  { value: "next90", label: "Next 90 days" },
];

export const ME = "__me__";

// ---------- The whole definition ----------

export type Summary = { field?: string; fn?: "sum" | "avg" | "min" | "max" };
export type ChartKind = "bar" | "pie" | "line" | "table";
export type DateBucket = "day" | "week" | "month" | "quarter" | "year";

export type ReportDef = {
  name: string;
  folder: string;
  object: ReportObject;
  related: Related[];
  columns: string[];
  filters: Filter[];
  logic: "all" | "any";
  groupBy: string | null;
  dateBucket: DateBucket | null;
  summary: Summary;
  sortBy: string | null;
  sortDir: "asc" | "desc";
  chart: ChartKind;
  shared: boolean;
};

export type ReportResult = {
  columns: { key: string; label: string; type: FType }[];
  rows: { id: string; href: string; cells: string[] }[];
  groups: { label: string; count: number; value: number | null }[] | null;
  total: number;
  /** Summary over all rows, e.g. total amount */
  value: number | null;
  valueLabel: string | null;
  valueType: FType | null;
  truncated: boolean;
};
