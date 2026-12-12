"use client";

import { useEffect, useState } from "react";

/** Show a short message in the corner: toast("Saved"). */
export function toast(message: string, tone: "success" | "error" = "success") {
  window.dispatchEvent(new CustomEvent("crm:toast", { detail: { message, tone } }));
}

type Item = { id: number; message: string; tone: "success" | "error" };

export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let n = 0;
    const onToast = (e: Event) => {
      const { message, tone } = (e as CustomEvent<{ message: string; tone: Item["tone"] }>).detail;
      const id = ++n;
      setItems((list) => [...list, { id, message, tone }]);
      setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 3200);
    };
    window.addEventListener("crm:toast", onToast);
    return () => window.removeEventListener("crm:toast", onToast);
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed right-5 bottom-5 z-50 flex flex-col gap-2">
      {items.map((i) => (
        <div
          key={i.id}
          className={`toast pointer-events-auto flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${i.tone === "error" ? "bg-red-700" : "bg-gray-900"}`}
        >
          <span className={`h-2 w-2 rounded-full ${i.tone === "error" ? "bg-red-200" : "bg-green-400"}`} />
          {i.message}
        </div>
      ))}
    </div>
  );
}
