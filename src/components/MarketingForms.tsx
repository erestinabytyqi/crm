"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import type { CampaignStatus } from "@prisma/client";
import {
  addCampaignStep, addListMembers, buildRecipients, createCampaign, createCampaignType, createMarketingList,
  deleteCampaignStep, removeListMember, setCampaignStatus, updateCampaign, type MState,
} from "@/lib/marketing-actions";
import { useInModal, useModalClose } from "./Modal";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";
const Err = ({ s }: { s: MState }) => (s.error ? <p role="alert" className="animate-in text-sm text-red-700">{s.error}</p> : null);

function Cancel({ href }: { href: string }) {
  const inModal = useInModal();
  const close = useModalClose();
  return inModal ? (
    <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
  ) : (
    <Link href={href} className={btnSecondary}>Cancel</Link>
  );
}

// ---------- Lists ----------

export function NewMarketingListForm() {
  const [state, action, pending] = useActionState<MState, FormData>(createMarketingList, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className={label}>Name<input name="name" required autoFocus placeholder="e.g. Clinics in Kosovo" className={`${inputCls} font-normal`} /></label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-semibold text-gray-700">This list holds</legend>
        <div className="grid grid-cols-2 gap-2">
          {[["CONTACT", "Contacts", "People at your accounts"], ["LEAD", "Leads", "People who aren't customers yet"]].map(([v, t, d], i) => (
            <label key={v} className="flex cursor-pointer gap-2.5 rounded-xl border border-gray-200 p-3 has-[:checked]:border-indigo-300 has-[:checked]:bg-indigo-50">
              <input type="radio" name="kind" value={v} defaultChecked={i === 0} className="mt-0.5 accent-indigo-600" />
              <span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-gray-600">{d}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className={label}>Description<input name="description" placeholder="Optional" className={`${inputCls} font-normal`} /></label>
      <Err s={state} />
      <div className="flex justify-end gap-2.5">
        <Cancel href="/lists" />
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create list"}</button>
      </div>
    </form>
  );
}

type Candidate = { id: string; name: string; sub: string };

export function AddMembersForm({ listId, candidates, kindLabel }: { listId: string; candidates: Candidate[]; kindLabel: string }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const close = useModalClose();
  const router = useRouter();
  const shown = useMemo(
    () => candidates.filter((c) => `${c.name} ${c.sub}`.toLowerCase().includes(q.toLowerCase())).slice(0, 100),
    [candidates, q],
  );
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="flex flex-col gap-3">
      <label className="sr-only" htmlFor="member-search">Search</label>
      <input id="member-search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder={`Search ${kindLabel.toLowerCase()}…`} className={inputCls} />
      <ul className="max-h-80 overflow-y-auto rounded-xl border border-gray-200">
        {shown.map((c) => (
          <li key={c.id} className="border-b border-gray-100 last:border-b-0">
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-gray-50">
              <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} className="h-4 w-4 accent-indigo-600" />
              <span className="min-w-0"><span className="block text-sm font-medium">{c.name}</span><span className="block truncate text-xs text-gray-500">{c.sub}</span></span>
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-6 text-center text-sm text-gray-500">Nobody left to add.</li>}
      </ul>
      <div className="flex items-center justify-end gap-2.5">
        <span className="mr-auto text-xs text-gray-500">{picked.length} selected</span>
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button
          disabled={!picked.length || pending}
          onClick={() =>
            start(async () => {
              const res = await addListMembers(listId, picked);
              if (res.error) return toast(res.error, "error");
              toast(res.message ?? "Added");
              close();
              router.refresh();
            })
          }
          className={btnPrimary}
        >
          {pending ? "Adding…" : `Add ${picked.length || ""}`}
        </button>
      </div>
    </div>
  );
}

export function RemoveMemberButton({ memberId }: { memberId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { await removeListMember(memberId); toast("Removed from list"); router.refresh(); })}
      className="text-[13px] font-medium text-gray-500 hover:text-red-700"
    >
      Remove
    </button>
  );
}

// ---------- Campaigns ----------

type Opt = { id: string; name: string };
type CampaignValues = { name: string; typeId: string | null; startsAt: string | null; description: string | null; listIds: string[] };

function CampaignFields({ types, lists, values }: { types: Opt[]; lists: (Opt & { kind: string; count: number })[]; values?: CampaignValues }) {
  return (
    <>
      <label className={label}>Campaign name<input name="name" required autoFocus defaultValue={values?.name} placeholder="e.g. Healthcare Kosovo" className={`${inputCls} font-normal`} /></label>
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <label className={label}>
          Type
          <select name="typeId" defaultValue={values?.typeId ?? ""} className={`${inputCls} font-normal`}>
            <option value="">No type</option>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className={label}>Starts on<input type="date" name="startsAt" defaultValue={values?.startsAt?.slice(0, 10) ?? ""} className={`${inputCls} font-normal`} /></label>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Audience: contact and lead lists</legend>
        <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-xl border border-gray-200 p-2">
          {lists.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-gray-50">
              <input type="checkbox" name="lists" value={l.id} defaultChecked={values?.listIds.includes(l.id)} className="h-4 w-4 accent-indigo-600" />
              <span className="flex-1">{l.name}</span>
              <span className="text-xs text-gray-500">{l.kind === "CONTACT" ? "Contacts" : "Leads"} · {l.count}</span>
            </label>
          ))}
          {!lists.length && <p className="px-2 py-3 text-sm text-gray-500">No lists yet. <Link href="/lists" className="text-indigo-600">Create one</Link>.</p>}
        </div>
      </fieldset>
      <label className={label}>Goal / description<textarea name="description" rows={3} defaultValue={values?.description ?? ""} placeholder="What should this campaign achieve?" className={`${inputCls} h-auto py-2.5 font-normal`} /></label>
    </>
  );
}

