import { HierarchyBoard } from "@/components/HierarchyBoard";
import { db } from "@/lib/db";
import { canManageUser, canUseRole, requireAccess } from "@/lib/permissions";

export default async function HierarchyPage() {
  const access = await requireAccess();
  const [roles, users] = await Promise.all([
    db.role.findMany({ orderBy: [{ position: "asc" }, { name: "asc" }] }),
    db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, roleId: true } }),
  ]);

  return (
    <>
      <p className="max-w-3xl text-sm text-gray-600">
        Drag people onto a role, or drag a role onto another role to move it with everyone in it. People higher up see, edit and manage
        everything below them. {access.manageUsers ? "As an admin you can change the whole tree." : "You can change the part below your own role."}
      </p>
      <HierarchyBoard
        isAdmin={access.manageUsers}
        roles={roles.map((r) => ({
          id: r.id,
          name: r.name,
          parentId: r.parentId,
          editable: canUseRole(access, r.id),
          canAddChild: canUseRole(access, r.id) || r.id === access.roleId,
        }))}
        users={users.map((u) => ({
          ...u,
          movable: access.manageUsers || (u.id !== access.userId && canManageUser(access, u)),
          isYou: u.id === access.userId,
        }))}
      />
    </>
  );
}
