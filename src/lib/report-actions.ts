"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ObjectKey } from "@prisma/client";
import { db } from "./db";
import { requireAccess } from "./permissions";

export type RState = { error?: string; ok?: boolean };

const newSchema = z.object({
  name: z.string().trim().min(1, "Give the report a name").max(100),
  object: z.enum(["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY"]),
  folder: z.string().trim().max(60).optional(),
});

export async function createReport(_prev: RState, form: FormData): Promise<RState> {
  const access = await requireAccess();
  const parsed = newSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!access.objects[parsed.data.object as ObjectKey].read) return { error: "You can't see that object." };
  const report = await db.report.create({
    data: { name: parsed.data.name, object: parsed.data.object as ObjectKey, folder: parsed.data.folder || "My reports", ownerId: access.userId },
  });
  revalidatePath("/reports");
  redirect(`/reports/${report.id}`);
}

export async function saveReport(id: string, _prev: RState, form: FormData): Promise<RState> {
  const access = await requireAccess();
  const report = await db.report.findUnique({ where: { id } });
  if (!report || report.ownerId !== access.userId) return { error: "Only the report's owner can change it." };
  const fields = form.getAll("filter.field").map(String);
  const ops = form.getAll("filter.op").map(String);
  const values = form.getAll("filter.value").map(String);
  const filters = fields
    .map((field, i) => ({ field, op: ops[i] ?? "equals", value: values[i] ?? "" }))
    .filter((f) => f.field && f.value !== "" && ["equals", "not", "contains", "gt", "lt"].includes(f.op));
  await db.report.update({
    where: { id },
    data: {
      name: String(form.get("name") ?? report.name).trim().slice(0, 100) || report.name,
      columns: form.getAll("columns").map(String),
      filters,
      groupBy: String(form.get("groupBy") ?? "") || null,
      chart: form.get("chart") === "table" ? "table" : "bar",
      shared: form.get("shared") === "on",
    },
  });
  revalidatePath(`/reports/${id}`);
  revalidatePath("/reports");
  return { ok: true };
}

export async function deleteReport(id: string) {
  const access = await requireAccess();
  await db.report.deleteMany({ where: { id, ownerId: access.userId } });
  revalidatePath("/reports");
  redirect("/reports");
}
