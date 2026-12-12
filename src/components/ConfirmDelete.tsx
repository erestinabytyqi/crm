"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Modal } from "./Modal";
import { toast } from "./Toast";

export type DeleteResult = { error?: string; count?: number } | void;

/** Asks "are you sure?" in a pop-up, then runs the delete. */
function ConfirmBox({ title, message, confirmLabel, onConfirm, onClose }: { title: string; message: string; confirmLabel: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const [pending, start] = useTransition();
  return (
    <Modal title={title} width={440} onClose={onClose}>
      <p className="text-sm text-gray-700">{message}</p>
      <p className="mt-1 text-sm font-semibold text-red-700">This can&apos;t be undone.</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <button type="button" onClick={onClose} className="h-10 rounded-[10px] border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(onConfirm)}
          className="h-10 rounded-[10px] bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
        >
          {pending ? "Deleting…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** A Delete button with a confirmation pop-up. `action` is a bound server action. */
export function ConfirmDelete({
  action,
  what,
  label = "Delete",
  className = "h-10 rounded-[10px] border border-gray-200 bg-white px-4 text-sm font-semibold text-gray-700 hover:border-red-200 hover:text-red-700",
  onDone,
  message,
}: {
  action: () => Promise<DeleteResult>;
  what: string;
  message?: string;
  label?: string;
  className?: string;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      {open && (
        <ConfirmBox
          title={`${label} “${what}”?`}
          message={message ?? `“${what}” will be deleted for everyone.`}
          confirmLabel={label}
          onClose={() => setOpen(false)}
          onConfirm={async () => {
            const res = await action(); // may redirect away
            if (res && res.error) {
              toast(res.error, "error");
              return;
            }
            setOpen(false);
            toast(label === "Disconnect" ? "Disconnected" : "Deleted");
            onDone?.();
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/**
 * Bulk delete for a table: the row checkboxes (rendered by DataTable with form="bulk-…")
 * are counted here, and the selected ids are deleted in one go.
 */
export function BulkDelete({ formId, noun, action }: { formId: string; noun: string; action: (ids: string[]) => Promise<DeleteResult> }) {
  const router = useRouter();
  const [ids, setIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[data-bulk="${formId}"]`)];
    const sync = () => setIds(boxes().filter((b) => b.checked).map((b) => b.value));
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement;
      if (t.dataset.bulkAll === formId) boxes().forEach((b) => (b.checked = t.checked));
      if (t.dataset.bulk === formId || t.dataset.bulkAll === formId) sync();
    };
    document.addEventListener("change", onChange);
    sync();
    return () => document.removeEventListener("change", onChange);
  }, [formId]);

  const clear = () => {
    document.querySelectorAll<HTMLInputElement>(`input[data-bulk="${formId}"], input[data-bulk-all="${formId}"]`).forEach((b) => (b.checked = false));
    setIds([]);
  };

  if (!ids.length) return null;
  const n = ids.length;
  const plural = `${n} ${n === 1 ? noun : `${noun}s`}`;
  return (
    <div className="animate-in sticky top-2 z-20 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 shadow-sm">
      <strong className="text-sm text-indigo-900">{plural} selected</strong>
      <button type="button" onClick={clear} className="text-[13px] font-medium text-indigo-700 hover:text-indigo-900">
        Clear
      </button>
      <span className="flex-1" />
      <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-lg bg-red-700 px-3.5 text-[13px] font-semibold text-white hover:bg-red-800">
        Delete selected
      </button>
      {open && (
        <ConfirmBox
          title={`Delete ${plural}?`}
          message={`The ${plural} you selected will be deleted for everyone, together with their activity.`}
          confirmLabel={`Delete ${n}`}
          onClose={() => setOpen(false)}
          onConfirm={async () => {
            const res = await action(ids);
            if (res && res.error) {
              toast(res.error, "error");
              return;
            }
            setOpen(false);
            clear();
            toast(`Deleted ${res && res.count !== undefined ? res.count : n}`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
