"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "./db";
import { audit, hashPassword, passwordProblem } from "./auth";
import {
  ACTIONS, OBJECT_KEYS, SYSTEM_RIGHTS, canGrantSet, canManageUser, canUseRole, Forbidden, requireAccess, rolesBelow,
  type Access, type ObjectPermissions,
} from "./permissions";

export type AdminState = { error?: string; ok?: boolean; message?: string };

async function run(fn: (access: Access) => Promise<AdminState | void>): Promise<AdminState> {
  const access = await requireAccess();
  try {
    const result = (await fn(access)) ?? { ok: true };
    revalidatePath("/settings", "layout");
    return result;
  } catch (e) {
    if (e instanceof Forbidden) return { error: e.message };
    throw e;
  }
}

/** Managers may only hand out permission sets they fully have themselves. */
async function checkSets(access: Access, setIds: string[]) {
  const sets = await db.permissionSet.findMany({ where: { id: { in: setIds } } });
  for (const s of sets) if (!canGrantSet(access, s)) throw new Forbidden(`You can't give “${s.name}”: it has rights you don't have.`);
  return sets.map((s) => s.id);
}

function roleTarget(access: Access, roleId: string | null) {
  if (!roleId) {
    if (!access.manageUsers) throw new Forbidden("Only admins can take people out of the hierarchy.");
    return null;
  }
  if (!canUseRole(access, roleId)) throw new Forbidden("You can only place people in roles below yours.");
  return roleId;
}

// ---------- Users ----------

const newUserSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string(),
  roleId: z.string().optional(),
});

export async function createUser(_prev: AdminState, form: FormData): Promise<AdminState> {
  return run(async (access) => {
    const parsed = newUserSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: parsed.error.issues[0]?.message };
    const problem = passwordProblem(parsed.data.password);
    if (problem) return { error: `Temporary password: ${problem}` };
    if (!access.manageUsers && access.belowRoleIds.size === 0) throw new Forbidden("You have nobody below you to add people to.");
    const roleId = roleTarget(access, parsed.data.roleId || null);
    const setIds = await checkSets(access, form.getAll("sets").map(String));
    if (await db.user.findUnique({ where: { email: parsed.data.email } })) return { error: "Someone already uses this email." };

    const user = await db.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash: await hashPassword(parsed.data.password),
        mustChangePassword: true,
        roleId,
        permissionSets: { create: setIds.map((permissionSetId) => ({ permissionSetId })) },
      },
    });
    await audit(access.userId, "user.create", user.email);
    return { ok: true, message: `${user.name} can now sign in with the temporary password.` };
  });
}

export async function updateUser(userId: string, _prev: AdminState, form: FormData): Promise<AdminState> {
  return run(async (access) => {
    const target = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { permissionSets: true } });
    if (!canManageUser(access, target)) throw new Forbidden("You can only manage people below you.");
    const name = String(form.get("name") ?? "").trim();
    const active = form.get("active") === "on";
    if (!name) return { error: "Enter a name" };
    if (target.id === access.userId && !active) return { error: "You can't deactivate yourself." };

    // Sets being added must be grantable; sets the user already has stay untouched by that rule.
    const wanted = form.getAll("sets").map(String);
    const current = target.permissionSets.map((p) => p.permissionSetId);
    await checkSets(access, wanted.filter((id) => !current.includes(id)));
    const removed = current.filter((id) => !wanted.includes(id));
    if (removed.length) await checkSets(access, removed); // can't strip rights you couldn't give

    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { name, active } }),
      db.userPermissionSet.deleteMany({ where: { userId, permissionSetId: { in: removed } } }),
      db.userPermissionSet.createMany({ data: wanted.filter((id) => !current.includes(id)).map((permissionSetId) => ({ userId, permissionSetId })) }),
      ...(active ? [] : [db.session.deleteMany({ where: { userId } })]),
    ]);
    await audit(access.userId, "user.update", `${target.email} active=${active} sets=${wanted.length}`);
    return { ok: true, message: "Saved." };
  });
}

export async function resetPassword(userId: string, _prev: AdminState, form: FormData): Promise<AdminState> {
  return run(async (access) => {
    const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (!canManageUser(access, target)) throw new Forbidden("You can only manage people below you.");
    const password = String(form.get("password") ?? "");
    const problem = passwordProblem(password);
    if (problem) return { error: problem };
    await db.$transaction([
      db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(password), mustChangePassword: true, failedLogins: 0, lockedUntil: null } }),
      db.session.deleteMany({ where: { userId } }),
    ]);
    await audit(access.userId, "user.reset_password", target.email);
    return { ok: true, message: "Temporary password set. They'll be asked to change it." };
  });
}

// ---------- Hierarchy (drag and drop) ----------

/** Drop a person on a role (or on "Not in hierarchy" = null). */
export async function moveUser(userId: string, roleId: string | null): Promise<AdminState> {
  return run(async (access) => {
    const target = await db.user.findUniqueOrThrow({ where: { id: userId } });
    if (target.id === access.userId && !access.manageUsers) throw new Forbidden("You can't move yourself.");
    if (target.id !== access.userId && !canManageUser(access, target) && !(target.roleId === null && access.manageUsers)) {
      throw new Forbidden("You can only move people below you.");
    }
    await db.user.update({ where: { id: userId }, data: { roleId: roleTarget(access, roleId) } });
    await audit(access.userId, "user.move", `${target.email} -> ${roleId ?? "none"}`);
  });
}

