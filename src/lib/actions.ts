"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActivityType, FieldType, ObjectKey, Stage } from "@prisma/client";
import { db } from "./db";
import { recordActivity } from "./activity";
import { audit } from "./auth";
import { FormError, parseCustomFields, parseStandardFields, slugKey } from "./forms";
import { MAX_CUSTOM_FIELDS } from "./limits";
import { getObject, SLUG_BY_KEY, type ObjectConfig, type Row } from "./objects";
import { assertCan, can, Forbidden, ownerFilter, reachesOwner, requireAccess, type Access } from "./permissions";

export type ActionState = { error?: string; ok?: boolean };

/** Turns a permission error into a message for the form instead of a crash. */
async function guarded(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    return (await fn()) ?? { ok: true };
  } catch (e) {
    if (e instanceof Forbidden || e instanceof FormError) return { error: e.message };
    throw e; // includes Next.js redirects
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const model = (cfg: ObjectConfig): any => db[cfg.model];

/** Loads a record's owner and checks this person reaches it. */
async function assertReach(access: Access, cfg: ObjectConfig, id: string) {
  const row = (await model(cfg).findUnique({ where: { id }, select: { ownerId: true, custom: true } })) as { ownerId: string | null; custom: Row } | null;
  if (!row || !reachesOwner(access, row.ownerId)) throw new Forbidden("This record doesn't exist or isn't yours to change.");
  return row;
}

// ---------- Records ----------

/** Create (id empty) or update a Lead / Account / Contact / Opportunity. */
export async function saveRecord(slug: string, id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const cfg = getObject(slug);
  if (!cfg) return { error: "Unknown object" };
  const access = await requireAccess();

  let savedId = "";
  const result = await guarded(async () => {
    assertCan(access, cfg.key, id ? "edit" : "create");
    const data: Row = parseStandardFields(cfg.fields, form);
    // Owner: yourself by default; otherwise only someone you reach.
    data.ownerId = (data.ownerId as string | null) || access.userId;
    if (!reachesOwner(access, data.ownerId as string)) throw new Forbidden("You can only assign records to yourself or people below you.");

    const defs = await db.fieldDefinition.findMany({ where: { object: cfg.key } });
    const custom = parseCustomFields(defs, form);
    if (id) {
      const existing = await assertReach(access, cfg, id);
      savedId = (await model(cfg).update({ where: { id }, data: { ...data, custom: { ...(existing.custom ?? {}), ...custom } } })).id;
    } else {
      savedId = (await model(cfg).create({ data: { ...data, custom } })).id;
    }
  });
  if (result.error) return result;
  revalidatePath(`/${slug}`);
  revalidatePath(`/${slug}/${savedId}`);
  if (form.get("_inline") === "1") return { ok: true }; // edited on the record page: stay there
  redirect(`/${slug}/${savedId}`);
}

export async function deleteRecord(slug: string, id: string) {
  const cfg = getObject(slug);
  if (!cfg) return;
  const access = await requireAccess();
  assertCan(access, cfg.key, "delete");
  await assertReach(access, cfg, id);
  await model(cfg).delete({ where: { id } });
  await audit(access.userId, `${cfg.model}.delete`, id);
  revalidatePath(`/${slug}`);
  redirect(`/${slug}`);
}

/** Bulk delete from a list view: only records this person can reach are deleted. */
export async function deleteRecords(slug: string, ids: string[]): Promise<{ error?: string; count?: number }> {
  const cfg = getObject(slug);
  if (!cfg) return { error: "Unknown object" };
  const access = await requireAccess();
  if (!can(access, cfg.key, "delete")) return { error: `You don't have permission to delete ${cfg.label.toLowerCase()}.` };
  const clean = [...new Set(ids.map(String))].slice(0, 1000);
  const { count } = await model(cfg).deleteMany({ where: { id: { in: clean }, ...ownerFilter(access) } });
  await audit(access.userId, `${cfg.model}.bulkDelete`, `${count} records`);
  revalidatePath(`/${slug}`);
  revalidatePath("/", "layout");
  return { count };
}

// ---------- Activity ----------

const activitySchema = z.object({
  slug: z.enum(["leads", "accounts", "contacts", "opportunities"]),
  recordId: z.string().min(1),
  type: z.enum(["EMAIL", "CALL", "MEETING", "NOTE"]),
  subject: z.string().trim().min(1, "Add a subject").max(200),
  description: z.string().trim().max(10_000).optional(),
  direction: z.enum(["SENT", "RECEIVED"]).optional(),
});

export async function logActivity(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = activitySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid activity" };
  const { slug, recordId, type, subject, description, direction } = parsed.data;
  const cfg = getObject(slug)!;
  const access = await requireAccess();

  return guarded(async () => {
    assertCan(access, cfg.key, "edit");
    await assertReach(access, cfg, recordId);
    await recordActivity({
      type: type as ActivityType,
      subject,
      description: description || null,
      direction: type === "EMAIL" ? (direction ?? "SENT") : null,
      status: type === "EMAIL" && (direction ?? "SENT") === "SENT" ? "SENT" : null,
      leadId: slug === "leads" ? recordId : null,
      accountId: slug === "accounts" ? recordId : null,
      contactId: slug === "contacts" ? recordId : null,
      opportunityId: slug === "opportunities" ? recordId : null,
    });
    revalidatePath(`/${slug}/${recordId}`);
  });
}

// ---------- Leads ----------

/** Lead -> Account + Contact + Opportunity, moving its activity along. */
export async function convertLead(leadId: string) {
  const access = await requireAccess();
  const leads = getObject("leads")!;
  assertCan(access, "LEAD", "edit");
  for (const k of ["ACCOUNT", "CONTACT", "OPPORTUNITY"] as const) assertCan(access, k, "create");
  await assertReach(access, leads, leadId);

  const opportunityId = await db.$transaction(async (tx) => {
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: leadId } });
    if (lead.status === "CONVERTED") throw new Error("Lead already converted");
    const ownerId = lead.ownerId ?? access.userId;

    const account = await tx.account.create({
      data: { name: lead.company || `${lead.firstName} ${lead.lastName}`, source: lead.source, description: lead.description, ownerId },
    });
    const contact = await tx.contact.create({
      data: { firstName: lead.firstName, lastName: lead.lastName, title: lead.title, email: lead.email, phone: lead.phone, accountId: account.id, ownerId },
    });
    const opp = await tx.opportunity.create({
      data: {
        name: lead.interestedIn ? `${lead.interestedIn} – ${account.name}` : account.name,
        service: lead.interestedIn,
        accountId: account.id,
        ownerId,
        contacts: { create: { contactId: contact.id, role: "Decision maker" } },
      },
    });
    await tx.activity.updateMany({ where: { leadId }, data: { contactId: contact.id, accountId: account.id, opportunityId: opp.id } });
    await tx.lead.update({ where: { id: leadId }, data: { status: "CONVERTED", convertedAt: new Date() } });
    return opp.id;
  });
  revalidatePath("/leads");
  redirect(`/opportunities/${opportunityId}`);
}

