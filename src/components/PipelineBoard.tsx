"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "./Toast";
import type { Stage } from "@prisma/client";
import { moveOpportunity } from "@/lib/actions";
import { money } from "@/lib/format";

export type BoardCard = { id: string; name: string; account: string; amount: number; stage: Stage; nextStep: string };

const COLUMNS: { stage: Stage; label: string; dot: string }[] = [
  { stage: "QUALIFICATION", label: "Qualification", dot: "bg-indigo-300" },
  { stage: "CONTACTED", label: "Contacted", dot: "bg-indigo-400" },
  { stage: "PROPOSAL", label: "Proposal sent", dot: "bg-indigo-500" },
  { stage: "NEGOTIATION", label: "Negotiation", dot: "bg-indigo-700" },
  { stage: "WON", label: "Won", dot: "bg-green-600" },
];

export function PipelineBoard({ cards }: { cards: BoardCard[] }) {
  const [, startTransition] = useTransition();
  const [dragging, setDragging] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<Stage | null>(null);
  // Move the card on screen immediately; the server catches up.
  const [optimistic, move] = useOptimistic(cards, (state, m: { id: string; stage: Stage }) =>
    state.map((c) => (c.id === m.id ? { ...c, stage: m.stage } : c)),
  );

  const drop = (e: React.DragEvent, stage: Stage) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain");
    setOverCol(null);
    setDragging(null);
    if (!id || optimistic.find((c) => c.id === id)?.stage === stage) return;
    startTransition(async () => {
      move({ id, stage });
      await moveOpportunity(id, stage);
      toast(`Moved to ${COLUMNS.find((c) => c.stage === stage)?.label}`);
    });
  };

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex w-max items-start gap-3.5">
        {COLUMNS.map((col) => {
          const list = optimistic.filter((c) => c.stage === col.stage);
          return (
            <section
              key={col.stage}
              aria-label={col.label}
              onDragOver={(e) => {
                e.preventDefault();
                if (overCol !== col.stage) setOverCol(col.stage);
              }}
              onDragLeave={() => setOverCol(null)}
              onDrop={(e) => drop(e, col.stage)}
              className={`flex w-64 flex-col gap-2.5 rounded-xl p-3 transition-all duration-200 ${overCol === col.stage ? "bg-indigo-50 ring-2 ring-indigo-300" : "bg-[#f1f2f5]"}`}
            >
              <div className="flex items-center gap-2 px-1 pt-1">
                <span className={`h-2.5 w-2.5 rounded-full ${col.dot}`} />
                <h2 className="flex-1 text-sm font-semibold">
                  {col.label} <span className="font-medium text-gray-500">· {list.length}</span>
                </h2>
                <span className="text-[13px] font-medium text-gray-600">{money(list.reduce((s, c) => s + c.amount, 0))}</span>
              </div>
              {list.map((c) => (
                <article
                  key={c.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", c.id);
                    setDragging(c.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                  className={`lift animate-in flex cursor-grab flex-col gap-2 rounded-[10px] border border-gray-200 bg-white p-3.5 active:cursor-grabbing ${dragging === c.id ? "rotate-1 opacity-50" : ""}`}
                >
                  <div className="flex justify-between gap-2 text-sm font-semibold">
                    <Link href={`/opportunities/${c.id}`}>{c.name}</Link>
                    <span>{money(c.amount)}</span>
                  </div>
                  <div className="text-[13px] text-gray-600">{c.account}</div>
                  {c.nextStep && <div className="border-t border-gray-100 pt-2 text-xs text-gray-500">{c.nextStep}</div>}
                </article>
              ))}
              {!list.length && <div className="rounded-[10px] border border-dashed border-gray-300 p-4 text-center text-xs text-gray-500">Drop here</div>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
