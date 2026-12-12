"use client";

import { useState } from "react";

/**
 * Charts for reports, drawn as plain SVG.
 * Bars and lines use one hue (one series); the pie uses the fixed categorical
 * order and folds anything past 6 slices into "Other". Every chart has a hover
 * read-out, and the table under it is the accessible view of the same numbers.
 */

export type ChartPoint = { label: string; value: number; display: string; count: number };

const SERIES = "#4f46e5"; // indigo-600, the app's accent
const CATEGORICAL = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];
const OTHER = "#9ca3af";
const GRID = "#eef0f3";
const AXIS_TEXT = "#6b7280";

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

const compact = (n: number) => new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(n);

function Tooltip({ x, y, title, lines }: { x: string; y: string; title: string; lines: string[] }) {
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-[120px] -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg"
      style={{ left: x, top: y }}
    >
      <div className="font-semibold text-gray-900">{title}</div>
      {lines.map((l) => (
        <div key={l} className="text-gray-600">{l}</div>
      ))}
    </div>
  );
}

function BarChart({ data, measure }: { data: ChartPoint[]; measure: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 280;
  const pad = { l: 52, r: 12, t: 12, b: 64 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const slot = iw / Math.max(1, data.length);
  const bw = Math.max(4, Math.min(48, slot - 2));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const rotate = data.length > 8;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Bar chart of ${measure}`}>
        {ticks.map((t) => {
          const y = pad.t + ih - (t / max) * ih;
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke={GRID} />
              <text x={pad.l - 8} y={y + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{compact(t)}</text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const h = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * ih);
          const x = pad.l + i * slot + (slot - bw) / 2;
          const y = pad.t + ih - h;
          const r = Math.min(4, bw / 2, h);
          const label = d.label.length > 16 ? `${d.label.slice(0, 15)}…` : d.label;
          return (
            <g key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" />
              <path
                d={`M${x},${pad.t + ih} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${pad.t + ih} Z`}
                fill={SERIES}
                opacity={hover === null || hover === i ? 1 : 0.45}
                className="transition-opacity"
              />
              <text
                x={x + bw / 2}
                y={pad.t + ih + 16}
                fontSize="11"
                fill={AXIS_TEXT}
                textAnchor={rotate ? "end" : "middle"}
                transform={rotate ? `rotate(-35 ${x + bw / 2} ${pad.t + ih + 16})` : undefined}
              >
                {label}
              </text>
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} stroke="#d1d5db" />
      </svg>
      {hover !== null && data[hover] && (
        <Tooltip
          x={`${((pad.l + hover * slot + slot / 2) / W) * 100}%`}
          y={`${((pad.t + ih - (data[hover].value / max) * ih) / H) * 100}%`}
          title={data[hover].label}
          lines={[`${measure}: ${data[hover].display}`, ...(measure !== "Records" ? [`${data[hover].count} records`] : [])]}
        />
      )}
    </div>
  );
}

function LineChart({ data, measure }: { data: ChartPoint[]; measure: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 260;
  const pad = { l: 52, r: 16, t: 14, b: 40 };
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (data.length <= 1 ? iw / 2 : (i / (data.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d.value)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const every = Math.ceil(data.length / 8);
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Line chart of ${measure}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          let best = 0;
          data.forEach((_, i) => {
            if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
          });
          setHover(data.length ? best : null);
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) =>
          i % every === 0 ? (
            <text key={d.label} x={x(i)} y={H - 14} textAnchor="middle" fontSize="11" fill={AXIS_TEXT}>{d.label}</text>
          ) : null,
        )}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#9ca3af" strokeDasharray="3 3" />}
        <path d={path} fill="none" stroke={SERIES} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <circle key={d.label} cx={x(i)} cy={y(d.value)} r={hover === i ? 5 : 4} fill={SERIES} stroke="#fff" strokeWidth="2" />
        ))}
      </svg>
      {hover !== null && data[hover] && (
        <Tooltip
          x={`${(x(hover) / W) * 100}%`}
          y={`${(y(data[hover].value) / H) * 100}%`}
          title={data[hover].label}
          lines={[`${measure}: ${data[hover].display}`, ...(measure !== "Records" ? [`${data[hover].count} records`] : [])]}
        />
      )}
    </div>
  );
}

function PieChart({ data, measure, format }: { data: ChartPoint[]; measure: string; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const positive = data.filter((d) => d.value > 0);
  const slices = positive.length > 6
    ? [...positive.slice(0, 5), { label: "Other", value: positive.slice(5).reduce((s, d) => s + d.value, 0), count: positive.slice(5).reduce((s, d) => s + d.count, 0), display: "" }]
    : positive;
  const total = slices.reduce((s, d) => s + d.value, 0) || 1;
  const R = 100;
  const r = 62;
  let angle = -Math.PI / 2;
  const arcs = slices.map((d, i) => {
    const a0 = angle;
    const sweep = (d.value / total) * Math.PI * 2;
    angle += sweep;
    const a1 = angle - (slices.length > 1 ? 0.012 : 0); // small surface gap between slices
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (rad: number, a: number) => `${120 + rad * Math.cos(a)},${120 + rad * Math.sin(a)}`;
    const full = slices.length === 1;
    const dPath = full
      ? `M120,${120 - R} A${R},${R} 0 1 1 119.99,${120 - R} L119.99,${120 - r} A${r},${r} 0 1 0 120,${120 - r} Z`
      : `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`;
    return { d, i, dPath, color: d.label === "Other" && positive.length > 6 ? OTHER : CATEGORICAL[i % CATEGORICAL.length] };
  });
  const shown = hover !== null ? slices[hover] : null;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 240 240" className="h-[220px] w-[220px] shrink-0" role="img" aria-label={`Pie chart of ${measure}`}>
        {arcs.map((a) => (
          <path
            key={a.d.label}
            d={a.dPath}
            fill={a.color}
            opacity={hover === null || hover === a.i ? 1 : 0.4}
            onMouseEnter={() => setHover(a.i)}
            onMouseLeave={() => setHover(null)}
            className="transition-opacity"
          />
        ))}
        <text x="120" y="114" textAnchor="middle" fontSize="12" fill={AXIS_TEXT}>{shown ? shown.label.slice(0, 16) : measure}</text>
        <text x="120" y="134" textAnchor="middle" fontSize="16" fontWeight="600" fill="#111827">
          {format(shown ? shown.value : total)}
        </text>
      </svg>
      <ul className="flex min-w-[200px] flex-1 flex-col gap-1.5 text-sm">
        {arcs.map((a) => (
          <li
            key={a.d.label}
            onMouseEnter={() => setHover(a.i)}
            onMouseLeave={() => setHover(null)}
            className={`flex items-center gap-2.5 rounded-md px-1.5 py-0.5 ${hover === a.i ? "bg-gray-50" : ""}`}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: a.color }} />
            <span className="flex-1 truncate">{a.d.label}</span>
            <span className="font-semibold text-gray-900">{format(a.d.value)}</span>
            <span className="w-10 text-right text-xs text-gray-500">{Math.round((a.d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReportChart({ kind, data, measure, currency }: { kind: "bar" | "pie" | "line"; data: ChartPoint[]; measure: string; currency: boolean }) {
  const format = (n: number) =>
    currency ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n) : n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
  if (!data.length) return <p className="py-8 text-center text-sm text-gray-500">No data to chart.</p>;
  if (kind === "pie") return <PieChart data={data} measure={measure} format={format} />;
  if (kind === "line") return <LineChart data={data} measure={measure} />;
  return <BarChart data={data} measure={measure} />;
}
