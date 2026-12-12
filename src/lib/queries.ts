import "server-only";
import type { ObjectKey, Prisma } from "@prisma/client";
import { db } from "./db";
import type { ObjectConfig, Row } from "./objects";
import { can, Forbidden, ownerFilter, reachesOwner, type Access } from "./permissions";

/** Filters saved on a list view: [{ field, op, value }] */
export type ViewFilter = { field: string; op: "equals" | "not" | "contains" | "gt" | "lt"; value: string };

const NUMERIC = new Set(["score", "amount", "probability", "employees"]);

// Prisma delegates share the same method names, so we can call them by model name.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function delegate(model: ObjectConfig["model"]): any {
  return db[model];
}

/** "account.name" + "nova" -> { account: { name: { contains: "nova", mode: "insensitive" } } } */
function nested(path: string, condition: object): Row {
  return path
    .split(".")
    .reverse()
    .reduce<Row>((acc, part) => ({ [part]: acc }), condition as Row);
}

function filterToWhere(f: ViewFilter): Row {
  const value: unknown = NUMERIC.has(f.field) ? Number(f.value) : f.value;
  switch (f.op) {
    case "contains": return nested(f.field, { contains: String(f.value), mode: "insensitive" });
    case "not": return nested(f.field, { not: value });
    case "gt": return nested(f.field, { gt: value });
    case "lt": return nested(f.field, { lt: value });
    default: return nested(f.field, { equals: value });
  }
}

export async function listRecords(access: Access, cfg: ObjectConfig, opts: { q?: string; status?: string; filters?: ViewFilter[]; take?: number }) {
  if (!can(access, cfg.key, "read")) throw new Forbidden();
  const and: Row[] = [ownerFilter(access)];
  const q = opts.q?.trim();
  if (q) and.push({ OR: cfg.search.map((f) => nested(f, { contains: q, mode: "insensitive" })) });
  if (cfg.status) {
    if (opts.status && cfg.status.values.includes(opts.status)) and.push({ [cfg.status.field]: opts.status });
    else if (cfg.status.defaultExclude) and.push({ [cfg.status.field]: { notIn: cfg.status.defaultExclude } });
  }
  for (const f of opts.filters ?? []) and.push(filterToWhere(f));

  const where = and.length ? { AND: and } : {};
  const [rows, total] = await Promise.all([
    delegate(cfg.model).findMany({ where, include: { ...(cfg.include as object), owner: { select: { id: true, name: true } } }, orderBy: cfg.orderBy, take: opts.take ?? 200 }) as Promise<Row[]>,
    delegate(cfg.model).count({ where }) as Promise<number>,
  ]);
  return { rows, total };
}

/** Counts per status for the filter pills above a list. */
export async function statusCounts(access: Access, cfg: ObjectConfig): Promise<Record<string, number>> {
  if (!cfg.status) return {};
  const groups = (await delegate(cfg.model).groupBy({ by: [cfg.status.field], where: ownerFilter(access), _count: { _all: true } })) as Row[];
  return Object.fromEntries(groups.map((g) => [g[cfg.status!.field], g._count._all]));
}

/** One record, or null when it doesn't exist or this person can't reach it. */
export async function getRecord(access: Access, cfg: ObjectConfig, id: string): Promise<Row | null> {
  if (!can(access, cfg.key, "read")) return null;
  const row = await loadRecord(cfg, id);
  return row && reachesOwner(access, row.ownerId ?? null) ? row : null;
}

const owner = { select: { id: true, name: true } } as const;

async function loadRecord(cfg: ObjectConfig, id: string): Promise<Row | null> {
  switch (cfg.model) {
    case "account":
      return db.account.findUnique({
        where: { id },
        include: {
          owner,
          contacts: { orderBy: { lastName: "asc" } },
          opportunities: { orderBy: { closeDate: "asc" } },
        },
      });
    case "contact":
      return db.contact.findUnique({
        where: { id },
        include: { owner, account: true, opportunityRoles: { include: { opportunity: true } } },
      });
    case "opportunity":
      return db.opportunity.findUnique({
        where: { id },
        include: { owner, account: true, contacts: { include: { contact: true } } },
      });
    case "lead":
      return db.lead.findUnique({ where: { id }, include: { owner } });
  }
}

/** Activity for any record (newest first). For an account we also include its contacts' activity. */
export async function getActivities(cfg: ObjectConfig, id: string, take = 20) {
  const where: Prisma.ActivityWhereInput =
    cfg.model === "account"
      ? { OR: [{ accountId: id }, { contact: { accountId: id } }] }
      : cfg.model === "contact"
        ? { contactId: id }
        : cfg.model === "opportunity"
          ? { opportunityId: id }
          : { leadId: id };
  const [items, total] = await Promise.all([
    db.activity.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      take,
      include: {
        contact: { select: { id: true, firstName: true, lastName: true } },
        lead: { select: { id: true, firstName: true, lastName: true } },
        account: { select: { id: true, name: true } },
        opportunity: { select: { id: true, name: true } },
        campaign: { select: { name: true } },
        comments: { orderBy: { createdAt: "asc" }, include: { author: { select: { id: true, name: true } } } },
      },
    }),
    db.activity.count({ where }),
  ]);
  return { items, total };
}

export type ActivityWithLinks = Awaited<ReturnType<typeof getActivities>>["items"][number];

export function customFields(object: ObjectKey) {
  return db.fieldDefinition.findMany({ where: { object }, orderBy: { position: "asc" } });
}

export function accountOptions(access: Access) {
  return db.account.findMany({ where: ownerFilter(access), select: { id: true, name: true }, orderBy: { name: "asc" } });
}

/** People this user may assign records to: themselves and everyone below (or everyone, with View all data). */
export function ownerOptions(access: Access) {
  return db.user.findMany({
    where: { active: true, ...(access.ownerIds ? { id: { in: access.ownerIds } } : {}) },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export function listViews(object: ObjectKey) {
  return db.listView.findMany({ where: { object }, orderBy: { name: "asc" } });
}

/** The signed-in person's own mailbox, if connected. */
export async function myMailbox(userId: string) {
  return db.mailboxConnection.findUnique({ where: { userId }, select: { email: true, lastSyncedAt: true, lastError: true } });
}

/** Active coworkers, for tagging in comments. */
export function coworkers() {
  return db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}
