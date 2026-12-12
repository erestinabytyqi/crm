"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "./db";
import { can, requireAccess } from "./permissions";
import { cleanRelated, type CatField, type ReportDef, type ReportObject, type ReportResult } from "./report-types";
import { allowedRelated, defOf, reportCatalog, runReportDef, visibleReportsWhere } from "./reports";

export type RState = { error?: string; ok?: boolean };

const OBJECTS = ["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY"] as const;

// ---------- Create ----------

const newSchema = z.object({
  name: z.string().trim().min(1, "Give the report a name").max(100),
  object: z.enum(OBJECTS),
  folder: z.string().trim().max(60).optional(),
  related: z.string().optional(), // JSON
});

export async function createReport(_prev: RState, form: FormData): Promise<RState> {
  const access = await requireAccess();
  const parsed = newSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const object = parsed.data.object as ReportObject;
  if (!can(access, object, "read")) return { error: "You can't see that object." };
  let related: unknown = [];
  try {
    related = JSON.parse(parsed.data.related || "[]");
  } catch {
    /* ignore */
  }
  const report = await db.report.create({
    data: {
      name: parsed.data.name,
      object,
      folder: parsed.data.folder || "My reports",
      related: allowedRelated(access, object, related),
      summary: object === "OPPORTUNITY" ? { field: "amount", fn: "sum" } : {},
      ownerId: access.userId,
    },
  });
  revalidatePath("/reports");
  redirect(`/reports/${report.id}/edit`);
}

/** Copies a report you can see into your own reports (also shared ones you can't edit). */
export async function copyReport(id: string) {
  const access = await requireAccess();
  const r = await db.report.findFirst({ where: { id, ...visibleReportsWhere(access) } });
  if (!r) return;
  const copy = await db.report.create({
    data: {
      name: `${r.name} (copy)`.slice(0, 100),
      object: r.object,
      folder: r.folder,
      related: r.related ?? [],
      columns: r.columns ?? [],
      filters: r.filters ?? [],
      logic: r.logic,
      groupBy: r.groupBy,
      dateBucket: r.dateBucket,
      summary: r.summary ?? {},
      sortBy: r.sortBy,
      sortDir: r.sortDir,
      chart: r.chart,
      shared: false,
      ownerId: access.userId,
    },
  });
  revalidatePath("/reports");
  redirect(`/reports/${copy.id}/edit`);
}

// ---------- Builder ----------

const defSchema = z.object({
  name: z.string().trim().min(1, "Give the report a name").max(100),
  folder: z.string().trim().max(60).default("My reports"),
  object: z.enum(OBJECTS),
  related: z.array(z.object({ rel: z.string(), mode: z.string() })).max(3).default([]),
  columns: z.array(z.string().max(80)).max(30).default([]),
  filters: z
    .array(z.object({ field: z.string().max(80), op: z.string().max(20), value: z.union([z.string().max(200), z.array(z.string().max(200)).max(50)]).optional() }))
    .max(20)
    .default([]),
  logic: z.enum(["all", "any"]).default("all"),
  groupBy: z.string().max(80).nullable().default(null),
  dateBucket: z.enum(["day", "week", "month", "quarter", "year"]).nullable().default(null),
  summary: z.object({ field: z.string().max(80).optional(), fn: z.enum(["sum", "avg", "min", "max"]).optional() }).default({}),
  sortBy: z.string().max(80).nullable().default(null),
  sortDir: z.enum(["asc", "desc"]).default("asc"),
  chart: z.enum(["bar", "pie", "line", "table"]).default("bar"),
  shared: z.boolean().default(false),
});

function parseDef(input: unknown): ReportDef | null {
  const p = defSchema.safeParse(input);
  if (!p.success) return null;
  const d = p.data;
  return { ...d, object: d.object as ReportObject, related: cleanRelated(d.object as ReportObject, d.related) } as ReportDef;
}

/** Fields for the builder after the report type changes. */
export async function catalogFor(object: ReportObject, related: unknown): Promise<CatField[]> {
  const access = await requireAccess();
  if (!(OBJECTS as readonly string[]).includes(object) || !can(access, object, "read")) return [];
  return reportCatalog(object, allowedRelated(access, object, related));
}

/** Live preview in the builder: first 50 rows. */
export async function previewReport(input: unknown): Promise<{ error?: string; result?: ReportResult }> {
  const access = await requireAccess();
  const def = parseDef(input);
  if (!def) return { error: "Something in the report isn't valid." };
  const result = await runReportDef(access, def, { previewRows: 50 });
  return result ? { result: JSON.parse(JSON.stringify(result)) } : { error: "You don't have access to this object." };
}

export async function saveReportDef(id: string, input: unknown): Promise<RState> {
  const access = await requireAccess();
  const report = await db.report.findUnique({ where: { id } });
  if (!report || report.ownerId !== access.userId) return { error: "Only the report's owner can change it. Use “Save a copy” instead." };
  const def = parseDef(input);
  if (!def) return { error: "Something in the report isn't valid." };
  if (!can(access, def.object, "read")) return { error: "You can't see that object." };
  await db.report.update({
    where: { id },
    data: {
      name: def.name,
      folder: def.folder || "My reports",
      object: def.object,
      related: allowedRelated(access, def.object, def.related),
      columns: def.columns,
      filters: def.filters,
      logic: def.logic,
      groupBy: def.groupBy,
      dateBucket: def.dateBucket,
      summary: def.summary,
      sortBy: def.sortBy,
      sortDir: def.sortDir,
      chart: def.chart,
      shared: def.shared,
    },
  });
  revalidatePath(`/reports/${id}`);
  revalidatePath("/reports");
  return { ok: true };
}

/** Quick sort from the report page: click a column header. */
export async function sortReport(id: string, sortBy: string) {
  const access = await requireAccess();
  const report = await db.report.findUnique({ where: { id } });
  if (!report || report.ownerId !== access.userId) return;
  const def = defOf(report);
  const dir = def.sortBy === sortBy && def.sortDir === "asc" ? "desc" : "asc";
  await db.report.update({ where: { id }, data: { sortBy, sortDir: dir } });
  revalidatePath(`/reports/${id}`);
}

// ---------- Delete ----------

export async function deleteReport(id: string) {
  const access = await requireAccess();
  await db.report.deleteMany({ where: { id, ownerId: access.userId } });
  revalidatePath("/reports");
  redirect("/reports");
}

/** Bulk delete from the reports list: only your own reports. */
export async function deleteReports(ids: string[]): Promise<{ error?: string; count?: number }> {
  const access = await requireAccess();
  const { count } = await db.report.deleteMany({ where: { id: { in: ids.slice(0, 1000) }, ownerId: access.userId } });
  revalidatePath("/reports");
  return count ? { count } : { error: "You can only delete reports you created." };
}
