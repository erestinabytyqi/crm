"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useRef, useState, useTransition } from "react";
import { addComment, deleteComment } from "@/lib/comment-actions";
import { toast } from "./Toast";

export type FeedComment = { id: string; author: string; mine: boolean; body: string; mentioned: string[]; when: string; fullDate: string };
type User = { id: string; name: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const initials = (n: string) => n.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

/** Shows "@Name" of tagged people as a highlighted chip. */
function Body({ text, mentioned, users }: { text: string; mentioned: string[]; users: User[] }) {
  const names = users.filter((u) => mentioned.includes(u.id)).map((u) => u.name);
  if (!names.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(@(?:${names.map(escape).join("|")}))`, "g"));
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("@") && names.includes(p.slice(1)) ? (
          <span key={i} className="rounded bg-indigo-50 px-1 font-semibold text-indigo-700">{p}</span>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

export function CommentThread({ activityId, recordHref, comments, users, currentUserId }: { activityId: string; recordHref: string; comments: FeedComment[]; users: User[]; currentUserId: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [tagged, setTagged] = useState<User[]>([]);
  const [query, setQuery] = useState<string | null>(null); // text after "@" while choosing someone
  const [highlight, setHighlight] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);

  const others = useMemo(() => users.filter((u) => u.id !== currentUserId), [users, currentUserId]);
  const suggestions = query === null ? [] : others.filter((u) => u.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);

  const onChange = (value: string) => {
    setText(value);
    const caret = box.current?.selectionStart ?? value.length;
    const m = /(^|\s)@([^\s@]*)$/.exec(value.slice(0, caret));
    setQuery(m ? m[2] : null);
    setHighlight(0);
  };

  const pick = (u: User) => {
    const el = box.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([^\s@]*)$/, `@${u.name} `);
    const next = before + text.slice(caret);
    setText(next);
    setTagged((t) => (t.some((x) => x.id === u.id) ? t : [...t, u]));
    setQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(before.length, before.length);
    });
  };

  const submit = () => {
    const mentionIds = tagged.filter((u) => text.includes(`@${u.name}`)).map((u) => u.id);
    start(async () => {
      const res = await addComment(activityId, recordHref, text, mentionIds);
      if (res.error) return setError(res.error);
      setError(null);
      setText("");
      setTagged([]);
      toast(mentionIds.length ? `Comment posted, ${mentionIds.length} ${mentionIds.length === 1 ? "person" : "people"} notified` : "Comment posted");
      router.refresh();
    });
  };

  const remove = (id: string) =>
    start(async () => {
      const res = await deleteComment(id, recordHref);
      if (res.error) toast(res.error, "error");
      router.refresh();
    });

  return (
    <section className="flex flex-col gap-3 border-t border-gray-100 pt-4" aria-label="Comments">
      <h4 className="text-sm font-semibold">Comments {comments.length > 0 && <span className="font-normal text-gray-500">· {comments.length}</span>}</h4>

      <ul className="flex flex-col gap-3">
        {comments.map((c) => (
          <li key={c.id} className="animate-in flex gap-2.5">
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-800">{initials(c.author)}</span>
            <div className="min-w-0 flex-1 rounded-xl bg-gray-50 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold">{c.author}{c.mine && <span className="font-normal text-gray-500"> (you)</span>}</span>
                <span className="text-[11px] text-gray-500" title={c.fullDate}>{c.when}</span>
              </div>
              <p className="mt-0.5 whitespace-pre-line text-[13px] leading-relaxed text-gray-800">
                <Body text={c.body} mentioned={c.mentioned} users={users} />
              </p>
              {c.mine && (
                <button onClick={() => remove(c.id)} className="mt-1 text-[11px] font-medium text-gray-500 hover:text-red-700">Delete</button>
              )}
            </div>
          </li>
        ))}
        {!comments.length && <li className="text-[13px] text-gray-500">No comments yet. Type @ to tag a coworker.</li>}
      </ul>

      <div className="relative">
        <label className="sr-only" htmlFor={`comment-${activityId}`}>Write a comment</label>
        <textarea
          id={`comment-${activityId}`}
          ref={box}
          value={text}
          rows={2}
          placeholder="Write a comment… type @ to tag someone"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (suggestions.length) {
              if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); return; }
              if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); return; }
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pick(suggestions[highlight]); return; }
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setQuery(null); return; }
            }
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) submit();
          }}
          className="w-full resize-y rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"
        />
        {suggestions.length > 0 && (
          <ul role="listbox" aria-label="Tag a coworker" className="animate-in absolute bottom-full left-0 z-10 mb-1 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
            {suggestions.map((u, i) => (
              <li key={u.id} role="option" aria-selected={i === highlight}>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); pick(u); }}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${i === highlight ? "bg-indigo-50 text-indigo-800" : "hover:bg-gray-50"}`}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-800">{initials(u.name)}</span>
                  {u.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center gap-2">
        {tagged.filter((u) => text.includes(`@${u.name}`)).length > 0 && (
          <span className="text-xs text-gray-500">Will notify: {tagged.filter((u) => text.includes(`@${u.name}`)).map((u) => u.name).join(", ")}</span>
        )}
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
        <span className="flex-1" />
        <button
          type="button"
          onClick={submit}
          disabled={pending || !text.trim()}
          className="h-9 rounded-lg bg-indigo-600 px-3.5 text-[13px] font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Posting…" : "Comment"}
        </button>
      </div>
    </section>
  );
}
