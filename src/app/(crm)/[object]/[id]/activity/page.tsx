import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityFeed } from "@/components/ActivityFeed";
import { TrackRecord } from "@/components/OpenRecords";
import { PageHeader } from "@/components/ui";
import { toFeedItem } from "@/lib/feed";
import { getObject } from "@/lib/objects";
import { can, requireAccess } from "@/lib/permissions";
import { coworkers, getActivities, getRecord } from "@/lib/queries";

// Every activity for one record, newest first. Click one to open it.
export default async function AllActivityPage({ params }: { params: Promise<{ object: string; id: string }> }) {
  const { object, id } = await params;
  const cfg = getObject(object);
  if (!cfg) notFound();
  const access = await requireAccess();
  const row = await getRecord(access, cfg, id);
  if (!row) notFound();
  const [{ items, total }, users] = await Promise.all([getActivities(cfg, id, 1000), coworkers()]);
  const title = cfg.title(row);

  return (
    <>
      <TrackRecord href={`/${cfg.slug}/${id}`} label={title} kind={cfg.singular} />
      <div>
        <Link href={`/${cfg.slug}/${id}`} className="text-[13px] font-medium text-indigo-600">← {title}</Link>
      </div>
      <PageHeader title="All activity" subtitle={`${total} ${total === 1 ? "activity" : "activities"} for ${title}`} />
      <section className="max-w-[900px] rounded-xl border border-gray-200 bg-white p-5">
        <ActivityFeed items={items.map((a) => toFeedItem(a, access.userId))} recordHref={`/${cfg.slug}/${id}`} users={users} currentUserId={access.userId} canDelete={can(access, cfg.key, "edit")} />
      </section>
    </>
  );
}
