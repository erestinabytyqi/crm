"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { CampaignStatus } from "@prisma/client";
import { db } from "./db";
import { audit } from "./auth";
import { assertCan, can, Forbidden, ownerFilter, reachesOwner, requireAccess, type Access } from "./permissions";

export type MState = { error?: string; ok?: boolean; message?: string };

async function guard(fn: (access: Access) => Promise<MState | void>): Promise<MState> {
  const access = await requireAccess();
  try {
    return (await fn(access)) ?? { ok: true };
  } catch (e) {
    if (e instanceof Forbidden) return { error: e.message };
    throw e;
  }
}

async function ownList(access: Access, id: string) {
  const list = await db.marketingList.findUnique({ where: { id } });
  if (!list || !reachesOwner(access, list.ownerId)) throw new Forbidden("This list doesn't exist or isn't yours.");
  return list;
}
async function ownCampaign(access: Access, id: string) {
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c || !reachesOwner(access, c.ownerId)) throw new Forbidden("This campaign doesn't exist or isn't yours.");
  return c;
}

// ---------- Contact lists / lead lists ----------

const listSchema = z.object({
  name: z.string().trim().min(1, "Give the list a name").max(80),
  kind: z.enum(["CONTACT", "LEAD"]),
  description: z.string().trim().max(300).optional(),
});

export async function createMarketingList(_prev: MState, form: FormData): Promise<MState> {
  const access = await requireAccess();
  const parsed = listSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!access.objects.CAMPAIGN.create) return { error: "Your permission sets don't allow creating lists (Campaigns: create)." };
  const list = await db.marketingList.create({ data: { ...parsed.data, description: parsed.data.description || null, ownerId: access.userId } });
  revalidatePath("/lists");
  redirect(`/lists/${list.id}`);
}

/** Adds the ticked contacts or leads (only ones you can see). */
export async function addListMembers(listId: string, ids: string[]): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    const list = await ownList(access, listId);
    const visible =
      list.kind === "CONTACT"
        ? await db.contact.findMany({ where: { id: { in: ids }, ...ownerFilter(access) }, select: { id: true } })
        : await db.lead.findMany({ where: { id: { in: ids }, ...ownerFilter(access) }, select: { id: true } });
    await db.marketingListMember.createMany({
      data: visible.map((r) => (list.kind === "CONTACT" ? { listId, contactId: r.id } : { listId, leadId: r.id })),
      skipDuplicates: true,
    });
    revalidatePath(`/lists/${listId}`);
    return { ok: true, message: `${visible.length} added` };
  });
}

export async function removeListMember(memberId: string): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    const m = await db.marketingListMember.findUnique({ where: { id: memberId } });
    if (!m) return { error: "Already removed." };
    await ownList(access, m.listId);
    await db.marketingListMember.delete({ where: { id: memberId } });
    revalidatePath(`/lists/${m.listId}`);
  });
}

export async function deleteMarketingList(listId: string) {
  const access = await requireAccess();
  assertCan(access, "CAMPAIGN", "delete");
  const list = await ownList(access, listId);
  await db.marketingList.delete({ where: { id: listId } });
  await audit(access.userId, "list.delete", list.name);
  revalidatePath("/lists");
  redirect("/lists");
}

// ---------- Campaigns ----------

const campaignSchema = z.object({
  name: z.string().trim().min(1, "Give the campaign a name").max(120),
  typeId: z.string().optional(),
  startsAt: z.string().optional(),
  description: z.string().trim().max(2000).optional(),
});

function campaignData(form: FormData) {
  const parsed = campaignSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid campaign" } as const;
  const { name, typeId, startsAt, description } = parsed.data;
  return {
    data: { name, typeId: typeId || null, startsAt: startsAt ? new Date(startsAt) : null, description: description || null },
    listIds: form.getAll("lists").map(String),
  } as const;
}

async function visibleListIds(access: Access, ids: string[]) {
  const lists = await db.marketingList.findMany({ where: { id: { in: ids }, ...ownerFilter(access) }, select: { id: true, name: true } });
  return lists;
}

export async function createCampaign(_prev: MState, form: FormData): Promise<MState> {
  const access = await requireAccess();
  if (!access.objects.CAMPAIGN.create) return { error: "Your permission sets don't allow creating campaigns." };
  const parsed = campaignData(form);
  if ("error" in parsed) return { error: parsed.error };
  const lists = await visibleListIds(access, parsed.listIds);
  const c = await db.campaign.create({
    data: {
      ...parsed.data,
      ownerId: access.userId,
      audience: lists.map((l) => l.name).join(", ") || null,
      lists: { create: lists.map((l) => ({ listId: l.id })) },
    },
  });
  revalidatePath("/campaigns");
  redirect(`/campaigns/${c.id}`);
}

export async function updateCampaign(id: string, _prev: MState, form: FormData): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    await ownCampaign(access, id);
    const parsed = campaignData(form);
    if ("error" in parsed) return { error: parsed.error };
    const lists = await visibleListIds(access, parsed.listIds);
    await db.$transaction([
      db.campaignList.deleteMany({ where: { campaignId: id } }),
      db.campaign.update({
        where: { id },
        data: { ...parsed.data, audience: lists.map((l) => l.name).join(", ") || null, lists: { create: lists.map((l) => ({ listId: l.id })) } },
      }),
    ]);
    revalidatePath(`/campaigns/${id}`);
    revalidatePath("/campaigns");
  });
}

export async function setCampaignStatus(id: string, status: CampaignStatus) {
  const access = await requireAccess();
  assertCan(access, "CAMPAIGN", "edit");
  await ownCampaign(access, id);
  await db.campaign.update({ where: { id }, data: { status } });
  revalidatePath(`/campaigns/${id}`);
  revalidatePath("/campaigns");
}

