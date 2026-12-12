"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Sub-tabs of the AI campaigns area. */
export function MarketingTabs() {
  const path = usePathname();
  const tabs = [
    { label: "Campaigns", href: "/campaigns" },
    { label: "Contact & lead lists", href: "/lists" },
  ];
  return (
    <nav aria-label="Campaign sections" className="flex gap-6 border-b border-gray-200">
      {tabs.map((t) => {
        const active = path === t.href || path.startsWith(`${t.href}/`);
        return (
          <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined} className={`flex h-11 items-center border-b-2 px-0.5 text-sm ${active ? "border-indigo-600 font-semibold text-indigo-600" : "border-transparent font-medium text-gray-600 hover:text-gray-900"}`}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
