import { CalendarView } from "@/components/Calendar";
import { TrackRecord } from "@/components/OpenRecords";
import { PageHeader } from "@/components/ui";
import { loadEvents, resolveRecord } from "@/lib/calendar";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/permissions";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; new?: string }> }) {
  const sp = await searchParams;
  const access = await requireAccess();
  const view = sp.view === "month" ? "month" : "week";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : new Date().toISOString().slice(0, 10);

  // Load a little more than the visible range; the browser places events in local time.
  const [y, m, d] = date.split("-").map(Number);
  const from = view === "month" ? new Date(Date.UTC(y, m - 1, 1) - 8 * 86_400_000) : new Date(Date.UTC(y, m - 1, d) - 8 * 86_400_000);
  const to = view === "month" ? new Date(Date.UTC(y, m, 1) + 15 * 86_400_000) : new Date(Date.UTC(y, m - 1, d) + 9 * 86_400_000);

  const [events, mailbox, prefill] = await Promise.all([
    loadEvents(access, from, to),
    db.mailboxConnection.findUnique({ where: { userId: access.userId }, select: { email: true, calendarSyncedAt: true, calendarError: true } }),
    resolveRecord(access, sp.new),
  ]);

  return (
    <>
      <TrackRecord href="/calendar" label="Calendar" kind="App" />
      <PageHeader title="Calendar" subtitle="Meetings, calls and follow-ups. Drag to move, drag the bottom edge to change the length, click an empty slot to add one." />
      <CalendarView
        events={events}
        view={view}
        date={date}
        mailbox={{
          connected: Boolean(mailbox),
          email: mailbox?.email ?? null,
          calendarSyncedAt: mailbox?.calendarSyncedAt?.toISOString() ?? null,
          calendarError: mailbox?.calendarError ?? null,
        }}
        prefill={prefill ? { ref: `${prefill.kind}:${prefill.id}`, label: prefill.label, email: prefill.email } : null}
      />
    </>
  );
}
