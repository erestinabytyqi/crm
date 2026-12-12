"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { CalEvent } from "@/lib/calendar";
import { deleteEvent, moveEvent, saveEvent, searchRecords, syncMyCalendar } from "@/lib/calendar-actions";
import { Modal, useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

// ---------- Date helpers (all in the viewer's local time) ----------

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromYmd = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const monday = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const timeText = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const localInput = (d: Date) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** All-day events are stored at UTC midnight; show them on that calendar date. */
const allDayDate = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const TYPE_STYLE: Record<string, string> = {
  MEETING: "border-indigo-500 bg-indigo-50 text-indigo-950",
  CALL: "border-emerald-600 bg-emerald-50 text-emerald-950",
  EMAIL: "border-sky-600 bg-sky-50 text-sky-950",
  NOTE: "border-amber-500 bg-amber-50 text-amber-950",
};
const TYPE_LABEL: Record<string, string> = { MEETING: "Meeting", CALL: "Call", EMAIL: "Email", NOTE: "Follow-up" };

const HOUR = 48; // px per hour in the week view
const SNAP = 15; // minutes

type Mailbox = { connected: boolean; email: string | null; calendarSyncedAt: string | null; calendarError: string | null };
type Prefill = { ref: string; label: string; email: string | null } | null;
type Draft = { event: CalEvent | null; start: Date; end: Date; allDay: boolean };

// ---------- Event form ----------

function RecordPicker({ value, onChange }: { value: { ref: string; label: string } | null; onChange: (v: { ref: string; label: string; email: string | null } | null) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ ref: string; label: string; sub: string; email: string | null }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => setResults(await searchRecords(q)), 250);
    return () => clearTimeout(t);
  }, [q]);
  if (value)
    return (
      <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm">
        <span className="flex-1 font-medium text-indigo-900">{value.label}</span>
        <button type="button" onClick={() => onChange(null)} className="text-[13px] font-semibold text-indigo-700">Change</button>
      </div>
    );
  return (
    <div className="relative">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a contact, lead, account or opportunity…" className={`${inputCls} font-normal`} aria-label="Link to a record" />
      {results.length > 0 && (
        <ul className="absolute left-0 right-0 z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg" role="listbox">
          {results.map((r) => (
            <li key={r.ref}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => {
                  onChange(r);
                  setQ("");
                  setResults([]);
                }}
                className="flex w-full flex-col rounded-md px-3 py-1.5 text-left hover:bg-gray-50"
              >
                <span className="text-sm font-medium">{r.label}</span>
                <span className="text-xs text-gray-500">{r.sub}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EventForm({ draft, mailbox, prefill, onDone }: { draft: Draft; mailbox: Mailbox; prefill: Prefill; onDone: () => void }) {
  const e = draft.event;
  const close = useModalClose();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState(e?.title ?? "");
  const [type, setType] = useState(e?.type ?? "MEETING");
  const [allDay, setAllDay] = useState(draft.allDay);
  const [startText, setStartText] = useState(draft.allDay ? ymd(draft.start) : localInput(draft.start));
  const [endText, setEndText] = useState(draft.allDay ? ymd(addDays(draft.end, -1) < draft.start ? draft.start : addDays(draft.end, -1)) : localInput(draft.end));
  const [location, setLocation] = useState(e?.location ?? "");
  const [description, setDescription] = useState(e?.description ?? "");
  const [record, setRecord] = useState<{ ref: string; label: string } | null>(e?.record ?? (prefill ? { ref: prefill.ref, label: prefill.label } : null));
  const [attendees, setAttendees] = useState((e?.attendees ?? []).map((a) => a.email).join(", ") || (!e && prefill?.email ? prefill.email : ""));
  const [invite, setInvite] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const readOnly = Boolean(e && !e.editable);

  const toIso = (text: string, isEnd: boolean) => {
    if (allDay) {
      const d = fromYmd(text.slice(0, 10));
      const day = isEnd ? addDays(d, 1) : d;
      return new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())).toISOString();
    }
    return new Date(text).toISOString();
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const emails = attendees.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
      const res = await saveEvent({
        id: e?.id,
        title,
        type,
        startsAt: toIso(startText, false),
        endsAt: toIso(endText, true),
        allDay,
        location,
        description,
        record: record?.ref ?? null,
        attendees: emails,
        sendInvites: invite,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      toast(res.message ?? "Saved");
      onDone();
      close();
    });

  const remove = (notify: boolean) =>
    start(async () => {
      const res = await deleteEvent(e!.id, notify);
      if (res.error) {
        setError(res.error);
        return;
      }
      toast(res.message ?? "Deleted");
      onDone();
      close();
    });

  const lbl = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";
  const hasAttendees = attendees.trim().length > 0;

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!readOnly) submit();
      }}
      className="flex flex-col gap-3.5"
    >
      {readOnly && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          {e?.recurring ? "This is a repeating event from your Spacemail calendar. Change it in Spacemail." : "This event belongs to someone else."}
        </p>
      )}
      <label className={lbl}>
        Title
        <input value={title} onChange={(x) => setTitle(x.target.value)} required autoFocus={!e} disabled={readOnly} placeholder="e.g. Website kickoff with Nova Dental" className={`${inputCls} font-normal`} />
      </label>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
        {Object.entries(TYPE_LABEL).map(([k, v]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={type === k}
            disabled={readOnly}
            onClick={() => setType(k as typeof type)}
            className={`h-8 rounded-full border px-3 text-[13px] font-semibold ${type === k ? TYPE_STYLE[k] : "border-gray-200 text-gray-600"}`}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className={lbl}>
          Starts
          <input type={allDay ? "date" : "datetime-local"} value={allDay ? startText.slice(0, 10) : startText} disabled={readOnly} onChange={(x) => setStartText(x.target.value)} required className={`${inputCls} font-normal`} />
        </label>
        <label className={lbl}>
          Ends
          <input type={allDay ? "date" : "datetime-local"} value={allDay ? endText.slice(0, 10) : endText} disabled={readOnly} onChange={(x) => setEndText(x.target.value)} required className={`${inputCls} font-normal`} />
        </label>
      </div>
      <label className="flex items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={allDay}
          disabled={readOnly}
          onChange={(x) => {
            setAllDay(x.target.checked);
            if (!x.target.checked) {
              setStartText(`${startText.slice(0, 10)}T09:00`);
              setEndText(`${endText.slice(0, 10)}T10:00`);
            }
          }}
          className="h-4 w-4 accent-indigo-600"
        />
        All day
      </label>
      <label className={lbl}>
        Linked to
        {readOnly ? <span className="text-sm font-normal">{record?.label ?? "—"}</span> : (
          <RecordPicker
            value={record}
            onChange={(r) => {
              setRecord(r);
              if (r?.email && !attendees.toLowerCase().includes(r.email.toLowerCase())) setAttendees((a) => (a.trim() ? `${a}, ${r.email}` : r.email!));
            }}
          />
        )}
        {e?.record && (
          <Link href={e.record.href} className="text-[13px] font-medium text-indigo-600">Open {e.record.label} →</Link>
        )}
      </label>
      <label className={lbl}>
        Location or video link
        <input value={location} onChange={(x) => setLocation(x.target.value)} disabled={readOnly} className={`${inputCls} font-normal`} />
      </label>
      <label className={lbl}>
        Notes
        <textarea value={description} onChange={(x) => setDescription(x.target.value)} disabled={readOnly} rows={3} className={`${inputCls} h-auto resize-y py-2 font-normal`} />
      </label>
      <label className={lbl}>
        Invite people <span className="font-normal text-gray-500">(email addresses, separated by commas)</span>
        <input value={attendees} onChange={(x) => setAttendees(x.target.value)} disabled={readOnly} placeholder="name@company.com" className={`${inputCls} font-normal`} />
      </label>
      {!readOnly && hasAttendees && (
        <label className={`flex items-start gap-2.5 rounded-lg border p-3 text-sm ${mailbox.connected ? "border-gray-200" : "border-gray-100 text-gray-400"}`}>
          <input type="checkbox" checked={invite} disabled={!mailbox.connected} onChange={(x) => setInvite(x.target.checked)} className="mt-0.5 h-4 w-4 accent-indigo-600" />
          <span>
            {e?.invited ? "Send the update to everyone invited" : "Send calendar invitations by email"}
            <span className="block text-xs text-gray-500">
              {mailbox.connected ? `From ${mailbox.email}. They can accept it in their own calendar.` : "Connect your mailbox in Settings › Email to send invitations."}
            </span>
          </span>
        </label>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {confirmDelete ? (
        <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-lg bg-red-50 p-3">
          <span className="mr-auto text-sm font-semibold text-red-800">Delete this event?</span>
          <button type="button" onClick={() => setConfirmDelete(false)} className={btnSecondary}>Keep</button>
          {e?.invited && <button type="button" disabled={pending} onClick={() => remove(true)} className="h-11 rounded-[10px] bg-red-700 px-4 text-sm font-semibold text-white">Delete & tell attendees</button>}
          <button type="button" disabled={pending} onClick={() => remove(false)} className={e?.invited ? btnSecondary : "h-11 rounded-[10px] bg-red-700 px-4 text-sm font-semibold text-white"}>
            {e?.invited ? "Delete quietly" : "Delete"}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-end gap-2.5">
          {e && !readOnly && (
            <button type="button" onClick={() => setConfirmDelete(true)} className="mr-auto text-sm font-semibold text-gray-500 hover:text-red-700">Delete</button>
          )}
          <button type="button" onClick={close} className={btnSecondary}>{readOnly ? "Close" : "Cancel"}</button>
          {!readOnly && <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : e ? "Save" : "Create event"}</button>}
        </div>
      )}
    </form>
  );
}

// ---------- Layout of overlapping events in a day ----------

type Placed = { e: CalEvent; start: Date; end: Date; col: number; cols: number };

function layoutDay(events: CalEvent[], day: Date): Placed[] {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const items = events
    .filter((e) => !e.allDay)
    .map((e) => ({ e, s: new Date(e.startsAt), en: new Date(e.endsAt) }))
    .filter((x) => x.s < dayEnd && x.en > dayStart)
    .map((x) => ({ e: x.e, start: x.s < dayStart ? dayStart : x.s, end: x.en > dayEnd ? dayEnd : x.en }))
    .sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.start.getTime() >= clusterEnd) flush();
    const used = new Set(cluster.filter((p) => p.end > it.start).map((p) => p.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...it, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, it.end.getTime());
  }
  if (cluster.length) flush();
  return out;
}

const coversDay = (e: CalEvent, day: Date) => {
  if (e.allDay) {
    const s = allDayDate(e.startsAt);
    const en = allDayDate(e.endsAt); // exclusive
    return day >= s && day < (en > s ? en : addDays(s, 1));
  }
  return false;
};

// ---------- Main component ----------

export function CalendarView({ events, view, date, mailbox, prefill }: { events: CalEvent[]; view: "week" | "month"; date: string; mailbox: Mailbox; prefill: Prefill }) {
  const router = useRouter();
  const anchor = fromYmd(date);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [overrides, setOverrides] = useState<Record<string, { startsAt: string; endsAt: string }>>({});
  const [askNotify, setAskNotify] = useState<{ e: CalEvent; start: Date; end: Date } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const scroller = useRef<HTMLDivElement>(null);

  const list = useMemo(() => events.map((e) => (overrides[e.id] ? { ...e, ...overrides[e.id] } : e)), [events, overrides]);

  useEffect(() => setOverrides({}), [events]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * HOUR - 8; // start the day at 7:00
  }, [view]);

  // Opened from a record page ("Schedule"): start a new event linked to it, once
  const [linkTo, setLinkTo] = useState<Prefill>(null);
  useEffect(() => {
    if (!prefill) return;
    setLinkTo(prefill);
    const s = new Date();
    s.setMinutes(0, 0, 0);
    s.setHours(s.getHours() + 1);
    setDraft({ event: null, start: s, end: new Date(s.getTime() + 3_600_000), allDay: false });
    router.replace(`/calendar?view=${view}&date=${date}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill?.ref]);

  const sync = async (quiet: boolean) => {
    setSyncing(true);
    const res = await syncMyCalendar();
    setSyncing(false);
    if (res.error) {
      if (!quiet) toast(res.error, "error");
    } else {
      if (!quiet) toast(res.message ?? "Synced");
      router.refresh();
    }
  };
  // Keep the Spacemail calendar in step: sync when the page opens if the last sync is older than 5 minutes
  useEffect(() => {
    if (!mailbox.connected) return;
    const last = mailbox.calendarSyncedAt ? new Date(mailbox.calendarSyncedAt).getTime() : 0;
    if (Date.now() - last > 5 * 60_000) void sync(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (v: "week" | "month", d: Date) => router.push(`/calendar?view=${v}&date=${ymd(d)}`, { scroll: false });
  const step = (dir: number) => go(view, view === "week" ? addDays(anchor, 7 * dir) : new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1));

  const commitMove = async (e: CalEvent, start: Date, end: Date, notify: boolean) => {
    setOverrides((o) => ({ ...o, [e.id]: { startsAt: start.toISOString(), endsAt: end.toISOString() } }));
    const res = await moveEvent(e.id, start.toISOString(), end.toISOString(), notify);
    if (res.error) {
      toast(res.error, "error");
      setOverrides((o) => {
        const n = { ...o };
        delete n[e.id];
        return n;
      });
    } else if (res.message && res.message !== "Moved.") toast(res.message);
    router.refresh();
  };
  const requestMove = (e: CalEvent, start: Date, end: Date) => {
    if (start.getTime() === new Date(e.startsAt).getTime() && end.getTime() === new Date(e.endsAt).getTime()) return;
    if (e.invited) setAskNotify({ e, start, end });
    else void commitMove(e, start, end, false);
  };

  const week0 = monday(anchor);
  const title =
    view === "week"
      ? `${week0.getDate()} ${week0.toLocaleDateString("en-GB", { month: "short" })} – ${addDays(week0, 6).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
      : anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={() => go(view, new Date())} className={btnSecondary}>Today</button>
        <div className="flex">
          <button type="button" aria-label="Previous" onClick={() => step(-1)} className="h-11 w-11 rounded-l-[10px] border border-gray-200 bg-white text-lg hover:bg-gray-50">‹</button>
          <button type="button" aria-label="Next" onClick={() => step(1)} className="-ml-px h-11 w-11 rounded-r-[10px] border border-gray-200 bg-white text-lg hover:bg-gray-50">›</button>
        </div>
        <h2 className="min-w-[180px] text-xl font-bold tracking-tight">{title}</h2>
        <span className="flex-1" />
        {mailbox.connected ? (
          <button type="button" onClick={() => sync(false)} disabled={syncing} className="text-[13px] font-medium text-gray-600 hover:text-gray-900" title={mailbox.calendarError ?? undefined}>
            <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${mailbox.calendarError ? "bg-red-500" : "bg-green-500"} ${syncing ? "animate-pulse" : ""}`} />
            {syncing ? "Syncing with Spacemail…" : mailbox.calendarError ? "Spacemail sync failed · retry" : "Spacemail calendar · sync now"}
          </button>
        ) : (
          <Link href="/settings/email" className="text-[13px] font-medium text-indigo-600">Connect Spacemail to sync</Link>
        )}
        <div className="flex rounded-[10px] border border-gray-200 bg-white p-0.5" role="radiogroup" aria-label="View">
          {(["week", "month"] as const).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => go(v, anchor)} className={`h-9 rounded-lg px-3.5 text-sm font-semibold ${view === v ? "bg-indigo-600 text-white" : "text-gray-600"}`}>
              {v === "week" ? "Week" : "Month"}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={btnPrimary}
          onClick={() => {
            const s = new Date();
            s.setMinutes(0, 0, 0);
            s.setHours(s.getHours() + 1);
            setDraft({ event: null, start: s, end: new Date(s.getTime() + 3_600_000), allDay: false });
          }}
        >
          + New event
        </button>
      </div>

      {view === "week" ? (
        <WeekGrid
          days={Array.from({ length: 7 }, (_, i) => addDays(week0, i))}
          events={list}
          now={now}
          scroller={scroller}
          onOpen={(e) => setDraft({ event: e, start: e.allDay ? allDayDate(e.startsAt) : new Date(e.startsAt), end: e.allDay ? allDayDate(e.endsAt) : new Date(e.endsAt), allDay: e.allDay })}
          onCreate={(s, allDay) => setDraft({ event: null, start: s, end: allDay ? addDays(s, 1) : new Date(s.getTime() + 3_600_000), allDay })}
          onMove={requestMove}
        />
      ) : (
        <MonthGrid
          anchor={anchor}
          events={list}
          now={now}
          onOpen={(e) => setDraft({ event: e, start: e.allDay ? allDayDate(e.startsAt) : new Date(e.startsAt), end: e.allDay ? allDayDate(e.endsAt) : new Date(e.endsAt), allDay: e.allDay })}
          onCreate={(day) => {
            const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9);
            setDraft({ event: null, start: s, end: new Date(s.getTime() + 3_600_000), allDay: false });
          }}
          onMove={requestMove}
          onMore={(day) => go("week", day)}
        />
      )}

      {draft && (
        <Modal title={draft.event ? draft.event.title : "New event"} width={600} onClose={() => { setDraft(null); setLinkTo(null); }}>
          <EventForm draft={draft} mailbox={mailbox} prefill={draft.event ? null : linkTo} onDone={() => router.refresh()} />
        </Modal>
      )}

      {askNotify && (
        <Modal title="Tell the attendees?" width={440} onClose={() => setAskNotify(null)}>
          <p className="text-sm text-gray-700">
            “{askNotify.e.title}” moves to {askNotify.start.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Send the new time to the people you invited?
          </p>
          <div className="mt-5 flex justify-end gap-2.5">
            <button type="button" className={btnSecondary} onClick={() => { void commitMove(askNotify.e, askNotify.start, askNotify.end, false); setAskNotify(null); }}>
              Move quietly
            </button>
            <button type="button" className={btnPrimary} onClick={() => { void commitMove(askNotify.e, askNotify.start, askNotify.end, true); setAskNotify(null); }}>
              Move & send update
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------- Week view ----------

type DragState = { e: CalEvent; mode: "move" | "resize"; x0: number; y0: number; colW: number; start: Date; end: Date; dMin: number; dDay: number; moved: boolean };

function WeekGrid({
  days,
  events,
  now,
  scroller,
  onOpen,
  onCreate,
  onMove,
}: {
  days: Date[];
  events: CalEvent[];
  now: Date;
  scroller: React.RefObject<HTMLDivElement | null>;
  onOpen: (e: CalEvent) => void;
  onCreate: (start: Date, allDay: boolean) => void;
  onMove: (e: CalEvent, start: Date, end: Date) => void;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const cols = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onMove, onOpen });
  handlers.current = { onMove, onOpen };

  const update = (d: DragState | null) => {
    dragRef.current = d;
    setDrag(d);
  };

  useEffect(() => {
    const move = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = ev.clientX - d.x0;
      const dy = ev.clientY - d.y0;
      const dMin = Math.round(((dy / HOUR) * 60) / SNAP) * SNAP;
      const dDay = d.mode === "move" ? Math.round(dx / d.colW) : 0;
      update({ ...d, dMin, dDay, moved: d.moved || Math.abs(dx) > 4 || Math.abs(dy) > 4 });
    };
    const up = () => {
      const d = dragRef.current;
      if (!d) return;
      update(null);
      if (!d.moved) {
        handlers.current.onOpen(d.e);
        return;
      }
      const ms = d.dMin * 60_000;
      if (d.mode === "move") {
        const s = addDays(new Date(d.start.getTime() + ms), d.dDay);
        handlers.current.onMove(d.e, s, new Date(s.getTime() + (d.end.getTime() - d.start.getTime())));
      } else {
        handlers.current.onMove(d.e, d.start, new Date(Math.max(d.start.getTime() + SNAP * 60_000, d.end.getTime() + ms)));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const startDrag = (ev: React.PointerEvent, e: CalEvent, mode: "move" | "resize") => {
    ev.stopPropagation();
    if (!e.editable) {
      onOpen(e);
      return;
    }
    ev.preventDefault();
    const colW = (cols.current?.getBoundingClientRect().width ?? 700) / 7;
    update({ e, mode, x0: ev.clientX, y0: ev.clientY, colW, start: new Date(e.startsAt), end: new Date(e.endsAt), dMin: 0, dDay: 0, moved: false });
  };

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white" aria-label="Week">
      {/* Day headers + all-day row */}
      <div className="grid grid-cols-[56px_repeat(7,minmax(0,1fr))] border-b border-gray-200">
        <div />
        {days.map((d, i) => {
          const today = sameDay(d, now);
          return (
            <div key={i} className="border-l border-gray-100 px-2 py-2 text-center">
              <div className="text-xs font-medium text-gray-500">{DAY_NAMES[i]}</div>
              <div className={`mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-[15px] font-semibold ${today ? "bg-indigo-600 text-white" : "text-gray-900"}`}>{d.getDate()}</div>
            </div>
          );
        })}
        <div className="flex items-start justify-end pr-2 pt-1 text-[11px] text-gray-400">all-day</div>
        {days.map((d, i) => (
          <div key={i} className="min-h-[30px] cursor-pointer border-l border-t border-gray-100 p-1" onClick={() => onCreate(d, true)}>
            {events.filter((e) => coversDay(e, d)).map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={(ev) => {
                  ev.stopPropagation();
                  onOpen(e);
                }}
                className={`mb-0.5 block w-full truncate rounded border-l-[3px] px-1.5 py-0.5 text-left text-xs font-medium ${TYPE_STYLE[e.type] ?? TYPE_STYLE.MEETING}`}
              >
                {e.title}
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* Hours */}
      <div ref={scroller} className="max-h-[calc(100dvh-300px)] min-h-[420px] overflow-y-auto">
        <div className="relative grid grid-cols-[56px_repeat(7,minmax(0,1fr))]" style={{ height: 24 * HOUR }}>
          <div className="relative">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-gray-400" style={{ top: h * HOUR }}>
                {h === 0 ? "" : `${pad(h)}:00`}
              </div>
            ))}
          </div>
          <div ref={cols} className="col-span-7 grid grid-cols-7">
            {days.map((day, di) => {
              const placed = layoutDay(events, day);
              const today = sameDay(day, now);
              return (
                <div
                  key={di}
                  className="relative border-l border-gray-100"
                  style={{ backgroundImage: `repeating-linear-gradient(to bottom, #f1f2f4 0, #f1f2f4 1px, transparent 1px, transparent ${HOUR}px)` }}
                  onClick={(ev) => {
                    const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top;
                    const mins = Math.floor(((y / HOUR) * 60) / 30) * 30;
                    onCreate(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, mins), false);
                  }}
                >
                  {today && (
                    <div className="pointer-events-none absolute left-0 right-0 z-10 border-t-2 border-red-500" style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR }}>
                      <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-red-500" />
                    </div>
                  )}
                  {placed.map((p) => {
                    const active = Boolean(drag && drag.e.id === p.e.id && drag.moved);
                    let s = p.start;
                    let en = p.end;
                    if (active && drag) {
                      const ms = drag.dMin * 60_000;
                      if (drag.mode === "move") {
                        s = new Date(s.getTime() + ms);
                        en = new Date(en.getTime() + ms);
                      } else en = new Date(Math.max(s.getTime() + SNAP * 60_000, en.getTime() + ms));
                    }
                    const top = ((s.getHours() * 60 + s.getMinutes()) / 60) * HOUR;
                    const height = Math.max(20, ((en.getTime() - s.getTime()) / 3_600_000) * HOUR - 2);
                    const short = height < 40;
                    return (
                      <div
                        key={p.e.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`${p.e.title}, ${timeText(new Date(p.e.startsAt))} to ${timeText(new Date(p.e.endsAt))}`}
                        onKeyDown={(ev) => {
                          if (ev.key === "Enter" || ev.key === " ") onOpen(p.e);
                        }}
                        onClick={(ev) => ev.stopPropagation()}
                        onPointerDown={(ev) => startDrag(ev, p.e, "move")}
                        className={`absolute z-[5] overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-xs shadow-sm ring-2 ring-white transition-shadow ${TYPE_STYLE[p.e.type] ?? TYPE_STYLE.MEETING} ${
                          p.e.editable ? "cursor-grab" : "cursor-pointer"
                        } ${active ? "z-20 cursor-grabbing opacity-90 shadow-lg" : "hover:shadow-md"}`}
                        style={{
                          top,
                          height,
                          left: `calc(${(p.col / p.cols) * 100}% + 2px)`,
                          width: `calc(${100 / p.cols}% - 4px)`,
                          transform: active && drag?.mode === "move" ? `translateX(${drag.dDay * drag.colW}px)` : undefined,
                        }}
                      >
                        <div className={`truncate font-semibold ${short ? "inline" : ""}`}>{p.e.title}</div>
                        <div className={`truncate opacity-75 ${short ? "ml-1 inline" : ""}`}>
                          {timeText(s)}–{timeText(en)}
                          {!short && p.e.record ? ` · ${p.e.record.label}` : ""}
                        </div>
                        {p.e.editable && <div onPointerDown={(ev) => startDrag(ev, p.e, "resize")} className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize" aria-hidden />}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------- Month view ----------

function MonthGrid({
  anchor,
  events,
  now,
  onOpen,
  onCreate,
  onMove,
  onMore,
}: {
  anchor: Date;
  events: CalEvent[];
  now: Date;
  onOpen: (e: CalEvent) => void;
  onCreate: (day: Date) => void;
  onMove: (e: CalEvent, start: Date, end: Date) => void;
  onMore: (day: Date) => void;
}) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = monday(first);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const [over, setOver] = useState<string | null>(null);

  const eventsOn = (day: Date) =>
    events
      .filter((e) => (e.allDay ? coversDay(e, day) : (() => {
        const s = new Date(e.startsAt);
        const en = new Date(e.endsAt);
        return s < addDays(startOfDay(day), 1) && en > startOfDay(day);
      })()))
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt));

  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white" aria-label="Month">
      <div className="grid grid-cols-7 border-b border-gray-200">
        {DAY_NAMES.map((d) => (
          <div key={d} className="px-2 py-2 text-center text-xs font-medium text-gray-500">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const inMonth = day.getMonth() === anchor.getMonth();
          const list = eventsOn(day);
          const key = ymd(day);
          return (
            <div
              key={key}
              onClick={() => onCreate(day)}
              onDragOver={(ev) => {
                ev.preventDefault();
                setOver(key);
              }}
              onDragLeave={() => setOver((o) => (o === key ? null : o))}
              onDrop={(ev) => {
                ev.preventDefault();
                setOver(null);
                const id = ev.dataTransfer.getData("text/plain");
                const e = events.find((x) => x.id === id);
                if (!e) return;
                if (e.allDay) {
                  const s0 = allDayDate(e.startsAt);
                  const shift = Math.round((startOfDay(day).getTime() - s0.getTime()) / 86_400_000);
                  const s = new Date(new Date(e.startsAt).getTime() + shift * 86_400_000);
                  onMove(e, s, new Date(new Date(e.endsAt).getTime() + shift * 86_400_000));
                } else {
                  const s0 = new Date(e.startsAt);
                  const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), s0.getHours(), s0.getMinutes());
                  onMove(e, s, new Date(s.getTime() + (new Date(e.endsAt).getTime() - s0.getTime())));
                }
              }}
              className={`min-h-[112px] cursor-pointer border-b border-l border-gray-100 p-1.5 transition-colors ${inMonth ? "bg-white" : "bg-gray-50/70"} ${over === key ? "bg-indigo-50" : ""}`}
            >
              <div className={`mb-1 flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-semibold ${sameDay(day, now) ? "bg-indigo-600 text-white" : inMonth ? "text-gray-900" : "text-gray-400"}`}>{day.getDate()}</div>
              {list.slice(0, 3).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  draggable={e.editable}
                  onDragStart={(ev) => ev.dataTransfer.setData("text/plain", e.id)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onOpen(e);
                  }}
                  className={`mb-0.5 block w-full truncate rounded border-l-[3px] px-1.5 py-0.5 text-left text-xs ${TYPE_STYLE[e.type] ?? TYPE_STYLE.MEETING}`}
                >
                  {!e.allDay && <span className="mr-1 font-semibold">{timeText(new Date(e.startsAt))}</span>}
                  {e.title}
                </button>
              ))}
              {list.length > 3 && (
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onMore(day);
                  }}
                  className="px-1.5 text-xs font-semibold text-indigo-600"
                >
                  +{list.length - 3} more
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
