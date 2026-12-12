import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { ObjectKey, PermissionSet, Role } from "@prisma/client";
import { db } from "./db";
import { getCurrentUser } from "./auth";

/**
 * Who may do what.
 *
 * 1. Permission sets decide WHAT a person may do per object (read/create/edit/delete)
 *    plus three admin rights. A user's sets add up.
 * 2. The role hierarchy decides WHOSE records they reach: their own, plus those of
 *    everyone in roles below theirs. Higher roles can also manage the users below.
 * 3. "View all data" skips the hierarchy and reaches every record.
 */

export const OBJECT_KEYS = ["LEAD", "ACCOUNT", "CONTACT", "OPPORTUNITY", "CAMPAIGN"] as const;
export const ACTIONS = ["read", "create", "edit", "delete"] as const;
export type Action = (typeof ACTIONS)[number];
export type ObjectRights = Record<Action, boolean>;
export type ObjectPermissions = Partial<Record<ObjectKey, Partial<ObjectRights>>>;

export const SYSTEM_RIGHTS = ["viewAllData", "manageUsers", "manageSettings"] as const;
export type SystemRight = (typeof SYSTEM_RIGHTS)[number];

export type Access = {
  userId: string;
  name: string;
  roleId: string | null;
  objects: Record<ObjectKey, ObjectRights>;
  viewAllData: boolean;
  manageUsers: boolean;
  manageSettings: boolean;
  /** Roles strictly below the user's role. */
  belowRoleIds: Set<string>;
  /** Users whose records this person reaches (self + users below), or null = everyone. */
  ownerIds: string[] | null;
};

const none = (): ObjectRights => ({ read: false, create: false, edit: false, delete: false });

export function mergeSets(sets: Pick<PermissionSet, "objects" | SystemRight>[]) {
  const objects = Object.fromEntries(OBJECT_KEYS.map((k) => [k, none()])) as Record<ObjectKey, ObjectRights>;
  const system = { viewAllData: false, manageUsers: false, manageSettings: false };
  for (const s of sets) {
    const o = (s.objects ?? {}) as ObjectPermissions;
    for (const k of OBJECT_KEYS) for (const a of ACTIONS) if (o[k]?.[a]) objects[k][a] = true;
    for (const r of SYSTEM_RIGHTS) if (s[r]) system[r] = true;
  }
  return { objects, ...system };
}

/** All role ids below `roleId` in the tree (not including it). */
export function rolesBelow(roles: Pick<Role, "id" | "parentId">[], roleId: string | null): Set<string> {
  const out = new Set<string>();
  if (!roleId) return out;
  const children = new Map<string, string[]>();
  for (const r of roles) if (r.parentId) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r.id]);
  const stack = [...(children.get(roleId) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id)) continue; // guards against a broken (cyclic) tree
    out.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return out;
}

/** Everything about the signed-in person's rights, computed once per request. */
export const getAccess = cache(async (): Promise<Access | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const [sets, roles] = await Promise.all([
    db.permissionSet.findMany({ where: { users: { some: { userId: user.id } } } }),
    db.role.findMany({ select: { id: true, parentId: true } }), // small table, walked in memory
  ]);
  const merged = mergeSets(sets);
  const belowRoleIds = rolesBelow(roles, user.roleId);
  let ownerIds: string[] | null = null;
  if (!merged.viewAllData) {
    const below = belowRoleIds.size
      ? await db.user.findMany({ where: { roleId: { in: [...belowRoleIds] } }, select: { id: true } })
      : [];
    ownerIds = [user.id, ...below.map((u) => u.id)];
  }
  return { userId: user.id, name: user.name, roleId: user.roleId, ...merged, belowRoleIds, ownerIds };
});

export async function requireAccess(): Promise<Access> {
  const access = await getAccess();
  if (!access) redirect("/login");
  return access;
}

export class Forbidden extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
  }
}

export function can(access: Access, object: ObjectKey, action: Action): boolean {
  return access.objects[object]?.[action] ?? false;
}

export function assertCan(access: Access, object: ObjectKey, action: Action) {
  if (!can(access, object, action)) throw new Forbidden();
}

/** Prisma filter for the records this person reaches. */
export function ownerFilter(access: Access): { ownerId?: { in: string[] } } {
  return access.ownerIds ? { ownerId: { in: access.ownerIds } } : {};
}

export function reachesOwner(access: Access, ownerId: string | null): boolean {
  if (!access.ownerIds) return true;
  return ownerId !== null && access.ownerIds.includes(ownerId);
}

/** May this person manage that user? Admins: anyone. Others: only users in roles below theirs. */
export function canManageUser(access: Access, target: { id: string; roleId: string | null }): boolean {
  if (access.manageUsers) return true;
  return target.id !== access.userId && target.roleId !== null && access.belowRoleIds.has(target.roleId);
}

/** May this person place someone in / move this role? Admins: anywhere. Others: only below their own role. */
export function canUseRole(access: Access, roleId: string | null): boolean {
  if (access.manageUsers) return true;
  return roleId !== null && access.belowRoleIds.has(roleId);
}

/** No escalation: a set can only be handed out by someone who already has every right in it. */
export function canGrantSet(access: Access, set: Pick<PermissionSet, "objects" | SystemRight>): boolean {
  if (access.manageUsers && access.manageSettings && access.viewAllData) return true;
  for (const r of SYSTEM_RIGHTS) if (set[r] && !access[r]) return false;
  const o = (set.objects ?? {}) as ObjectPermissions;
  for (const k of OBJECT_KEYS) for (const a of ACTIONS) if (o[k]?.[a] && !access.objects[k][a]) return false;
  return true;
}

export const FULL_RIGHTS: ObjectPermissions = Object.fromEntries(
  OBJECT_KEYS.map((k) => [k, { read: true, create: true, edit: true, delete: true }]),
);
