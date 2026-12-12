"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { label: "Account", href: "/settings" },
  { label: "Email & calendar", href: "/settings/email" },
  { label: "Objects & fields", href: "/settings/fields" },
  { label: "Page layouts", href: "/settings/layouts" },
  { label: "Campaign types", href: "/settings/campaign-types" },
  { label: "Users", href: "/settings/users" },
  { label: "Hierarchy", href: "/settings/hierarchy" },
  { label: "Permission sets", href: "/settings/permissions" },
  { label: "Security", href: "/settings/security" },
];

export function SettingsTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-6 overflow-x-auto border-b border-gray-200">
      {TABS.map((t) => {
        const active = path === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={`flex h-11 items-center whitespace-nowrap border-b-2 px-0.5 text-sm ${active ? "border-indigo-600 font-semibold text-indigo-600" : "border-transparent font-medium text-gray-600"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
