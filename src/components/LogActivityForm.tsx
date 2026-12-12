"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { logActivity, type ActionState } from "@/lib/actions";
import { toast } from "./Toast";

const TYPES = [
  { value: "EMAIL", label: "Email" },
  { value: "CALL", label: "Call" },
  { value: "MEETING", label: "Meeting" },
  { value: "NOTE", label: "Note" },
] as const;

export function LogActivityForm({ slug, recordId }: { slug: string; recordId: string }) {
  const [type, setType] = useState<string>("EMAIL");
  const [state, action, pending] = useActionState<ActionState, FormData>(logActivity, {});
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      toast("Activity logged");
    }
  }, [state]);

  return (
    <form ref={formRef} action={action} aria-label="Log an activity" className="flex flex-col gap-2.5 rounded-[10px] border border-gray-200 bg-[#fcfcfd] p-3.5">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="recordId" value={recordId} />
      <input type="hidden" name="type" value={type} />
      <div className="flex flex-wrap gap-1.5">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            aria-pressed={type === t.value}
            className={`h-9 rounded-lg border px-3 text-[13px] ${
              type === t.value ? "border-indigo-200 bg-indigo-50 font-semibold text-indigo-800" : "border-gray-200 bg-white font-medium text-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
        {type === "EMAIL" && (
          <select name="direction" aria-label="Direction" className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-[13px]">
            <option value="SENT">I sent it</option>
            <option value="RECEIVED">They sent it</option>
          </select>
        )}
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
        Subject
        <input name="subject" required placeholder="e.g. Sent updated quote" className="h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm font-normal" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-gray-700">
        Description
        <textarea name="description" rows={3} placeholder="What was said or sent, next steps…" className="resize-y rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm font-normal" />
      </label>
      <div className="flex items-center gap-2">
        {state.error && <p className="text-[13px] text-red-700">{state.error}</p>}
        <span className="flex-1" />
        <button disabled={pending} className="h-10 rounded-[10px] bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? "Saving…" : "Log activity"}
        </button>
      </div>
    </form>
  );
}
