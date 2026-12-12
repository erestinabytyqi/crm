import Link from "next/link";
import { Icon, ICONS } from "./ui";
import { ViewPicker } from "./ViewPicker";

type Props = {
  slug: string;
  placeholder: string;
  q?: string;
  view?: string;
  status?: string;
  views: { id: string; name: string }[];
  allLabel: string;
};

/** View picker + search + New list. Search is a plain GET form: fast and works without JavaScript. */
export function ListToolbar({ slug, placeholder, q, view, status, views, allLabel }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <ViewPicker slug={slug} views={views} current={view} allLabel={allLabel} />
      <form className="flex min-w-[200px] flex-[0_1_420px]" role="search">
        {view && <input type="hidden" name="view" value={view} />}
        {status && <input type="hidden" name="status" value={status} />}
        <label className="flex h-10 w-full items-center gap-2 rounded-[10px] border border-gray-200 bg-white px-3 text-gray-500 focus-within:border-indigo-400">
          <Icon d={ICONS.search} size={16} />
          <span className="sr-only">Search</span>
          <input type="search" name="q" defaultValue={q} placeholder={placeholder} className="w-full bg-transparent text-sm text-gray-900 outline-none" />
        </label>
      </form>
      <Link href={`/${slug}/views/new`} scroll={false} className="flex h-10 items-center gap-1.5 rounded-[10px] border border-dashed border-indigo-300 px-3 text-[13px] font-semibold text-indigo-600 hover:border-indigo-500 hover:bg-indigo-50">
        <Icon d={ICONS.plus} size={14} />
        New list
      </Link>
    </div>
  );
}
