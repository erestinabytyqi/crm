import Link from "next/link";
import type { ReactNode } from "react";

// Small, reusable building blocks that match the design (version 2).

const CHIP_COLORS = {
  blue: "bg-indigo-50 text-indigo-800",
  amber: "bg-amber-100 text-amber-800",
  sky: "bg-sky-100 text-sky-800",
  green: "bg-green-100 text-green-800",
  gray: "bg-gray-100 text-gray-600",
  red: "bg-red-100 text-red-800",
} as const;
export type ChipColor = keyof typeof CHIP_COLORS;

export function Chip({ children, color = "gray" }: { children: ReactNode; color?: ChipColor }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${CHIP_COLORS[color]}`}>
      {children}
    </span>
  );
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col gap-3.5 rounded-xl border border-gray-200 bg-white p-5 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="lift rounded-xl border border-gray-200 bg-white px-5 py-4">
      <div className="text-[13px] font-medium text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-gray-600">{sub}</div>}
    </div>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">{children}</div>;
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
    </header>
  );
}

export const btnPrimary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-indigo-600 px-[18px] text-sm font-semibold text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 hover:shadow-md hover:shadow-indigo-600/25 disabled:opacity-60";
export const btnSecondary =
  "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border border-gray-200 bg-white px-4 text-sm font-medium text-gray-900 hover:border-gray-300 hover:bg-gray-50";
export const inputCls =
  "h-11 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";

export function LinkButton({ href, children, primary = false, scroll }: { href: string; children: ReactNode; primary?: boolean; scroll?: boolean }) {
  return (
    <Link href={href} scroll={scroll} className={primary ? btnPrimary : btnSecondary}>
      {children}
    </Link>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-gray-500">{label}</div>
      <div className="mt-0.5 text-sm font-medium break-words">{children ?? "—"}</div>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  const ini = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  return (
    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-gray-100 text-xs font-semibold">{ini}</span>
  );
}

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5",
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6L6 18",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  mail: "M3 5h18v14H3zM3 7l9 6 9-6",
  phone: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2",
  note: "M5 3h10l4 4v14H5zM9 12h6M9 16h4",
  meeting: "M3 5h18v16H3zM3 10h18M8 3v4M16 3v4",
  inbox: "M21 12H8M12 7l-5 5 5 5M3 4v16",
  flag: "M5 21V4h11l-2 4 2 4H5",
};
