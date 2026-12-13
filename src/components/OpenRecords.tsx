"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * The second row of tabs ("Open records").
 * Every record you open is remembered in this browser (localStorage)
 * until you close its tab.
 */

type OpenRecord = { href: string; label: string; kind: string };
const KEY = "crm.openRecords";
const EVENT = "crm:open-records";
const MAX = 12;

function read(): OpenRecord[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as OpenRecord[];
  } catch {
    return [];
  }
}
function write(list: OpenRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: tabs just won't persist */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Put this on a page or record to add it to the open tabs row. */
export function TrackRecord(rec: OpenRecord) {
  useEffect(() => {
    const list = read();
    const i = list.findIndex((r) => r.href === rec.href);
    if (i >= 0) {
      // Already open: keep its place in the row, just refresh the name.
      if (list[i].label === rec.label && list[i].kind === rec.kind) return;
      list[i] = rec;
      write(list);
    } else {
      // New: add at the end (the oldest tab makes room once there are 10).
      write([...list, rec].slice(-MAX));
    }
  }, [rec.href, rec.label, rec.kind]);
  return null;
}

export function OpenRecordsBar() {
  const [list, setList] = useState<OpenRecord[]>([]);
  const path = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  // Record tabs match on the path; list-view tabs (with ?view=…) match on path + view.
  const view = search.get("view");
  // A page tab (e.g. /contacts) is active unless a saved-view tab of the same page is the one open.
  const isActive = (href: string) =>
    href.includes("?") ? href === `${path}?view=${view}` : href === path && !(view && list.some((r) => r.href === `${path}?view=${view}`));

  useEffect(() => {
    const sync = () => setList(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (!list.length) return null;

  const close = (href: string) => {
    const next = read().filter((r) => r.href !== href);
    write(next);
    if (isActive(href)) router.push(next.at(-1)?.href ?? "/");
  };

  return (
    <div className="border-b border-gray-200 bg-[#f1f2f5]">
      <div className="flex w-full items-end gap-1 overflow-x-auto px-4 pt-2 sm:px-6 lg:px-9" aria-label="Open tabs">
        <span className="whitespace-nowrap pr-3 pb-3 text-xs font-semibold text-gray-500">Open tabs</span>
        {list.map((r) => {
          const active = isActive(r.href);
          return (
            <div
              key={r.href}
              className={`animate-in flex h-10 items-center gap-1 rounded-t-lg pr-1.5 pl-3 transition-colors ${
                active ? "-mb-px border border-gray-200 border-b-white bg-white font-semibold text-gray-900" : "border border-transparent font-medium text-gray-600"
              }`}
            >
              <Link href={r.href} aria-current={active ? "page" : undefined} className="flex items-center gap-2 whitespace-nowrap text-[13px]">
                <span className="text-[11px] uppercase tracking-wide text-gray-400">{r.kind}</span>
                {r.label}
              </Link>
              <button onClick={() => close(r.href)} aria-label={`Close ${r.label}`} className="flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100">
                ×
              </button>
            </div>
          );
        })}
        <button onClick={() => write([])} className="mb-1 ml-2 h-8 whitespace-nowrap px-2.5 text-xs font-medium text-gray-600 hover:text-gray-900">
          Close all
        </button>
      </div>
    </div>
  );
}