export function NewCampaignForm({ types, lists }: { types: Opt[]; lists: (Opt & { kind: string; count: number })[] }) {
  const [state, action, pending] = useActionState<MState, FormData>(createCampaign, {});
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <CampaignFields types={types} lists={lists} />
      <Err s={state} />
      <div className="flex justify-end gap-2.5">
        <Cancel href="/campaigns" />
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create campaign"}</button>
      </div>
    </form>
  );
}

export function EditCampaignForm({ id, types, lists, values }: { id: string; types: Opt[]; lists: (Opt & { kind: string; count: number })[]; values: CampaignValues }) {
  const [state, action, pending] = useActionState<MState, FormData>(updateCampaign.bind(null, id), {});
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      toast("Campaign saved");
      router.replace(`/campaigns/${id}`, { scroll: false });
    }
  }, [state, router, id]);
  return (
    <form action={action} className="animate-in flex flex-col gap-3.5 rounded-xl border border-indigo-200 bg-white p-5 ring-4 ring-indigo-50">
      <h2 className="text-base font-semibold">Edit campaign</h2>
      <CampaignFields types={types} lists={lists} values={values} />
      <Err s={state} />
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={() => router.replace(`/campaigns/${id}`, { scroll: false })} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export function AddStepForm({ campaignId, nextNumber }: { campaignId: string; nextNumber: number }) {
  const [state, action, pending] = useActionState<MState, FormData>(addCampaignStep.bind(null, campaignId), {});
  const close = useModalClose();
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      toast(`Step ${nextNumber} added`);
      close();
      router.refresh();
    }
  }, [state, close, router, nextNumber]);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className={label}>
        Send after
        <span className="flex items-center gap-2 font-normal">
          <input type="number" name="waitDays" min={0} max={90} defaultValue={nextNumber === 1 ? 0 : 4} className={`${inputCls} w-24`} />
          <span className="text-sm text-gray-600">{nextNumber === 1 ? "days from the start" : "days without a reply"}</span>
        </span>
      </label>
      <label className={label}>Subject<input name="subject" required autoFocus className={`${inputCls} font-normal`} /></label>
      <label className={label}>
        Email
        <textarea name="body" required rows={8} placeholder={"Hi {firstName},\n\n…"} className={`${inputCls} h-auto py-2.5 font-normal`} />
        <span className="text-xs font-normal text-gray-500">Use {"{firstName}"} and {"{company}"} to personalise. AI writing comes with the Gmail connection.</span>
      </label>
      <Err s={state} />
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Adding…" : "Add step"}</button>
      </div>
    </form>
  );
}

export function DeleteStepButton({ stepId }: { stepId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button disabled={pending} onClick={() => start(async () => { await deleteCampaignStep(stepId); toast("Step removed"); router.refresh(); })} className="text-xs font-medium text-gray-500 hover:text-red-700">
      Delete
    </button>
  );
}

export function BuildRecipientsButton({ campaignId }: { campaignId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button
      disabled={pending}
      onClick={() => start(async () => { const r = await buildRecipients(campaignId); toast(r.error ?? r.message ?? "Done", r.error ? "error" : "success"); router.refresh(); })}
      className={btnSecondary.replace("h-11", "h-9")}
    >
      {pending ? "Adding…" : "Add recipients from lists"}
    </button>
  );
}

const STATUSES: { value: CampaignStatus; label: string }[] = [
  { value: "DRAFT", label: "Draft" }, { value: "SCHEDULED", label: "Scheduled" }, { value: "ACTIVE", label: "Active" },
  { value: "PAUSED", label: "Paused" }, { value: "COMPLETED", label: "Completed" },
];

export function StatusSelect({ id, status }: { id: string; status: CampaignStatus }) {
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2 text-[13px] font-semibold text-gray-700">
      Status
      <select
        defaultValue={status}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value as CampaignStatus;
          start(async () => { await setCampaignStatus(id, v); toast(`Campaign is now ${STATUSES.find((s) => s.value === v)?.label.toLowerCase()}`); });
        }}
        className="h-9 rounded-lg border border-gray-200 bg-white px-2 text-sm font-normal"
      >
        {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </select>
    </label>
  );
}

// ---------- Campaign types ----------

const COLORS = ["indigo", "sky", "green", "amber", "gray", "red"];

export function NewCampaignTypeForm() {
  const [state, action, pending] = useActionState<MState, FormData>(createCampaignType, {});
  const close = useModalClose();
  useEffect(() => {
    if (state.ok) { toast("Campaign type added"); close(); }
  }, [state, close]);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <label className={label}>Name<input name="name" required autoFocus placeholder="e.g. Webinar" className={`${inputCls} font-normal`} /></label>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">Colour</legend>
        <div className="flex gap-2">
          {COLORS.map((c, i) => (
            <label key={c} className="cursor-pointer">
              <input type="radio" name="color" value={c} defaultChecked={i === 0} className="peer sr-only" />
              <span className={`block h-8 w-8 rounded-full ring-offset-2 peer-checked:ring-2 peer-checked:ring-gray-900 peer-focus-visible:ring-2 ${{ indigo: "bg-indigo-500", sky: "bg-sky-500", green: "bg-green-600", amber: "bg-amber-500", gray: "bg-gray-500", red: "bg-red-600" }[c]}`} aria-label={c} />
            </label>
          ))}
        </div>
      </fieldset>
      <Err s={state} />
      <div className="flex justify-end gap-2.5">
        <button type="button" onClick={close} className={btnSecondary}>Cancel</button>
        <button disabled={pending} className={btnPrimary}>{pending ? "Adding…" : "Add type"}</button>
      </div>
    </form>
  );
}
