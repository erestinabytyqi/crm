import Link from "next/link";
import type { ReactNode } from "react";
import type { ObjectKey, Prisma } from "@prisma/client";
import { Chip, type ChipColor } from "@/components/ui";
import { ago, date, fullName, label, money } from "./format";

/**
 * The object registry.
 * One place that describes Leads, Accounts, Contacts and Opportunities:
 * their fields, list columns, search and status tabs. The generic list,
 * detail and form pages read from here, so adding a field means editing
 * this file (standard fields) or Settings › Objects & fields (custom fields).
 */

export type FieldType = "text" | "longtext" | "number" | "currency" | "date" | "select" | "email" | "phone" | "url" | "checkbox" | "account" | "owner";

export type FieldSpec = {
  key: string;
  label: string;
  type: FieldType;
  options?: string[]; // enum values for "select"
  required?: boolean;
  header?: boolean; // shown in the record header
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export type Column = { key: string; label: string; width: number; render: (row: Row) => ReactNode };

export type ObjectConfig = {
  slug: string;
  key: ObjectKey;
  model: "lead" | "account" | "contact" | "opportunity";
  label: string;
  singular: string;
  subtitle: string;
  searchPlaceholder: string;
  search: string[]; // fields to search, dotted for relations ("account.name")
  fields: FieldSpec[];
  columns: Column[];
  status?: { field: string; values: string[]; defaultExclude?: string[] };
  include?: Prisma.LeadInclude | Prisma.AccountInclude | Prisma.ContactInclude | Prisma.OpportunityInclude;
  orderBy: Row;
  title: (row: Row) => string;
};

const STATUS_COLOR: Record<string, ChipColor> = {
  NEW: "blue", WORKING: "amber", NURTURING: "sky", QUALIFIED: "green", DISQUALIFIED: "gray", CONVERTED: "green",
  PROSPECT: "blue", CUSTOMER: "green", FORMER: "gray",
  QUALIFICATION: "gray", CONTACTED: "amber", PROPOSAL: "sky", NEGOTIATION: "blue", WON: "green", LOST: "gray",
  VALID: "green", BOUNCED: "red",
  DRAFT: "gray", SCHEDULED: "sky", ACTIVE: "green", PAUSED: "amber", COMPLETED: "blue",
};
export function StatusChip({ value }: { value: string }) {
  const text = value === "PROPOSAL" ? "Proposal sent" : label(value);
  return <Chip color={STATUS_COLOR[value] ?? "gray"}>{text}</Chip>;
}

const nameLink = (href: string, text: string, sub?: string | null) => (
  <div>
    <Link href={href} className="font-semibold text-gray-900 hover:text-indigo-700">{text}</Link>
    {sub && <div className="text-xs text-gray-500">{sub}</div>}
  </div>
);
const muted = (v: ReactNode) => <span className="text-gray-500">{v}</span>;

export const OBJECTS: Record<string, ObjectConfig> = {
  leads: {
    slug: "leads",
    key: "LEAD",
    model: "lead",
    label: "Leads",
    singular: "Lead",
    subtitle: "People who might need your services. Convert a lead to create an account, contact and opportunity.",
    searchPlaceholder: "Search leads by name, company, email…",
    search: ["firstName", "lastName", "company", "email"],
    status: { field: "status", values: ["NEW", "WORKING", "NURTURING", "QUALIFIED", "DISQUALIFIED"], defaultExclude: ["CONVERTED"] },
    orderBy: { createdAt: "desc" },
    title: (r) => fullName(r as { firstName: string; lastName: string }),
    fields: [
      { key: "firstName", label: "First name", type: "text", required: true },
      { key: "lastName", label: "Last name", type: "text", required: true },
      { key: "company", label: "Company", type: "text", header: true },
      { key: "title", label: "Title", type: "text", header: true },
      { key: "email", label: "Email", type: "email", header: true },
      { key: "phone", label: "Phone", type: "phone", header: true },
      { key: "source", label: "Source", type: "text", header: true },
      { key: "interestedIn", label: "Interested in", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["NEW", "WORKING", "NURTURING", "QUALIFIED", "DISQUALIFIED"] },
      { key: "score", label: "Lead score", type: "number", header: true },
      { key: "ownerId", label: "Owner", type: "owner", header: true },
      { key: "description", label: "Description", type: "longtext" },
    ],
    columns: [
      { key: "name", label: "Lead", width: 26, render: (r) => nameLink(`/leads/${r.id}`, fullName(r as never), [r.title, r.company].filter(Boolean).join(", ")) },
      { key: "interestedIn", label: "Interested in", width: 16, render: (r) => r.interestedIn ?? "—" },
      { key: "source", label: "Source", width: 14, render: (r) => muted(r.source ?? "—") },
      { key: "score", label: "Score", width: 12, render: (r) => <ScoreBar value={r.score} /> },
      { key: "status", label: "Status", width: 14, render: (r) => <StatusChip value={r.status} /> },
      { key: "updatedAt", label: "Last touch", width: 18, render: (r) => muted(ago(r.updatedAt)) },
    ],
  },

  accounts: {
    slug: "accounts",
    key: "ACCOUNT",
    model: "account",
    label: "Accounts",
    singular: "Account",
    subtitle: "Companies you work with or are in talks with.",
    searchPlaceholder: "Search accounts by name, industry, city…",
    search: ["name", "industry", "city"],
    status: { field: "type", values: ["PROSPECT", "CUSTOMER", "FORMER"] },
    include: { _count: { select: { contacts: true } }, opportunities: { where: { stage: { notIn: ["WON", "LOST"] } }, select: { amount: true } } },
    orderBy: { updatedAt: "desc" },
    title: (r) => r.name,
    fields: [
      { key: "name", label: "Account name", type: "text", required: true },
      { key: "type", label: "Type", type: "select", options: ["PROSPECT", "CUSTOMER", "FORMER"] },
      { key: "industry", label: "Industry", type: "text", header: true },
      { key: "city", label: "City", type: "text", header: true },
      { key: "country", label: "Country", type: "text" },
      { key: "website", label: "Website", type: "url", header: true },
      { key: "phone", label: "Phone", type: "phone", header: true },
      { key: "employees", label: "Employees", type: "number", header: true },
      { key: "source", label: "Source", type: "text", header: true },
      { key: "ownerId", label: "Owner", type: "owner", header: true },
      { key: "description", label: "Description", type: "longtext" },
    ],
    columns: [
      { key: "name", label: "Account", width: 30, render: (r) => nameLink(`/accounts/${r.id}`, r.name, [r.city, r.country].filter(Boolean).join(", ")) },
      { key: "industry", label: "Industry", width: 18, render: (r) => r.industry ?? "—" },
      {
        key: "open", label: "Open opportunities", width: 20,
        render: (r) => {
          const list = (r.opportunities ?? []) as { amount: unknown }[];
          return list.length ? `${list.length} · ${money(list.reduce((s, o) => s + Number(o.amount), 0))}` : muted("None");
        },
      },
      { key: "updatedAt", label: "Last activity", width: 16, render: (r) => muted(ago(r.updatedAt)) },
      { key: "type", label: "Type", width: 16, render: (r) => <StatusChip value={r.type} /> },
    ],
  },

  contacts: {
    slug: "contacts",
    key: "CONTACT",
    model: "contact",
    label: "Contacts",
    singular: "Contact",
    subtitle: "The people at your accounts you talk to.",
    searchPlaceholder: "Search contacts by name, email, account…",
    search: ["firstName", "lastName", "email", "account.name"],
    status: { field: "emailStatus", values: ["VALID", "BOUNCED"] },
    include: { account: { select: { id: true, name: true } } },
    orderBy: { updatedAt: "desc" },
    title: (r) => fullName(r as never),
    fields: [
      { key: "firstName", label: "First name", type: "text", required: true },
      { key: "lastName", label: "Last name", type: "text", required: true },
      { key: "accountId", label: "Account", type: "account", header: true },
      { key: "title", label: "Title", type: "text", header: true },
      { key: "email", label: "Email", type: "email", header: true },
      { key: "phone", label: "Phone", type: "phone", header: true },
      { key: "language", label: "Language", type: "text" },
      { key: "ownerId", label: "Owner", type: "owner", header: true },
      { key: "emailOptIn", label: "Email opt-in", type: "checkbox" },
    ],
    columns: [
      { key: "name", label: "Name", width: 26, render: (r) => nameLink(`/contacts/${r.id}`, fullName(r as never), r.title) },
      { key: "account", label: "Account", width: 20, render: (r) => (r.account ? <Link href={`/accounts/${r.account.id}`} className="text-indigo-600">{r.account.name}</Link> : "—") },
      { key: "emailStatus", label: "Email status", width: 16, render: (r) => <StatusChip value={r.emailStatus} /> },
      { key: "lastContactedAt", label: "Last contacted", width: 19, render: (r) => muted(ago(r.lastContactedAt)) },
      { key: "lastRepliedAt", label: "Last reply", width: 19, render: (r) => (r.lastRepliedAt ? <span className="font-medium text-green-700">{ago(r.lastRepliedAt)}</span> : muted("Never")) },
    ],
  },

  opportunities: {
    slug: "opportunities",
    key: "OPPORTUNITY",
    model: "opportunity",
    label: "Opportunities",
    singular: "Opportunity",
    subtitle: "Deals you're working on with accounts, from first talk to signed.",
    searchPlaceholder: "Search opportunities by name or account…",
    search: ["name", "service", "account.name"],
    status: { field: "stage", values: ["QUALIFICATION", "CONTACTED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"] },
    include: { account: { select: { id: true, name: true } } },
    orderBy: { closeDate: "asc" },
    title: (r) => r.name,
    fields: [
      { key: "name", label: "Opportunity name", type: "text", required: true },
      { key: "accountId", label: "Account", type: "account", header: true },
      { key: "stage", label: "Stage", type: "select", options: ["QUALIFICATION", "CONTACTED", "PROPOSAL", "NEGOTIATION", "WON", "LOST"] },
      { key: "amount", label: "Amount", type: "currency", header: true },
      { key: "probability", label: "Probability (%)", type: "number", header: true },
      { key: "closeDate", label: "Close date", type: "date", header: true },
      { key: "service", label: "Service", type: "text", header: true },
      { key: "nextStep", label: "Next step", type: "text", header: true },
      { key: "ownerId", label: "Owner", type: "owner", header: true },
      { key: "description", label: "Description", type: "longtext" },
    ],
    columns: [
      { key: "name", label: "Opportunity", width: 26, render: (r) => nameLink(`/opportunities/${r.id}`, r.name, r.service) },
      { key: "account", label: "Account", width: 20, render: (r) => (r.account ? <Link href={`/accounts/${r.account.id}`} className="text-indigo-600">{r.account.name}</Link> : "—") },
      { key: "stage", label: "Stage", width: 16, render: (r) => <StatusChip value={r.stage} /> },
      { key: "amount", label: "Amount", width: 13, render: (r) => <strong>{money(r.amount)}</strong> },
      { key: "probability", label: "Probability", width: 12, render: (r) => muted(`${r.probability}%`) },
      { key: "closeDate", label: "Close date", width: 13, render: (r) => muted(date(r.closeDate)) },
    ],
  },
};

export function getObject(slug: string): ObjectConfig | undefined {
  return OBJECTS[slug];
}

export const SLUG_BY_KEY: Record<ObjectKey, string> = {
  LEAD: "leads", ACCOUNT: "accounts", CONTACT: "contacts", OPPORTUNITY: "opportunities", CAMPAIGN: "campaigns",
};

function ScoreBar({ value }: { value: number }) {
  const color = value >= 75 ? "bg-green-600 text-green-700" : value >= 50 ? "bg-amber-600 text-amber-700" : "bg-gray-400 text-gray-500";
  const [bar, text] = color.split(" ");
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-12 rounded bg-gray-100">
        <div className={`h-1.5 rounded ${bar}`} style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <span className={`text-[13px] font-semibold ${text}`}>{value}</span>
    </div>
  );
}
