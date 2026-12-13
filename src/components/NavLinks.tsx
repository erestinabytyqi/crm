"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { label: "Dashboard", href: "/" },
  { label: "Leads", href: "/leads" },
  { label: "Accounts", href: "/accounts" },
  { label: "Contacts", href: "/contacts" },
  { label: "Opportunities", href: "/opportunities", also: ["/pipeline"] },
  { label: "AI campaigns", href: "/campaigns", also: ["/lists"] },
  { label: "Calendar", href: "/calendar" },
  { label: "Reports", href: "/reports", also: ["/dashboards"] },
];

export function NavLinks() {
  const path = usePathname();
  const isActive = (href: string, also: string[] = []) =>
    href === "/" ? path === "/" : [href, ...also].some((h) => path === h || path.startsWith(`${h}/`));

  return (
    <nav aria-label="Main" className="flex min-w-0 flex-[1_1_480px] gap-[22px] overflow-x-auto">
      {NAV.map((n) => {
        const active = isActive(n.href, n.also);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={`flex h-[62px] items-center whitespace-nowrap border-b-2 px-1 text-sm ${
              active ? "border-indigo-600 font-semibold text-indigo-600" : "border-transparent font-medium text-gray-600 hover:text-gray-900"
            }`}
          >
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
}