// ---------- Opportunities ----------

const STAGE_PROBABILITY: Record<Stage, number> = { QUALIFICATION: 10, CONTACTED: 30, PROPOSAL: 60, NEGOTIATION: 80, WON: 100, LOST: 0 };

export async function moveOpportunity(id: string, stage: Stage) {
  const access = await requireAccess();
  assertCan(access, "OPPORTUNITY", "edit");
  await assertReach(access, getObject("opportunities")!, id);
  await db.opportunity.update({ where: { id }, data: { stage, probability: STAGE_PROBABILITY[stage] } });
  revalidatePath("/pipeline");
  revalidatePath(`/opportunities/${id}`);
}

// ---------- Contacts ----------

export async function clearBounce(contactId: string, form: FormData) {
  const access = await requireAccess();
  assertCan(access, "CONTACT", "edit");
  await assertReach(access, getObject("contacts")!, contactId);
  const email = String(form.get("email") ?? "").trim();
  await db.contact.update({
    where: { id: contactId },
    data: { emailStatus: "VALID", bouncedAt: null, bounceReason: null, ...(email ? { email } : {}) },
  });
  revalidatePath(`/contacts/${contactId}`);
}

// ---------- Custom fields (max 25 per object) ----------

const fieldSchema = z.object({
  object: z.enum(["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY", "CAMPAIGN"]),
  label: z.string().trim().min(1, "Give the field a name").max(60),
  type: z.enum(["TEXT", "LONG_TEXT", "NUMBER", "CURRENCY", "DATE", "PICKLIST", "MULTI_SELECT", "CHECKBOX", "EMAIL", "PHONE", "URL"]),
  options: z.string().optional(),
  required: z.literal("on").optional(),
  reportable: z.literal("on").optional(),
});

