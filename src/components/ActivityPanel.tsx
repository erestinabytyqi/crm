import Link from "next/link";
import { myMailbox } from "@/lib/queries";
import { ago } from "@/lib/format";
import { SyncButton } from "./MailForms";
import { ActivityFeed, type FeedItem } from "./ActivityFeed";
import { LogActivityForm } from "./LogActivityForm";

type Props = {
  slug: string;
  recordId: string;
  items: FeedItem[];
  total: number;
  canLog: boolean;
  users: { id: string; name: string }[];
  currentUserId: string;
  openActivityId?: string;
};

export async function ActivityPanel({ slug, recordId, items, total, canLog, users, currentUserId, openActivityId }: Props) {
  const mailbox = await myMailbox(currentUserId);
  return (
    <section aria-label="Activity" className="flex flex-col gap-3.5 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-base font-semibold">Activity</h2>
      {mailbox ? (
        <div className="flex items-center gap-2.5 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-[13px] text-green-800">
          <span className="h-2 w-2 rounded-full bg-green-600" />
          <span className="flex-1">
            <strong>{mailbox.email}</strong>
            <span className="text-green-700"> · {mailbox.lastSyncedAt ? `synced ${ago(mailbox.lastSyncedAt)}` : "not synced yet"}</span>
          </span>
          <SyncButton className="font-semibold text-green-800 hover:text-green-950 disabled:opacity-60" />
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700">
          <span className="h-2 w-2 rounded-full bg-gray-400" />
          <strong className="flex-1">Mailbox not connected</strong>
          <Link href="/settings/email" className="font-semibold text-indigo-600">Connect</Link>
        </div>
      )}
      {canLog && <LogActivityForm slug={slug} recordId={recordId} />}
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">{total > items.length ? `Latest ${items.length} of ${total}` : `${total} ${total === 1 ? "activity" : "activities"}`}</span>
        {total > 0 && (
          <Link href={`/${slug}/${recordId}/activity`} className="text-[13px] font-semibold text-indigo-600 hover:text-indigo-800">
            View all activity →
          </Link>
        )}
      </div>
      <ActivityFeed items={items} recordHref={`/${slug}/${recordId}`} users={users} currentUserId={currentUserId} initialOpenId={openActivityId} canDelete={canLog} />
    </section>
  );
}
