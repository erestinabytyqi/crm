"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/comment-actions";
import { ago } from "@/lib/format";

type Note = { id: string; message: string; href: string; read: boolean; when: string };

/** The bell in the top bar: who tagged you, newest first. */
export function NotificationBell({ unread, items }: { unread: number; items: Note[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = async (n: Note) => {
    setOpen(false);
    if (!n.read) await markNotificationRead(n.id);
    router.push(n.href);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
        className="relative flex h-11 w-11 items-center justify-center rounded-[10px] border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
          <path d="M10 21h4" />
        </svg>
        {unread > 0 && (
          <span className="animate-in absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="animate-in absolute right-0 z-40 mt-2 w-[min(380px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && (
              <button
                onClick={async () => {
                  await markAllNotificationsRead();
                  router.refresh();
                }}
                className="text-xs font-semibold text-indigo-600"
              >
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {items.map((n) => (
              <li key={n.id}>
                <button onClick={() => go(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-gray-50 ${n.read ? "" : "bg-indigo-50/50"}`}>
                  <span className={`mt-1.5 h-2 w-2 flex-none rounded-full ${n.read ? "bg-transparent" : "bg-indigo-600"}`} />
                  <span className="min-w-0">
                    <span className="block text-[13px] text-gray-800">{n.message}</span>
                    <span className="mt-0.5 block text-[11px] text-gray-500">{ago(n.when)}</span>
                  </span>
                </button>
              </li>
            ))}
            {!items.length && <li className="px-4 py-8 text-center text-sm text-gray-500">Nothing yet. When someone tags you in a comment, it shows up here.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
