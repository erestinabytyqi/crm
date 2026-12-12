"use client";

import { useRouter } from "next/navigation";

export function ViewPicker({ slug, views, current, allLabel }: { slug: string; views: { id: string; name: string }[]; current?: string; allLabel: string }) {
  const router = useRouter();
  return (
    <label className="relative">
      <span className="sr-only">List view</span>
      <select
        value={current ?? ""}
        onChange={(e) => router.push(e.target.value ? `/${slug}?view=${e.target.value}` : `/${slug}`)}
        className="h-10 rounded-[10px] border border-gray-200 bg-white pr-8 pl-3 text-sm font-semibold"
      >
        <option value="">{allLabel}</option>
        {views.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </select>
    </label>
  );
}
