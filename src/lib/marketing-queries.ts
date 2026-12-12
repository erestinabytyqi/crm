import "server-only";
import { db } from "./db";
import { ownerFilter, type Access } from "./permissions";

/** Choices for the campaign form: active types and the lists you can see. */
export async function campaignFormOptions(access: Access) {
  const [types, lists] = await Promise.all([
    db.campaignType.findMany({ where: { active: true }, orderBy: { position: "asc" }, select: { id: true, name: true } }),
    db.marketingList.findMany({ where: ownerFilter(access), orderBy: { name: "asc" }, include: { _count: { select: { members: true } } } }),
  ]);
  return { types, lists: lists.map((l) => ({ id: l.id, name: l.name, kind: l.kind, count: l._count.members })) };
}

export const TYPE_COLOR: Record<string, "blue" | "sky" | "green" | "amber" | "gray" | "red"> = {
  indigo: "blue", sky: "sky", green: "green", amber: "amber", gray: "gray", red: "red",
};