async function requireSettingsAccess() {
  const access = await requireAccess();
  if (!access.manageSettings) throw new Forbidden("Only people with “Manage settings” can change this.");
  return access;
}

export async function createField(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guarded(async () => {
    const access = await requireSettingsAccess();
    const parsed = fieldSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid field" };
    const { object, label, type, options, required, reportable } = parsed.data;

    const count = await db.fieldDefinition.count({ where: { object } });
    if (count >= MAX_CUSTOM_FIELDS) return { error: `You already have ${MAX_CUSTOM_FIELDS} custom fields on this object.` };

    let key = slugKey(label);
    if (await db.fieldDefinition.findUnique({ where: { object_key: { object, key } } })) key = `${key}${count + 1}`;

    await db.fieldDefinition.create({
      data: {
        object: object as ObjectKey,
        key,
        label,
        type: type as FieldType,
        options: (options ?? "").split(",").map((o) => o.trim()).filter(Boolean),
        required: required === "on",
        reportable: reportable === "on",
        position: count,
      },
    });
    await audit(access.userId, "field.create", `${object}.${key}`);
    revalidatePath("/settings/fields");
    revalidatePath(`/${SLUG_BY_KEY[object as ObjectKey]}`);
  });
}

export async function deleteField(id: string) {
  const access = await requireSettingsAccess();
  const f = await db.fieldDefinition.delete({ where: { id } });
  await audit(access.userId, "field.delete", `${f.object}.${f.key}`);
  revalidatePath("/settings/fields");
}

// ---------- List views ----------

export async function createListView(slug: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const cfg = getObject(slug);
  if (!cfg) return { error: "Unknown object" };
  const access = await requireAccess();
  if (!access.objects[cfg.key].read) return { error: "You can't see this object." };
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the list a name" };

  const fields = form.getAll("filter.field").map(String);
  const ops = form.getAll("filter.op").map(String);
  const values = form.getAll("filter.value").map(String);
  const allowed = new Set(cfg.fields.map((f) => f.key));
  const filters = fields
    .map((field, i) => ({ field, op: ops[i] ?? "equals", value: values[i] ?? "" }))
    .filter((f) => allowed.has(f.field) && f.value !== "");
  const columns = form.getAll("columns").map(String);

  const view = await db.listView.create({ data: { object: cfg.key, name, filters, columns } });
  revalidatePath(`/${slug}`);
  redirect(`/${slug}?view=${view.id}`);
}

// ---------- Account settings ----------

const SETTING_KEYS = ["name", "email", "phone", "jobTitle", "businessName", "services", "website", "taxNumber", "currency", "timeZone", "dateFormat"] as const;

export async function saveSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  return guarded(async () => {
    const access = await requireSettingsAccess();
    const value = Object.fromEntries(SETTING_KEYS.map((k) => [k, String(form.get(k) ?? "").trim().slice(0, 200)]));
    await db.setting.upsert({ where: { key: "account" }, create: { key: "account", value }, update: { value } });
    await audit(access.userId, "settings.account");
    revalidatePath("/settings");
  });
}
