import { db } from "@/lib/db";
import { ago } from "@/lib/format";
import { Card, Chip } from "@/components/ui";

const PROVIDERS = [
  { id: "google", name: "Gmail / Google Workspace", desc: "Emails and Google Calendar" },
  { id: "microsoft", name: "Outlook / Microsoft 365", desc: "Emails and Outlook calendar" },
  { id: "imap", name: "Other mailbox (IMAP)", desc: "Any provider, with an app password" },
];

export default async function EmailSettingsPage() {
  const connections = await db.mailboxConnection.findMany();
  return (
    <div className="flex max-w-[920px] flex-col gap-5">
      <Card title="Mailbox & calendar">
        <p className="text-sm text-gray-600">
          Connecting a mailbox logs emails with your contacts automatically and flags bounced addresses. The sync is the next build step;
          until then you can log emails by hand from any record&apos;s Activity panel.
        </p>
        {PROVIDERS.map((p) => {
          const conn = connections.find((c) => c.provider === p.id);
          return (
            <div key={p.id} className={`flex items-center gap-3.5 rounded-xl border p-4 ${conn ? "border-indigo-300 ring-4 ring-indigo-50" : "border-gray-200"}`}>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">{p.name}</div>
                <div className="text-[13px] text-gray-600">{conn ? `${conn.email} · last synced ${ago(conn.lastSyncedAt)}` : p.desc}</div>
              </div>
              {conn ? <Chip color="green">Connected</Chip> : <Chip>Coming next</Chip>}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