export async function deleteCampaign(id: string) {
  const access = await requireAccess();
  assertCan(access, "CAMPAIGN", "delete");
  const c = await ownCampaign(access, id);
  await db.campaign.delete({ where: { id } });
  await audit(access.userId, "campaign.delete", c.name);
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

const stepSchema = z.object({
  subject: z.string().trim().min(1, "Add a subject").max(200),
  body: z.string().trim().min(1, "Write the email").max(20_000),
  waitDays: z.coerce.number().int().min(0).max(90),
});

export async function addCampaignStep(campaignId: string, _prev: MState, form: FormData): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    await ownCampaign(access, campaignId);
    const parsed = stepSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: parsed.error.issues[0]?.message };
    const last = await db.campaignStep.findFirst({ where: { campaignId }, orderBy: { order: "desc" } });
    await db.campaignStep.create({ data: { campaignId, order: (last?.order ?? 0) + 1, ...parsed.data } });
    revalidatePath(`/campaigns/${campaignId}`);
  });
}

export async function deleteCampaignStep(stepId: string): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    const step = await db.campaignStep.findUnique({ where: { id: stepId } });
    if (!step) return { error: "Already deleted." };
    await ownCampaign(access, step.campaignId);
    await db.campaignStep.delete({ where: { id: stepId } });
    revalidatePath(`/campaigns/${step.campaignId}`);
  });
}

/** Fills the recipients from the campaign's lists. Skips bounced or opted-out contacts and leads without an email. */
export async function buildRecipients(campaignId: string): Promise<MState> {
  return guard(async (access) => {
    assertCan(access, "CAMPAIGN", "edit");
    await ownCampaign(access, campaignId);
    const members = await db.marketingListMember.findMany({
      where: { list: { campaigns: { some: { campaignId } } } },
      include: { contact: { select: { id: true, email: true, emailStatus: true, emailOptIn: true } }, lead: { select: { id: true, email: true } } },
    });
    const existing = await db.campaignRecipient.findMany({ where: { campaignId }, select: { contactId: true, leadId: true } });
    const have = new Set(existing.map((e) => e.contactId ?? e.leadId));
    let skipped = 0;
    const data: { campaignId: string; contactId?: string; leadId?: string }[] = [];
    for (const m of members) {
      if (m.contact) {
        if (!m.contact.email || m.contact.emailStatus === "BOUNCED" || !m.contact.emailOptIn) { skipped++; continue; }
        if (!have.has(m.contact.id)) { have.add(m.contact.id); data.push({ campaignId, contactId: m.contact.id }); }
      } else if (m.lead) {
        if (!m.lead.email) { skipped++; continue; }
        if (!have.has(m.lead.id)) { have.add(m.lead.id); data.push({ campaignId, leadId: m.lead.id }); }
      }
    }
    await db.campaignRecipient.createMany({ data });
    revalidatePath(`/campaigns/${campaignId}`);
    return { ok: true, message: `${data.length} added${skipped ? `, ${skipped} skipped (bounced, opted out or no email)` : ""}` };
  });
}

// ---------- Campaign types (Settings) ----------

async function settingsAccess() {
  const access = await requireAccess();
  if (!access.manageSettings) throw new Forbidden("Only people with “Manage settings” can change campaign types.");
  return access;
}

export async function createCampaignType(_prev: MState, form: FormData): Promise<MState> {
  try {
    await settingsAccess();
  } catch (e) {
    return { error: (e as Error).message };
  }
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  const color = String(form.get("color") ?? "indigo");
  if (!name) return { error: "Give the type a name" };
  if (await db.campaignType.findUnique({ where: { name } })) return { error: "This type already exists." };
  const count = await db.campaignType.count();
  await db.campaignType.create({ data: { name, color, position: count } });
  revalidatePath("/settings/campaign-types");
  return { ok: true };
}

export async function toggleCampaignType(id: string) {
  await settingsAccess();
  const t = await db.campaignType.findUniqueOrThrow({ where: { id } });
  await db.campaignType.update({ where: { id }, data: { active: !t.active } });
  revalidatePath("/settings/campaign-types");
}

export async function renameCampaignType(id: string, form: FormData) {
  await settingsAccess();
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  if (name) await db.campaignType.update({ where: { id }, data: { name } });
  revalidatePath("/settings/campaign-types");
}

export async function deleteCampaignType(id: string) {
  await settingsAccess();
  const used = await db.campaign.count({ where: { typeId: id } });
  if (used) await db.campaignType.update({ where: { id }, data: { active: false } }); // keep history, hide it
  else await db.campaignType.delete({ where: { id } });
  revalidatePath("/settings/campaign-types");
}

// ---------- Bulk delete (from the list pages) ----------

export async function deleteMarketingLists(ids: string[]): Promise<{ error?: string; count?: number }> {
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "delete")) return { error: "You don't have permission to delete lists." };
  const { count } = await db.marketingList.deleteMany({ where: { id: { in: ids.slice(0, 1000) }, ...ownerFilter(access) } });
  await audit(access.userId, "list.bulkDelete", `${count} lists`);
  revalidatePath("/lists");
  return { count };
}

export async function deleteCampaigns(ids: string[]): Promise<{ error?: string; count?: number }> {
  const access = await requireAccess();
  if (!can(access, "CAMPAIGN", "delete")) return { error: "You don't have permission to delete campaigns." };
  const { count } = await db.campaign.deleteMany({ where: { id: { in: ids.slice(0, 1000) }, ...ownerFilter(access) } });
  await audit(access.userId, "campaign.bulkDelete", `${count} campaigns`);
  revalidatePath("/campaigns");
  return { count };
}
