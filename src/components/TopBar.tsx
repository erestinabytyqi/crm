import Link from "next/link";
import { Icon, ICONS } from "./ui";
import { NavLinks } from "./NavLinks";
import { logout } from "@/lib/auth-actions";
import { db } from "@/lib/db";
import { NotificationBell } from "./NotificationBell";

export async function TopBar({ userName, userId }: { userName: string; userId: string }) {
  const [notes, unread] = await Promise.all([
    db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.notification.count({ where: { userId, read: false } }),
  ]);
  return (
    <header className="border-b border-gray-200 bg-white">
      <div className="flex min-h-16 w-full flex-wrap items-center gap-x-7 gap-y-3 px-4 sm:px-6 lg:px-9">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-[15px] font-bold text-white">E</span>
          <span className="whitespace-nowrap text-base font-bold">Personal CRM</span>
        </Link>
        <NavLinks />
        <div className="flex items-center gap-2">
          <NotificationBell
            unread={unread}
            items={notes.map((n) => ({ id: n.id, message: n.message, href: n.href, read: n.read, when: n.createdAt.toISOString() }))}
          />
          <Link href="/settings" aria-label="Settings" className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-gray-200 bg-white text-gray-600 hover:bg-gray-50">
            <Icon d={ICONS.gear} />
          </Link>
          <Link href="/settings/security" className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-[13px] font-bold text-indigo-800" title={userName} aria-label={`Your security settings (${userName})`}>
            {userName.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("")}
          </Link>
          <form action={logout}>
            <button className="h-9 rounded-lg px-2.5 text-[13px] font-medium text-gray-600 hover:bg-gray-50">Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
