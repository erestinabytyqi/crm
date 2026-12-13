"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { importEmails, importPeople, scanForPeople } from "@/lib/mail-actions";
import { useModalClose } from "./Modal";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

type Person = {
  email: string;
  name: string;
  domain: string;
  received: number;
  sent: number;
  last: string;
  automated: boolean;
  colleague: boolean;
  existing: "contact" | "lead" | null;
};

type Step = "start" | "scanning" | "pick" | "working" | "done";

const PERIODS = [
  { value: "3m", label: "Last 3 months" },
  { value: "12m", label: "Last 12 months" },
  { value: "3y", label: "Last 3 years" },
  { value: "all", label: "Everything" },
];

/** Import from Spacemail: find the people you email with, create them as contacts, and log the emails. */
export function MailImport() {
  const close = useModalClose();
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [period, setPeriod] = useState("12m");
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [messages, setMessages] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<"suggested" | "all" | "existing">("suggested");
  const [q, setQ] = useState("");
  const [makeAccounts, setMakeAccounts] = useState(true);
  const [progress, setProgress] = useState({ phase: "", logged: 0, position: 0, total: 0, folder: "inbox" as string, contacts: 0, accounts: 0 });

  const scan = async () => {
    setError(null);
    setStep("scanning");
    const res = await scanForPeople(period);
    if (res.error || !res.people) {
      setError(res.error ?? "Couldn't read the mailbox.");
      setStep("start");
      return;
    }
    setPeople(res.people);
    setMessages(res.messages ?? 0);
    // Suggested: real people you wrote to, who aren't in the CRM yet and aren't colleagues
    setPicked(new Set(res.people.filter((p) => !p.existing && !p.automated && !p.colleague && p.sent > 0).map((p) => p.email)));
    setStep("pick");
  };

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return people.filter((p) => {
      if (filter === "existing" ? !p.existing : p.existing) return false;
      if (filter === "suggested" && (p.automated || p.colleague)) return false;
      return !term || p.email.includes(term) || p.name.toLowerCase().includes(term);
    });
  }, [people, filter, q]);

  const toggle = (email: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s);
      if (on) n.add(email);
      else n.delete(email);
      return n;
    });

  const existingCount = people.filter((p) => p.existing).length;

  const run = async () => {
    setError(null);
    setStep("working");
    let contacts = 0;
    let accounts = 0;
    const chosen = people.filter((p) => picked.has(p.email) && !p.existing).map((p) => ({ email: p.email, name: p.name }));
    if (chosen.length) {
      setProgress((x) => ({ ...x, phase: `Creating ${chosen.length} contacts…` }));
      for (let i = 0; i < chosen.length; i += 100) {
        const r = await importPeople(chosen.slice(i, i + 100), makeAccounts);
        if (r.error) {
          setError(r.error);
          setStep("pick");
          return;
        }
        contacts += r.contacts ?? 0;
        accounts += r.accounts ?? 0;
        setProgress((x) => ({ ...x, contacts, accounts }));
      }
    }
    // Then read the emails, a few seconds at a time, until the whole period is done
    let cursor: { folder: "inbox" | "sent"; after: number } | null = null;
    let logged = 0;
    for (let round = 0; round < 500; round++) {
      setProgress((x) => ({ ...x, phase: "Logging emails as activity…" }));
      const r = await importEmails(period, cursor);
      if ("error" in r && r.error) {
        setError(r.error);
        break;
      }
      if (!("cursor" in r)) break;
      logged += r.logged;
      cursor = r.cursor;
      setProgress((x) => ({ ...x, logged, position: r.position, total: r.total, folder: r.cursor.folder }));
      if (r.done) break;
    }
    setProgress((x) => ({ ...x, phase: "Done", logged }));
    setStep("done");
    router.refresh();
  };

  if (step === "start" || step === "scanning")
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-gray-700">
          The CRM looks through your Spacemail inbox and Sent folder, lists the people you email with, and lets you pick who to add as contacts. Then every email with your
          contacts and leads is logged in their Activity. Emails with anyone else stay out of the CRM.
        </p>
        <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700">
          How far back
          <select value={period} onChange={(e) => setPeriod(e.target.value)} disabled={step === "scanning"} className={`${inputCls} font-normal`}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
          <button type="button" onClick={scan} disabled={step === "scanning"} className={btnPrimary}>{step === "scanning" ? "Reading your mailbox…" : "Find people"}</button>
        </div>
      </div>
    );

  if (step === "pick")
    return (
      <div className="flex flex-col gap-3.5">
        <p className="text-sm text-gray-700">
          Found <strong>{people.length}</strong> people in {messages.toLocaleString("en-GB")} emails. <strong>{picked.size}</strong> picked to add as contacts
          {existingCount > 0 && <>; {existingCount} are already in the CRM and their emails will be logged too</>}.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-gray-200 p-0.5 text-[13px]" role="radiogroup" aria-label="Show">
            {([
              ["suggested", "Suggested"],
              ["all", "Everyone new"],
              ["existing", "Already in CRM"],
            ] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={filter === v} onClick={() => setFilter(v)} className={`rounded-md px-3 py-1.5 font-semibold ${filter === v ? "bg-indigo-600 text-white" : "text-gray-600"}`}>
                {l}
              </button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email…" aria-label="Search people" className="h-9 min-w-[180px] flex-1 rounded-lg border border-gray-200 px-3 text-[13px]" />
          {filter !== "existing" && (
            <>
              <button type="button" onClick={() => setPicked((s) => new Set([...s, ...visible.map((p) => p.email)]))} className="text-[13px] font-semibold text-indigo-600">Pick all shown</button>
              <button type="button" onClick={() => setPicked((s) => new Set([...s].filter((e) => !visible.some((p) => p.email === e))))} className="text-[13px] font-semibold text-gray-500">Unpick shown</button>
            </>
          )}
        </div>
        <div className="max-h-[48vh] overflow-y-auto rounded-xl border border-gray-200">
          <table className="crm-table">
            <thead className="sticky top-0 z-10 bg-white">
              <tr>
                <th scope="col" style={{ width: 40 }}><span className="sr-only">Add</span></th>
                <th scope="col">Person</th>
                <th scope="col" className="text-right">You sent</th>
                <th scope="col" className="text-right">Received</th>
                <th scope="col">Last email</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, 400).map((p) => (
                <tr key={p.email}>
                  <td>
                    {p.existing ? (
                      <span className="text-green-700" title="Already in the CRM">✓</span>
                    ) : (
                      <input type="checkbox" checked={picked.has(p.email)} onChange={(e) => toggle(p.email, e.target.checked)} aria-label={`Add ${p.email}`} className="h-4 w-4 accent-indigo-600" />
                    )}
                  </td>
                  <td>
                    <div className="font-medium">{p.name || p.email.split("@")[0]}</div>
                    <div className="text-xs text-gray-500">
                      {p.email}
                      {p.automated && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">Newsletter / automated</span>}
                      {p.colleague && <span className="ml-1.5 rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-600">Your company</span>}
                      {p.existing && <span className="ml-1.5 rounded bg-green-50 px-1.5 py-0.5 text-[11px] text-green-800">{p.existing === "contact" ? "Contact" : "Lead"}</span>}
                    </div>
                  </td>
                  <td className="text-right tabular-nums">{p.sent}</td>
                  <td className="text-right tabular-nums">{p.received}</td>
                  <td className="text-gray-500">{new Date(p.last).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                </tr>
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-gray-500">Nobody here.</td>
                </tr>
              )}
            </tbody>
          </table>
          {visible.length > 400 && <p className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">Showing 400 of {visible.length}. Search to find others.</p>}
        </div>
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" checked={makeAccounts} onChange={(e) => setMakeAccounts(e.target.checked)} className="h-4 w-4 accent-indigo-600" />
          Also create an account for each company (from the email domain; Gmail, Outlook and similar are skipped)
        </label>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={() => setStep("start")} className={btnSecondary}>Back</button>
          <button type="button" onClick={run} disabled={!picked.size && !existingCount} className={btnPrimary}>
            {picked.size ? `Add ${picked.size} contacts & import emails` : "Import emails"}
          </button>
        </div>
      </div>
    );

  const pct = progress.total ? Math.round((progress.position / progress.total) * 100) : 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="text-sm font-semibold">{step === "done" ? "Import finished" : progress.phase}</div>
        {step === "working" && (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 rounded-full bg-indigo-600 transition-[width] duration-500" style={{ width: `${progress.total ? pct : 5}%` }} />
            </div>
            <div className="text-xs text-gray-500">
              {progress.total ? `${progress.folder === "inbox" ? "Inbox" : "Sent"}: ${progress.position.toLocaleString("en-GB")} of ${progress.total.toLocaleString("en-GB")} emails checked` : "Starting…"}
              . Keep this window open.
            </div>
          </>
        )}
      </div>
      <ul className="flex flex-col gap-1 text-sm text-gray-700">
        <li>{progress.contacts} new contacts</li>
        <li>{progress.accounts} new accounts</li>
        <li>{progress.logged} emails logged as activity</li>
      </ul>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error} You can run the import again; emails already logged are skipped.</p>}
      {step === "done" && (
        <div className="flex justify-end gap-2.5">
          <Link href="/contacts" onClick={close} className={btnSecondary}>Open contacts</Link>
          <button type="button" onClick={close} className={btnPrimary}>Close</button>
        </div>
      )}
    </div>
  );
}