/** A new role goes under a role you manage, or under your own role. Admins can also add top-level roles. */
export async function createRole(parentId: string | null, name: string): Promise<AdminState> {
  return run(async (access) => {
    const clean = name.trim().slice(0, 60);
    if (!clean) return { error: "Give the role a name" };
    if (parentId === null ? !access.manageUsers : !(canUseRole(access, parentId) || parentId === access.roleId)) {
      throw new Forbidden("You can only add roles below your own.");
    }
    await db.role.create({ data: { name: clean, parentId } });
    await audit(access.userId, "role.create", clean);
  });
}

export async function renameRole(roleId: string, name: string): Promise<AdminState> {
  return run(async (access) => {
    if (!canUseRole(access, roleId)) throw new Forbidden("You can only rename roles below yours.");
    const clean = name.trim().slice(0, 60);
    if (!clean) return { error: "Give the role a name" };
    await db.role.update({ where: { id: roleId }, data: { name: clean } });
    await audit(access.userId, "role.rename", clean);
  });
}

/** Drag a role onto another role (or to the top level = null). Its people and sub-roles move with it. */
export async function moveRole(roleId: string, newParentId: string | null): Promise<AdminState> {
  return run(async (access) => {
    if (!canUseRole(access, roleId)) throw new Forbidden("You can only move roles below yours.");
    if (newParentId === null ? !access.manageUsers : !(canUseRole(access, newParentId) || newParentId === access.roleId)) {
      throw new Forbidden("You can only move roles to a place below your own role.");
    }
    if (newParentId) {
      const roles = await db.role.findMany({ select: { id: true, parentId: true } });
      if (newParentId === roleId || rolesBelow(roles, roleId).has(newParentId)) return { error: "A role can't go inside itself." };
    }
    await db.role.update({ where: { id: roleId }, data: { parentId: newParentId } });
    await audit(access.userId, "role.move", `${roleId} -> ${newParentId ?? "top"}`);
  });
}

/** Deleting a role moves its people and sub-roles up to its parent. */
export async function deleteRole(roleId: string): Promise<AdminState> {
  return run(async (access) => {
    if (!canUseRole(access, roleId)) throw new Forbidden("You can only delete roles below yours.");
    const role = await db.role.findUniqueOrThrow({ where: { id: roleId } });
    await db.$transaction([
      db.user.updateMany({ where: { roleId }, data: { roleId: role.parentId } }),
      db.role.updateMany({ where: { parentId: roleId }, data: { parentId: role.parentId } }),
      db.role.delete({ where: { id: roleId } }),
    ]);
    await audit(access.userId, "role.delete", role.name);
  });
}

// ---------- Permission sets (admins with Manage users + Manage settings) ----------

function requirePermissionAdmin(access: Access) {
  if (!(access.manageUsers && access.manageSettings)) throw new Forbidden("Only admins can change permission sets.");
}

export async function savePermissionSet(id: string | null, _prev: AdminState, form: FormData): Promise<AdminState> {
  return run(async (access) => {
    requirePermissionAdmin(access);
    const name = String(form.get("name") ?? "").trim().slice(0, 60);
    if (!name) return { error: "Give the permission set a name" };
    const objects: ObjectPermissions = {};
    for (const k of OBJECT_KEYS) {
      objects[k] = Object.fromEntries(ACTIONS.map((a) => [a, form.get(`${k}.${a}`) === "on"]));
      if (objects[k]!.create || objects[k]!.edit || objects[k]!.delete) objects[k]!.read = true; // can't change what you can't see
    }
    const system = Object.fromEntries(SYSTEM_RIGHTS.map((r) => [r, form.get(r) === "on"])) as Record<(typeof SYSTEM_RIGHTS)[number], boolean>;
    const data = { name, description: String(form.get("description") ?? "").trim().slice(0, 200) || null, objects, ...system };

    if (id) {
      // Never let the last full admin set lose its admin rights (you'd lock yourself out).
      const current = await db.permissionSet.findUniqueOrThrow({ where: { id } });
      if (current.manageUsers && current.manageSettings && !(system.manageUsers && system.manageSettings)) {
        const others = await db.permissionSet.count({ where: { id: { not: id }, manageUsers: true, manageSettings: true, users: { some: {} } } });
        if (others === 0) return { error: "This is the only admin set in use. Keep “Manage users” and “Manage settings” on." };
      }
      await db.permissionSet.update({ where: { id }, data });
    } else {
      if (await db.permissionSet.findUnique({ where: { name } })) return { error: "A set with this name exists." };
      await db.permissionSet.create({ data });
    }
    await audit(access.userId, id ? "permset.update" : "permset.create", name);
    return { ok: true, message: "Saved." };
  });
}

export async function deletePermissionSet(id: string): Promise<AdminState> {
  return run(async (access) => {
    requirePermissionAdmin(access);
    const set = await db.permissionSet.findUniqueOrThrow({ where: { id }, include: { _count: { select: { users: true } } } });
    if (set._count.users > 0) return { error: "Remove it from all users first." };
    await db.permissionSet.delete({ where: { id } });
    await audit(access.userId, "permset.delete", set.name);
  });
}

/** "+ New permission set": create with a name, then fine-tune the rights on its page. */
export async function createPermissionSet(_prev: AdminState, form: FormData): Promise<AdminState> {
  const access = await requireAccess();
  if (!(access.manageUsers && access.manageSettings)) return { error: "Only admins can create permission sets." };
  const name = String(form.get("name") ?? "").trim().slice(0, 60);
  if (!name) return { error: "Give the permission set a name" };
  if (await db.permissionSet.findUnique({ where: { name } })) return { error: "A set with this name exists." };
  const set = await db.permissionSet.create({ data: { name, description: String(form.get("description") ?? "").trim().slice(0, 200) || null } });
  await audit(access.userId, "permset.create", name);
  revalidatePath("/settings/permissions");
  redirect(`/settings/permissions?set=${set.id}`);
}
