"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { catalogFor, createReport, previewReport, saveReportDef, type RState } from "@/lib/report-actions";
import {
  OBJECT_LABEL,
  OPS,
  RELATIONS,
  RELATIVE_DATES,
  reportTypeName,
  type CatField,
  type ChartKind,
  type DateBucket,
  type Filter,
  type Related,
  type RelMode,
  type ReportDef,
  type ReportObject,
  type ReportResult,
} from "@/lib/report-types";
import { useInModal, useModalClose } from "./Modal";
import { ReportResultView } from "./ReportResultView";
import { toast } from "./Toast";
import { btnPrimary, btnSecondary, inputCls } from "./ui";

const label = "flex flex-col gap-1.5 text-[13px] font-semibold text-gray-700";
const small = "h-9 rounded-lg border border-gray-200 bg-white px-2 text-[13px] outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";
const OBJECTS = Object.keys(OBJECT_LABEL) as ReportObject[];

// ---------- Report type picker (used when creating and in the builder) ----------

function RelatedPicker({ object, related, onChange }: { object: ReportObject; related: Related[]; onChange: (r: Related[]) => void }) {
  const specs = RELATIONS[object];
  const toggle = (rel: string, on: boolean) => {
    const spec = specs.find((s) => s.rel === rel)!;
    let next = related.filter((r) => r.rel !== rel);
    if (on) {
      if (spec.kind === "child") next = next.filter((r) => specs.find((s) => s.rel === r.rel)?.kind !== "child"); // one child list
      next.push({ rel: spec.rel, mode: "optional" });
    }
    onChange(next);
  };
  const setMode = (rel: string, mode: RelMode) => onChange(related.map((r) => (r.rel === rel ? { ...r, mode } : r)));
  return (
    <div className="flex flex-col gap-2">
      {specs.map((s) => {
        const on = related.find((r) => r.rel === s.rel);
        return (
          <div key={s.rel} className={`flex flex-wrap items-center gap-2.5 rounded-xl border p-2.5 ${on ? "border-indigo-300 bg-indigo-50/60" : "border-gray-200"}`}>
            <label className="flex flex-1 cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" checked={Boolean(on)} onChange={(e) => toggle(s.rel, e.target.checked)} className="h-4 w-4 accent-indigo-600" />
              <span>
                <span className="font-semibold">{s.label}</span>
                <span className="block text-xs text-gray-500">{s.hint}</span>
              </span>
            </label>
            {on && (
              <select aria-label={`How to include ${s.label}`} value={on.mode} onChange={(e) => setMode(s.rel, e.target.value as RelMode)} className={small}>
                <option value="optional">with or without</option>
                <option value="with">only with</option>
              </select>
            )}
          </div>
        );
      })}
      <p className="text-xs text-gray-500">You can add the account plus one list (contacts, opportunities or activities).</p>
    </div>
  );
}

