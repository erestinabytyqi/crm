import Link from "next/link";
import { NoAccess } from "@/components/NoAccess";
import { PermissionSetForm, NewPermissionSetForm } from "@/components/PermissionSetForm";
import { ModalButton } from "@/components/Modal";
import { db } from "@/lib/db";
import { requireAccess, type ObjectPermissions } from "@/lib/permissions";

export default async function PermissionSetsPage({ searchParams }: { searchParams: Promise<{ set?: string }> }) {
  const { set: selectedId } = await searchParams;
  const access = await requireAccess();
  if (!(access.manageUsers && access.manageSettings)) return <NoAccess what="permission sets (admins only)" />;

  const sets = await db.permissionSet.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { users: true } } } });
  const selected = sets.find((s) => s.id === selectedId) ?? sets[0] ?? null;

  return (
    <div className="flex flex-wrap items-start gap-5">
      <nav aria-label="Permission sets" className="flex max-w-[260px] flex-[1_1_220px] flex-col gap-0.5">
        {sets.map((s) => (
          <Link
            key={s.id}
            href={`/settings/permissions?set=${s.id}`}
            aria-current={selected?.id === s.id ? "true" : undefined}
            className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm ${selected?.id === s.id ? "bg-indigo-50 font-semibold text-indigo-800" : "font-medium text-gray-700 hover:bg-gray-50"}`}
          >
            {s.name}
            <span className="text-xs font-medium text-gray-500">{s._count.users}</span>
          </Link>
        ))}
        <ModalButton label="+ New permission set" title="New permission set" width={480} className="mt-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-center text-[13px] font-medium text-gray-600 hover:border-indigo-300 hover:text-indigo-700">
          <NewPermissionSetForm />
        </ModalButton>
      </nav>
      {selected && (
      <PermissionSetForm
        key={selected.id}
        set={
          {
                id: selected.id,
                name: selected.name,
                description: selected.description ?? "",
                objects: selected.objects as unknown as ObjectPermissions,
                viewAllData: selected.viewAllData,
                manageUsers: selected.manageUsers,
                manageSettings: selected.manageSettings,
                users: selected._count.users,
              }
        }
      />
      )}
    </div>
  );
}
