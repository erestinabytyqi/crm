"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "./db";
import { cleanWidgets, type Widget, type WidgetData } from "./dashboard-types";
import { visibleDashboardsWhere, widgetData } from "./dashboards";
import { requireAccess } from "./permissions";

export type DState = { error?: string; ok?: boolean };

export async function createDashboard(_prev: DState, form: FormData): Promise<DState> {
  const access = await requireAccess();
  const name = String(form.get("name") ?? "").trim().slice(0, 100);
  if (!name) return { error: "Give the dashboard a name" };
  const description = String(form.get("description") ?? "").trim().slice(0, 300) || null;
  // Start with the reports picked in the form, two per row
  const reportIds = form.getAll("reports").map(String).slice(0, 12);
  const widgets: Widget[] = reportIds.map((reportId, i) => ({ id: `w${i}${Date.now().toString(36)}`, reportId, display: "chart", size: "m" }));
  const d = await db.dashboard.create({ data: { name, description, widgets, ownerId: access.userId } });
  revalidatePath("/dashboards");
  redirect(`/dashboards/${d.id}${widgets.length ? "" : "?edit=1"}`);
}

const saveSchema = z.object({
  name: z.string().trim().min(1, "Give the dashboard a name").max(100),
  description: z.string().trim().max(300).nullable().optional(),
  shared: z.boolean(),
  widgets: z.array(z.unknown()).max(30),
});

export async function saveDashboard(id: string, input: unknown): Promise<DState> {
  const access = await requireAccess();
  const d = await db.dashboard.findUnique({ where: { id } });
  if (!d || d.ownerId !== access.userId) return { error: "Only the dashboard's owner can change it. Use “Save a copy”." };
  const p = saveSchema.safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the dashboard" };
  await db.dashboard.update({
    where: { id },
    data: { name: p.data.name, description: p.data.description || null, shared: p.data.shared, widgets: cleanWidgets(p.data.widgets) },
  });
  revalidatePath(`/dashboards/${id}`);
  revalidatePath("/dashboards");
  return { ok: true };
}

/** Data for a tile that was just added in edit mode. */
export async function loadWidget(input: unknown): Promise<WidgetData | null> {
  const access = await requireAccess();
  const [w] = cleanWidgets([input]);
  if (!w) return null;
  const [data] = await widgetData(access, [w], false);
  return data ?? null;
}

export async function copyDashboard(id: string) {
  const access = await requireAccess();
  const d = await db.dashboard.findFirst({ where: { id, ...visibleDashboardsWhere(access) } });
  if (!d) return;
  const copy = await db.dashboard.create({
    data: { name: `${d.name} (copy)`.slice(0, 100), description: d.description, widgets: d.widgets ?? [], ownerId: access.userId },
  });
  revalidatePath("/dashboards");
  redirect(`/dashboards/${copy.id}`);
}

export async function deleteDashboard(id: string) {
  const access = await requireAccess();
  await db.dashboard.deleteMany({ where: { id, ownerId: access.userId } });
  revalidatePath("/dashboards");
  redirect("/dashboards");
}

export async function deleteDashboards(ids: string[]): Promise<{ error?: string; count?: number }> {
  const access = await requireAccess();
  const { count } = await db.dashboard.deleteMany({ where: { id: { in: ids.slice(0, 500) }, ownerId: access.userId } });
  revalidatePath("/dashboards");
  return count ? { count } : { error: "You can only delete dashboards you created." };
}
