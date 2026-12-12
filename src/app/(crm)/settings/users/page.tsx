import Link from "next/link";
import { Chip } from "@/components/ui";
import { NewUserForm, UserEditForm } from "@/components/UserForms";
import { ModalButton } from "@/components/Modal";
import { btnPrimary } from "@/components/ui";
import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import { canGrantSet, canManageUser, canUseRole, requireAccess } from "@/lib/permissions";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const access = await requireAccess();
  const [users, roles, sets] = await Promise.all([
    db.user.findMany({ orderBy: { name: "asc" }, include: { role: true, permissionSets: { include: { permissionSet: true } } } }),
    db.role.findMany({ orderBy: { name: "asc" } }),
    db.permissionSet.findMany({ orderBy: { name: "asc" } }),
  ]);
  // Admins see everyone; managers see themselves and the people below them.
  const visible = users.filter((u) => access.manageUsers || u.id === access.userId || canManageUser(access, u));
  const placeable = roles.filter((r) => canUseRole(access, r.id)).map((r) => ({ id: r.id, name: r.name }));
  const setOptions = sets.map((s) => ({ id: s.id, name: s.name, grantable: canGrantSet(access, s) }));
  const editing = visible.find((u) => u.id === edit && canManageUser(access, u));
  const canAdd = access.manageUsers || placeable.length > 0;

  return (
    <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-gray-600">{access.manageUsers ? "Everyone who can sign in." : "You and the people below you in the hierarchy."}</p>
      {canAdd && (
        <ModalButton label="+ Add person" title="Add a person" className={btnPrimary} width={520}>
          <NewUserForm roles={placeable} sets={setOptions} />
        </ModalButton>
      )}
    </div>
    <div className="flex flex-wrap items-start gap-5">
      <section className="min-w-0 flex-[999_1_560px] overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="crm-table">
          <thead>
            <tr>
              <th scope="col" style={{ width: "28%" }}>Person</th>
              <th scope="col" style={{ width: "18%" }}>Role</th>
              <th scope="col" style={{ width: "28%" }}>Permission sets</th>
              <th scope="col" style={{ width: "14%" }}>Last sign-in</th>
              <th scope="col" style={{ width: "12%" }}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="font-semibold">{u.name} {u.id === access.userId && <span className="font-normal text-gray-500">(you)</span>}</div>
                  <div className="text-xs text-gray-500">{u.email}</div>
                  <div className="mt-1 flex gap-1">
                    {!u.active && <Chip color="red">Inactive</Chip>}
                    {u.totpEnabled ? <Chip color="green">2-step on</Chip> : <Chip color="amber">2-step off</Chip>}
                  </div>
                </td>
                <td>{u.role?.name ?? <span className="text-gray-500">Not in hierarchy</span>}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {u.permissionSets.map((p) => <Chip key={p.permissionSetId} color="blue">{p.permissionSet.name}</Chip>)}
                    {!u.permissionSets.length && <span className="text-gray-500">None</span>}
                  </div>
                </td>
                <td className="text-gray-500">{ago(u.lastLoginAt)}</td>
                <td>{canManageUser(access, u) && <Link href={`/settings/users?edit=${u.id}`} scroll={false} className="text-[13px] font-semibold text-indigo-600">Edit</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="flex max-w-[400px] flex-[1_1_340px] flex-col gap-5">
        {editing ? (
          <UserEditForm
            key={editing.id}
            user={{ id: editing.id, name: editing.name, email: editing.email, active: editing.active, setIds: editing.permissionSets.map((p) => p.permissionSetId) }}
            sets={setOptions}
          />
        ) : (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-5 text-sm text-gray-600">
            {canAdd ? "Click Edit next to a person to change their details, permission sets or password." : "You can manage people once someone is placed in a role below yours."}
          </p>
        )}
      </div>
    </div>
    </>
  );
}
