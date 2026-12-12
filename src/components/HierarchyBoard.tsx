"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition } from "react";
import { createRole, deleteRole, moveRole, moveUser, renameRole, type AdminState } from "@/lib/admin-actions";
import { ModalButton, useModalClose } from "./Modal";
import { toast } from "./Toast";

type RoleNode = { id: string; name: string; parentId: string | null; editable: boolean; canAddChild: boolean };
type Person = { id: string; name: string; email: string; roleId: string | null; movable: boolean; isYou: boolean };
type Drag = { kind: "user" | "role"; id: string };

type Ctx = {
  roles: RoleNode[];
  users: Person[];
  over: string | null;
  run: (fn: () => Promise<AdminState>) => void;
  startDrag: (e: React.DragEvent, d: Drag) => void;
  dropOn: (target: string | null) => (e: React.DragEvent) => void;
  dragOver: (key: string) => (e: React.DragEvent) => void;
  dragLeave: () => void;
};
const BoardContext = createContext<Ctx | null>(null);
const useBoard = () => useContext(BoardContext)!;

export function HierarchyBoard({ roles, users, isAdmin }: { roles: RoleNode[]; users: Person[]; isAdmin: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const ctx: Ctx = {
    roles,
    users,
    over,
    run: (fn) =>
      start(async () => {
        const res = await fn();
        setError(res.error ?? null);
        router.refresh();
      }),
    startDrag: (e, d) => {
      e.stopPropagation();
      e.dataTransfer.setData("application/json", JSON.stringify(d));
      e.dataTransfer.effectAllowed = "move";
    },
    dropOn: (target) => (e) => {
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      let d: Drag | null = null;
      try {
        d = JSON.parse(e.dataTransfer.getData("application/json")) as Drag;
      } catch {
        return;
      }
      if (!d) return;
      const drag = d;
      if (drag.kind === "user") ctx.run(() => moveUser(drag.id, target));
      else if (drag.id !== target) ctx.run(() => moveRole(drag.id, target));
    },
    dragOver: (key) => (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (over !== key) setOver(key);
    },
    dragLeave: () => setOver(null),
  };

  const top = roles.filter((r) => r.parentId === null || !roles.some((p) => p.id === r.parentId));
  const unassigned = users.filter((u) => !u.roleId || !roles.some((r) => r.id === u.roleId));

  return (
    <BoardContext.Provider value={ctx}>
      <div className="flex flex-wrap items-start gap-5">
        <section
          aria-label="Hierarchy"
          onDragOver={isAdmin ? ctx.dragOver("top") : undefined}
          onDragLeave={ctx.dragLeave}
          onDrop={isAdmin ? ctx.dropOn(null) : undefined}
          className={`flex min-w-0 flex-[999_1_620px] flex-col gap-3 rounded-xl border bg-white p-5 ${over === "top" ? "border-indigo-400 ring-4 ring-indigo-50" : "border-gray-200"}`}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Hierarchy</h2>
            {pending && <span className="text-xs text-gray-500">Saving…</span>}
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          {top.map((r) => <RoleCard key={r.id} role={r} depth={0} />)}
          {isAdmin && <AddRole parentId={null} label="+ Top-level role" />}
        </section>

        <aside
          aria-label="Not in hierarchy"
          onDragOver={isAdmin ? ctx.dragOver("pool") : undefined}
          onDragLeave={ctx.dragLeave}
          onDrop={isAdmin ? ctx.dropOn(null) : undefined}
          className={`flex max-w-[320px] flex-[1_1_260px] flex-col gap-2.5 rounded-xl border border-dashed bg-white p-5 ${over === "pool" ? "border-indigo-400" : "border-gray-300"}`}
        >
          <h2 className="text-base font-semibold">Not in hierarchy</h2>
          <p className="text-xs text-gray-500">These people only see their own records. Drag them onto a role.</p>
          {unassigned.map((u) => <PersonChip key={u.id} p={u} />)}
          {!unassigned.length && <p className="text-sm text-gray-500">Everyone is placed.</p>}
        </aside>
      </div>
    </BoardContext.Provider>
  );
}

function PersonChip({ p }: { p: Person }) {
  const { startDrag } = useBoard();
  return (
    <div
      draggable={p.movable}
      onDragStart={(e) => startDrag(e, { kind: "user", id: p.id })}
      title={p.email}
      className={`flex items-center gap-2 rounded-full border bg-white py-1 pr-3 pl-1 text-[13px] transition-all duration-150 ${p.movable ? "cursor-grab border-gray-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-sm active:cursor-grabbing" : "border-gray-100 text-gray-500"}`}
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-800">
        {p.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
      </span>
      {p.name}
      {p.isYou && <span className="text-gray-400">(you)</span>}
    </div>
  );
}

function RoleCard({ role, depth }: { role: RoleNode; depth: number }) {
  const { roles, users, over, run, startDrag, dropOn, dragOver, dragLeave } = useBoard();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const people = users.filter((u) => u.roleId === role.id);
  const kids = roles.filter((r) => r.parentId === role.id);
  const key = `role:${role.id}`;

  return (
    <div className={depth ? "ml-6 border-l-2 border-gray-100 pl-4" : ""}>
      <div
        draggable={role.editable && !renaming}
        onDragStart={(e) => startDrag(e, { kind: "role", id: role.id })}
        onDragOver={dragOver(key)}
        onDragLeave={dragLeave}
        onDrop={dropOn(role.id)}
        className={`animate-in flex flex-col gap-2.5 rounded-xl border p-3.5 transition-all duration-200 ${over === key ? "border-indigo-400 bg-indigo-50/50" : "border-gray-200 bg-[#fcfcfd]"} ${role.editable ? "cursor-grab" : ""}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {renaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(new FormData(e.currentTarget).get("name") ?? "");
                setRenaming(false);
                run(() => renameRole(role.id, name));
              }}
              className="flex gap-1.5"
            >
              <input name="name" defaultValue={role.name} autoFocus aria-label="Role name" className="h-8 rounded-md border border-gray-300 px-2 text-sm" />
              <button className="h-8 rounded-md bg-indigo-600 px-2.5 text-xs font-semibold text-white">Save</button>
            </form>
          ) : (
            <h3 className="text-sm font-semibold">{role.name}</h3>
          )}
          <span className="text-xs text-gray-500">{people.length} {people.length === 1 ? "person" : "people"}</span>
          <span className="flex-1" />
          {role.editable && !renaming && (
            <button onClick={() => setRenaming(true)} className="text-xs font-medium text-gray-600 hover:text-gray-900">Rename</button>
          )}
          {role.editable &&
            (confirmDelete ? (
              <button onClick={() => run(() => deleteRole(role.id))} className="text-xs font-semibold text-red-700">Confirm delete</button>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="text-xs font-medium text-gray-600 hover:text-red-700">Delete</button>
            ))}
        </div>
        <div className="flex min-h-9 flex-wrap gap-1.5">
          {people.map((p) => <PersonChip key={p.id} p={p} />)}
          {!people.length && <span className="self-center text-xs text-gray-400">Drop people here</span>}
        </div>
      </div>
      <div className="mt-2 flex flex-col gap-2">
        {kids.map((k) => <RoleCard key={k.id} role={k} depth={depth + 1} />)}
        {role.canAddChild && (
          <div className="ml-6">
            <AddRole parentId={role.id} label={`+ Role under ${role.name}`} />
          </div>
        )}
      </div>
    </div>
  );
}

function AddRole({ parentId, label }: { parentId: string | null; label: string }) {
  return (
    <ModalButton label={label} title="New role" width={420} className="self-start rounded-lg px-1 text-[13px] font-semibold text-indigo-600 hover:text-indigo-800">
      <AddRoleForm parentId={parentId} />
    </ModalButton>
  );
}

function AddRoleForm({ parentId }: { parentId: string | null }) {
  const { run, roles } = useBoard();
  const close = useModalClose();
  const parent = roles.find((r) => r.id === parentId);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name") ?? "");
        run(() => createRole(parentId, name));
        toast(`Role “${name}” added`);
        close();
      }}
      className="flex flex-col gap-3.5"
    >
      <p className="text-sm text-gray-600">{parent ? `Goes under ${parent.name}.` : "A new role at the top of the hierarchy."}</p>
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
        Role name
        <input name="name" required autoFocus placeholder="e.g. Sales" className="h-11 rounded-lg border border-gray-200 px-3 text-sm font-normal" />
      </label>
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={close} className="h-11 rounded-[10px] border border-gray-200 px-4 text-sm font-medium">Cancel</button>
        <button className="h-11 rounded-[10px] bg-indigo-600 px-4 text-sm font-semibold text-white">Add role</button>
      </div>
    </form>
  );
}
