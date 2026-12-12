"use client";

import Link from "next/link";
import { useState } from "react";
import { Modal } from "./Modal";
import { CommentThread, type FeedComment } from "./CommentThread";
import { ConfirmDelete } from "./ConfirmDelete";
import { deleteActivity } from "@/lib/comment-actions";
import { Chip, Icon, ICONS } from "./ui";

export type FeedItem = {
  id: string;
  type: "EMAIL" | "CALL" | "MEETING" | "NOTE";
  direction: "SENT" | "RECEIVED" | null;
  status: "SENT" | "OPENED" | "REPLIED" | "BOUNCED" | null;
  subject: string;
  description: string | null;
  body: string | null;
  meta: string;
  when: string;
  fullDate: string;
  from: string | null;
  to: string | null;
  links: { label: string; href: string }[];
  comments: FeedComment[];
};

type Props = {
  items: FeedItem[];
  /** e.g. /contacts/abc: where comments are posted from, and where tag notifications link to */
  recordHref: string;
  users: { id: string; name: string }[];
  currentUserId: string;
  /** Open this activity straight away (from a notification link). */
  initialOpenId?: string;
  /** Shows a Delete button on each opened activity (checked again on the server). */
  canDelete?: boolean;
};

const FILTERS = [
  { key: "ALL", label: "All" },
  { key: "EMAIL", label: "Emails" },
  { key: "CALL", label: "Calls" },
  { key: "MEETING", label: "Meetings" },
  { key: "NOTE", label: "Notes" },
];
const TYPE_LABEL = { EMAIL: "Email", CALL: "Call", MEETING: "Meeting", NOTE: "Note" };

function style(i: FeedItem) {
  if (i.status === "BOUNCED") return { icon: ICONS.flag, cls: "bg-red-100 text-red-800" };
  if (i.type === "EMAIL") return i.direction === "RECEIVED" ? { icon: ICONS.inbox, cls: "bg-green-100 text-green-700" } : { icon: ICONS.mail, cls: "bg-indigo-50 text-indigo-600" };
  if (i.type === "CALL") return { icon: ICONS.phone, cls: "bg-amber-100 text-amber-700" };
  if (i.type === "MEETING") return { icon: ICONS.meeting, cls: "bg-sky-100 text-sky-700" };
  return { icon: ICONS.note, cls: "bg-gray-100 text-gray-600" };
}

function StatusChips({ i }: { i: FeedItem }) {
  return (
    <>
      {i.status === "OPENED" && <Chip color="blue">Opened</Chip>}
      {i.status === "REPLIED" && <Chip color="green">Replied</Chip>}
      {i.status === "BOUNCED" && <Chip color="red">Bounced</Chip>}
      {i.direction === "RECEIVED" && <Chip color="green">Received</Chip>}
    </>
  );
}

/** The list of activities. Click one to open it in full. */
export function ActivityFeed({ items, recordHref, users, currentUserId, initialOpenId, canDelete = false }: Props) {
  const [filter, setFilter] = useState("ALL");
  const [openedId, setOpenedId] = useState<string | null>(initialOpenId && items.some((i) => i.id === initialOpenId) ? initialOpenId : null);
  const opened = items.find((i) => i.id === openedId) ?? null; // always the freshest data, e.g. after a new comment
  const shown = filter === "ALL" ? items : items.filter((i) => i.type === filter);
  const count = (k: string) => items.filter((i) => i.type === k).length;

  return (
    <div>
      <div className="flex flex-wrap gap-1" aria-label="Filter activity">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`h-8 rounded-md px-2.5 text-[13px] ${filter === f.key ? "bg-gray-100 font-semibold text-gray-900" : "font-medium text-gray-600 hover:bg-gray-50"}`}
          >
            {f.label}
            {f.key !== "ALL" && ` · ${count(f.key)}`}
          </button>
        ))}
      </div>
      <ul className="mt-2">
        {shown.map((i) => {
          const s = style(i);
          const text = i.body ?? i.description;
          return (
            <li key={i.id} className="animate-in border-t border-gray-100">
              <button
                onClick={() => setOpenedId(i.id)}
                className="group -mx-2 flex w-[calc(100%+16px)] gap-3 rounded-lg px-2 py-3.5 text-left hover:bg-gray-50"
                aria-label={`Open ${TYPE_LABEL[i.type].toLowerCase()}: ${i.subject}`}
              >
                <span className={`flex h-8 w-8 flex-none items-center justify-center rounded-full ${s.cls}`}>
                  <Icon d={s.icon} size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`text-sm font-semibold group-hover:text-indigo-700 ${i.status === "BOUNCED" ? "text-red-800" : ""}`}>{i.subject}</span>
                    <span className="whitespace-nowrap text-xs text-gray-500">{i.when}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-gray-500">{i.meta}</span>
                  {text && (
                    <span className="mt-2 line-clamp-2 block rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-[13px] leading-relaxed text-gray-700">{text}</span>
                  )}
                  <span className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusChips i={i} />
                    {i.comments.length > 0 && <Chip color="gray">{i.comments.length} {i.comments.length === 1 ? "comment" : "comments"}</Chip>}
                    <span className="text-xs font-semibold text-indigo-600 opacity-0 transition-opacity group-hover:opacity-100">Open →</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="border-t border-gray-100 py-6 text-center text-sm text-gray-500">No activity yet.</li>}
      </ul>

      {opened && (
        <Modal title={TYPE_LABEL[opened.type]} width={640} onClose={() => setOpenedId(null)}>
          <ActivityDetail i={opened} />
          {canDelete && (
            <div className="mt-3 flex justify-end">
              <ConfirmDelete
                action={deleteActivity.bind(null, opened.id, recordHref)}
                what={opened.subject}
                label="Delete activity"
                className="h-9 rounded-lg border border-gray-200 px-3 text-[13px] font-semibold text-gray-600 hover:border-red-200 hover:text-red-700"
                onDone={() => setOpenedId(null)}
              />
            </div>
          )}
          <div className="mt-4">
            <CommentThread activityId={opened.id} recordHref={recordHref} comments={opened.comments} users={users} currentUserId={currentUserId} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function ActivityDetail({ i }: { i: FeedItem }) {
  const s = style(i);
  const text = i.body ?? i.description;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${s.cls}`}>
          <Icon d={s.icon} size={18} />
        </span>
        <div className="min-w-0">
          <h3 className={`text-lg font-bold ${i.status === "BOUNCED" ? "text-red-800" : ""}`}>{i.subject}</h3>
          <p className="text-sm text-gray-500">{i.fullDate}</p>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-gray-500">Details</dt>
        <dd>{i.meta || "—"}</dd>
        {i.from && (<><dt className="text-gray-500">From</dt><dd>{i.from}</dd></>)}
        {i.to && (<><dt className="text-gray-500">To</dt><dd>{i.to}</dd></>)}
      </dl>
      <div className="flex flex-wrap gap-2"><StatusChips i={i} /></div>
      {text ? (
        <div className="whitespace-pre-line rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm leading-relaxed text-gray-800">{text}</div>
      ) : (
        <p className="text-sm text-gray-500">No description.</p>
      )}
      {i.description && i.body && (
        <div>
          <div className="mb-1 text-xs font-semibold text-gray-500">Note</div>
          <p className="text-sm text-gray-700">{i.description}</p>
        </div>
      )}
      {i.links.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-gray-100 pt-4">
          <div className="text-xs font-semibold text-gray-500">Linked to</div>
          {i.links.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm font-medium text-indigo-600 hover:text-indigo-800">{l.label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}