export function NewReportForm({ objects }: { objects: { key: string; label: string }[] }) {
  const [state, action, pending] = useActionState<RState, FormData>(createReport, {});
  const [object, setObject] = useState<ReportObject>((objects[0]?.key as ReportObject) ?? "OPPORTUNITY");
  const [related, setRelated] = useState<Related[]>([]);
  const inModal = useInModal();
  const close = useModalClose();
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className={label}>Report name<input name="name" required autoFocus placeholder="e.g. Pipeline by account industry" className={`${inputCls} font-normal`} /></label>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">1. Report on</legend>
        <div className="grid grid-cols-2 gap-2">
          {objects.map((o) => (
            <label key={o.key} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-gray-200 p-3 text-sm font-medium has-[:checked]:border-indigo-300 has-[:checked]:bg-indigo-50">
              <input
                type="radio"
                name="object"
                value={o.key}
                checked={object === o.key}
                onChange={() => {
                  setObject(o.key as ReportObject);
                  setRelated([]);
                }}
                className="accent-indigo-600"
              />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-gray-700">2. Add related objects <span className="font-normal text-gray-500">(optional)</span></legend>
        <RelatedPicker object={object} related={related} onChange={setRelated} />
      </fieldset>
      <input type="hidden" name="related" value={JSON.stringify(related)} />
      <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-gray-700">Report type: <strong>{reportTypeName(object, related)}</strong></p>
      <label className={label}>Folder<input name="folder" placeholder="My reports" className={`${inputCls} font-normal`} /></label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex justify-end gap-2.5">
        {inModal ? <button type="button" onClick={close} className={btnSecondary}>Cancel</button> : <Link href="/reports" className={btnSecondary}>Cancel</Link>}
        <button disabled={pending} className={btnPrimary}>{pending ? "Creating…" : "Create & edit"}</button>
      </div>
    </form>
  );
}

// ---------- Builder pieces ----------

function FieldSelect({
  fields,
  value,
  onChange,
  placeholder,
  allow,
  ariaLabel,
  className = small,
}: {
  fields: CatField[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  allow?: (f: CatField) => boolean;
  ariaLabel: string;
  className?: string;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, CatField[]>();
    for (const f of fields) if (!allow || allow(f)) m.set(f.group, [...(m.get(f.group) ?? []), f]);
    return [...m.entries()];
  }, [fields, allow]);
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {groups.map(([g, list]) => (
        <optgroup key={g} label={g}>
          {list.map((f) => (
            <option key={f.key} value={f.key}>{f.label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function MultiPick({ options, value, onChange }: { options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const text = value.length ? options.filter((o) => value.includes(o.value)).map((o) => o.label).join(", ") || `${value.length} picked` : "Pick values…";
  return (
    <details className="relative">
      <summary className={`${small} flex cursor-pointer list-none items-center truncate`}>{text}</summary>
      <div className="absolute left-0 right-0 z-20 mt-1 flex max-h-56 flex-col gap-0.5 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1.5 shadow-lg">
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[13px] hover:bg-gray-50">
            <input
              type="checkbox"
              checked={value.includes(o.value)}
              onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
              className="accent-indigo-600"
            />
            {o.label}
          </label>
        ))}
        {!options.length && <span className="px-2 py-1 text-xs text-gray-500">No values defined.</span>}
      </div>
    </details>
  );
}

function FilterRow({ f, fields, onChange, onRemove }: { f: Filter; fields: CatField[]; onChange: (f: Filter) => void; onRemove: () => void }) {
  const field = fields.find((x) => x.key === f.field);
  const ops = field ? OPS[field.type] : [];
  const op = ops.find((o) => o.op === f.op) ?? ops[0];
  const one = Array.isArray(f.value) ? f.value[0] ?? "" : f.value ?? "";
  const many = Array.isArray(f.value) ? f.value : f.value ? [f.value] : [];
  return (
    <div className="animate-in flex flex-col gap-1.5 rounded-xl border border-gray-200 p-2.5">
      <div className="flex gap-1.5">
        <FieldSelect
          ariaLabel="Filter field"
          fields={fields}
          value={f.field}
          className={`${small} min-w-0 flex-1`}
          onChange={(key) => {
            const t = fields.find((x) => x.key === key)?.type ?? "text";
            onChange({ field: key, op: OPS[t][0].op, value: t === "select" || t === "user" ? [] : t === "date" ? "thisMonth" : "" });
          }}
        />
        <button type="button" aria-label="Remove filter" onClick={onRemove} className="w-8 shrink-0 rounded-lg text-lg text-gray-400 hover:bg-red-50 hover:text-red-700">
          ×
        </button>
      </div>
      <div className="grid grid-cols-[minmax(110px,auto)_1fr] gap-1.5">
        <select
          aria-label="Condition"
          value={op?.op ?? ""}
          onChange={(e) => {
            const next = ops.find((o) => o.op === e.target.value);
            onChange({ ...f, op: e.target.value, value: next?.needs === "many" ? many : next?.needs === "date" ? "thisMonth" : next?.needs === "none" ? undefined : one });
          }}
          className={small}
        >
          {ops.map((o) => (
            <option key={o.op} value={o.op}>{o.label}</option>
          ))}
        </select>
        {op?.needs === "one" && (
          <input
            aria-label="Value"
            type={field?.type === "date" ? "date" : field?.type === "number" || field?.type === "currency" ? "number" : "text"}
            value={one}
            onChange={(e) => onChange({ ...f, value: e.target.value })}
            className={small}
          />
        )}
        {op?.needs === "many" && <MultiPick options={field?.options ?? []} value={many} onChange={(v) => onChange({ ...f, value: v })} />}
        {op?.needs === "date" && (
          <select aria-label="Period" value={one || "thisMonth"} onChange={(e) => onChange({ ...f, value: e.target.value })} className={small}>
            {RELATIVE_DATES.map((d) => (
              <option key={d.value} value={d.value}>{d.label}</option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

function Section({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group border-b border-gray-100 py-3 last:border-0">
      <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-gray-900">
        {title}
        <span aria-hidden className="text-gray-400 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="mt-3 flex flex-col gap-2.5">{children}</div>
    </details>
  );
}

// ---------- The builder (its own page: /reports/[id]/edit) ----------

export function ReportBuilder({ id, initial, initialCatalog }: { id: string; initial: ReportDef; initialCatalog: CatField[] }) {
  const [def, setDef] = useState<ReportDef>(initial);
  const [catalog, setCatalog] = useState<CatField[]>(initialCatalog);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, startSave] = useTransition();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const router = useRouter();
  const seq = useRef(0);

  const set = <K extends keyof ReportDef>(k: K, v: ReportDef[K]) => setDef((d) => ({ ...d, [k]: v }));
  const byKey = useMemo(() => new Map(catalog.map((f) => [f.key, f])), [catalog]);

  // Live preview, a moment after the last change
  useEffect(() => {
    const n = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await previewReport(def);
      if (n !== seq.current) return;
      setLoading(false);
      setPreviewError(res.error ?? null);
      if (res.result) setResult(res.result);
    }, 450);
    return () => clearTimeout(t);
  }, [def]);

  // The report type changed: reload the fields and drop the ones that no longer exist
  const changeType = async (object: ReportObject, related: Related[]) => {
    setDef((d) => ({ ...d, object, related }));
    const next = await catalogFor(object, related);
    const has = new Set(next.map((f) => f.key));
    setCatalog(next);
    setDef((d) => ({
      ...d,
      object,
      related,
      columns: d.columns.filter((c) => has.has(c)),
      filters: d.filters.filter((f) => has.has(f.field)),
      groupBy: d.groupBy && has.has(d.groupBy) ? d.groupBy : null,
      sortBy: d.sortBy && has.has(d.sortBy) ? d.sortBy : null,
      summary: d.summary.field && has.has(d.summary.field) ? d.summary : object === "OPPORTUNITY" ? { field: "amount", fn: "sum" } : {},
    }));
  };

  const moveColumn = (from: number, to: number) => {
    if (from === to || to < 0 || to >= def.columns.length) return;
    const cols = [...def.columns];
    const [c] = cols.splice(from, 1);
    cols.splice(to, 0, c);
    set("columns", cols);
  };

  const save = (closeAfter: boolean) =>
    startSave(async () => {
      const res = await saveReportDef(id, def);
      if (res.error) {
        toast(res.error, "error");
        return;
      }
      toast("Report saved");
      if (closeAfter) router.push(`/reports/${id}`);
      router.refresh();
    });

  const groupField = def.groupBy ? byKey.get(def.groupBy) : undefined;
  const numberFields = (f: CatField) => f.type === "number" || f.type === "currency";
  const childRel = def.related.find((r) => r.rel !== "account");
  const summaryOnMain = Boolean(def.summary.field && !def.summary.field.includes(".") && childRel);
  const mainSingular = OBJECT_LABEL[def.object] === "Opportunities" ? "opportunity" : OBJECT_LABEL[def.object].toLowerCase().replace(/s$/, "");

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-gray-200 bg-[#f7f8fa]/95 py-3 backdrop-blur">
        <input
          aria-label="Report name"
          value={def.name}
          onChange={(e) => set("name", e.target.value)}
          className="min-w-[220px] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-[22px] font-bold tracking-tight outline-none hover:border-gray-200 focus:border-indigo-300 focus:bg-white"
        />
        <span className="text-xs text-gray-500" aria-live="polite">{loading ? "Updating preview…" : "Preview is up to date"}</span>
        <Link href={`/reports/${id}`} className={btnSecondary}>Cancel</Link>
        <button type="button" disabled={saving} onClick={() => save(false)} className={btnSecondary}>Save</button>
        <button type="button" disabled={saving} onClick={() => save(true)} className={btnPrimary}>{saving ? "Saving…" : "Save & run"}</button>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <aside className="flex max-w-[420px] flex-[1_1_340px] flex-col rounded-xl border border-gray-200 bg-white px-4 py-1">
          <Section title="Report type">
            <select aria-label="Report on" value={def.object} onChange={(e) => changeType(e.target.value as ReportObject, [])} className={`${inputCls} font-normal`}>
              {OBJECTS.map((o) => (
                <option key={o} value={o}>{OBJECT_LABEL[o]}</option>
              ))}
            </select>
            <RelatedPicker object={def.object} related={def.related} onChange={(r) => changeType(def.object, r)} />
            <p className="text-xs text-gray-600">Now: <strong>{reportTypeName(def.object, def.related)}</strong></p>
          </Section>

          <Section title={`Columns (${def.columns.length || "default"})`}>
            <ol className="flex flex-col gap-1">
              {def.columns.map((c, i) => (
                <li
                  key={c}
                  draggable
                  onDragStart={() => setDragIndex(i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) moveColumn(dragIndex, i);
                    setDragIndex(null);
                  }}
                  onDragEnd={() => setDragIndex(null)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[13px] ${dragIndex === i ? "border-indigo-300 bg-indigo-50" : "border-gray-200 bg-white"}`}
                >
                  <span aria-hidden className="cursor-grab select-none text-gray-400">⠿</span>
                  <span className="flex-1 truncate">{byKey.get(c)?.label ?? c}</span>
                  <button type="button" aria-label="Move up" onClick={() => moveColumn(i, i - 1)} className="px-1 text-gray-400 hover:text-gray-800">↑</button>
                  <button type="button" aria-label="Move down" onClick={() => moveColumn(i, i + 1)} className="px-1 text-gray-400 hover:text-gray-800">↓</button>
                  <button type="button" aria-label="Remove column" onClick={() => set("columns", def.columns.filter((x) => x !== c))} className="px-1 text-gray-400 hover:text-red-700">×</button>
                </li>
              ))}
            </ol>
            <FieldSelect
              ariaLabel="Add a column"
              fields={catalog}
              value=""
              placeholder="+ Add column…"
              allow={(f) => !def.columns.includes(f.key)}
              onChange={(k) => k && set("columns", [...def.columns, k])}
            />
            {!def.columns.length && <p className="text-xs text-gray-500">No columns picked: the list&apos;s usual columns are shown. Drag to reorder.</p>}
          </Section>

          <Section title={`Filters (${def.filters.length})`}>
            {def.filters.length > 1 && (
              <div className="flex rounded-lg border border-gray-200 p-0.5 text-[13px]" role="radiogroup" aria-label="Filter logic">
                {(["all", "any"] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={def.logic === l}
                    onClick={() => set("logic", l)}
                    className={`flex-1 rounded-md py-1.5 font-semibold ${def.logic === l ? "bg-indigo-600 text-white" : "text-gray-600"}`}
                  >
                    {l === "all" ? "Match all (AND)" : "Match any (OR)"}
                  </button>
                ))}
              </div>
            )}
            {def.filters.map((f, i) => (
              <FilterRow
                key={i}
                f={f}
                fields={catalog}
                onChange={(nf) => set("filters", def.filters.map((x, j) => (j === i ? nf : x)))}
                onRemove={() => set("filters", def.filters.filter((_, j) => j !== i))}
              />
            ))}
            <button
              type="button"
              onClick={() => {
                const first = catalog[0];
                if (first) set("filters", [...def.filters, { field: first.key, op: OPS[first.type][0].op, value: "" }]);
              }}
              className="self-start text-[13px] font-semibold text-indigo-600"
            >
              + Add filter
            </button>
          </Section>

          <Section title="Group & summarize">
            <label className={label}>
              Group rows by
              <FieldSelect
                ariaLabel="Group by"
                fields={catalog}
                value={def.groupBy ?? ""}
                placeholder="No grouping"
                onChange={(v) => setDef((d) => ({ ...d, groupBy: v || null, chart: v ? (d.chart === "table" ? "bar" : d.chart) : "table" }))}
                className={`${inputCls} font-normal`}
              />
            </label>
            {groupField?.type === "date" && (
              <label className={label}>
                Date grouping
                <select value={def.dateBucket ?? "month"} onChange={(e) => set("dateBucket", e.target.value as DateBucket)} className={`${inputCls} font-normal`}>
                  <option value="day">By day</option>
                  <option value="week">By week</option>
                  <option value="month">By month</option>
                  <option value="quarter">By quarter</option>
                  <option value="year">By year</option>
                </select>
              </label>
            )}
            <div className="grid grid-cols-[120px_1fr] gap-2">
              <label className={label}>
                Summary
                <select
                  value={def.summary.field ? def.summary.fn ?? "sum" : ""}
                  onChange={(e) => {
                    const fn = e.target.value as "sum" | "avg" | "min" | "max" | "";
                    if (!fn) set("summary", {});
                    else set("summary", { field: def.summary.field ?? catalog.find(numberFields)?.key, fn });
                  }}
                  className={`${inputCls} font-normal`}
                >
                  <option value="">Count only</option>
                  <option value="sum">Sum</option>
                  <option value="avg">Average</option>
                  <option value="min">Lowest</option>
                  <option value="max">Highest</option>
                </select>
              </label>
              {def.summary.field && (
                <label className={label}>
                  of
                  <FieldSelect ariaLabel="Summary field" fields={catalog} allow={numberFields} value={def.summary.field} onChange={(v) => set("summary", { ...def.summary, field: v })} className={`${inputCls} font-normal`} />
                </label>
              )}
            </div>
            {summaryOnMain && <p className="text-xs text-amber-800">Each {mainSingular} repeats on every related row, so its numbers are counted once per row.</p>}
          </Section>

          <Section title="Sort">
            <div className="grid grid-cols-[1fr_130px] gap-2">
              <FieldSelect ariaLabel="Sort by" fields={catalog} value={def.sortBy ?? ""} placeholder="Newest first" onChange={(v) => set("sortBy", v || null)} className={`${inputCls} font-normal`} />
              <select aria-label="Direction" value={def.sortDir} onChange={(e) => set("sortDir", e.target.value as "asc" | "desc")} disabled={!def.sortBy} className={`${inputCls} font-normal`}>
                <option value="asc">A→Z, low→high</option>
                <option value="desc">Z→A, high→low</option>
              </select>
            </div>
          </Section>

          <Section title="Chart">
            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Chart type">
              {(["bar", "pie", "line", "table"] as ChartKind[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={def.chart === c}
                  onClick={() => set("chart", c)}
                  className={`h-9 rounded-lg border text-[13px] font-semibold ${def.chart === c ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
                >
                  {c === "bar" ? "Bars" : c === "pie" ? "Pie" : c === "line" ? "Line" : "No chart"}
                </button>
              ))}
            </div>
            {def.chart !== "table" && !def.groupBy && <p className="text-xs text-gray-500">Pick “Group rows by” to draw a chart.</p>}
            {def.chart === "line" && def.groupBy && groupField?.type !== "date" && <p className="text-xs text-gray-500">Lines read best when grouped by a date.</p>}
          </Section>

          <Section title="Details" defaultOpen={false}>
            <label className={label}>Folder<input value={def.folder} onChange={(e) => set("folder", e.target.value)} className={`${inputCls} font-normal`} /></label>
            <label className="flex items-center gap-2.5 text-sm">
              <input type="checkbox" checked={def.shared} onChange={(e) => set("shared", e.target.checked)} className="h-4 w-4 accent-indigo-600" />
              Share with everyone (each person only sees records they have access to)
            </label>
          </Section>
        </aside>

        <div className={`flex min-w-0 flex-[999_1_560px] flex-col gap-3 transition-opacity ${loading && result ? "opacity-70" : ""}`}>
          {previewError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{previewError}</p>}
          {result ? (
            <ReportResultView
              result={result}
              chart={def.chart}
              groupLabel={groupField?.label ?? null}
              objectLabel={OBJECT_LABEL[def.object]}
              sortBy={def.sortBy}
              sortDir={def.sortDir}
              maxRows={50}
              preview
            />
          ) : (
            <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
          )}
        </div>
      </div>
    </div>
  );
}
