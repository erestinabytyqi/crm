"use server";

import { revalidatePath } from "next/cache";
import { db } from "./db";
import { can, reachesOwner, requireAccess, type Access } from "./permissions";

export type CommentState = { error?: string; ok?: boolean };

const RECORD_HREF = /^\/(leads|accounts|contacts|opportunities)\/[A-Za-z0-9_-]+$/;
const OBJECT_OF = { leads: "LEAD", accounts: "ACCOUNT", contacts: "CONTACT", opportunities: "OPPORTUNITY" } as const;

/** You can comment on an activity if you can see at least one record it belongs to. */
async function loadVisibleActivity(access: Access, activityId: string) {
  const a = await db.activity.findUnique({
    where: { id: activityId },
    select: {
      id: true,
      subject: true,
      lead: { select: { ownerId: true } },
      contact: { select: { ownerId: true } },
      account: { select: { ownerId: true } },
      opportunity: { select: { ownerId: true } },
    },
  });
  if (!a) return null;
  const visible =
    (a.lead && can(access, "LEAD", "read") && reachesOwner(access, a.lead.ownerId)) ||
    (a.contact && can(access, "CONTACT", "read") && reachesOwner(access, a.contact.ownerId)) ||
    (a.account && can(access, "ACCOUNT", "read") && reachesOwner(access, a.account.ownerId)) ||
    (a.opportunity && can(access, "OPPORTUNITY", "read") && reachesOwner(access, a.opportunity.ownerId));
  return visible ? a : null;
}

export async function addComment(activityId: string, recordHref: string, body: string, mentionIds: string[]): Promise<CommentState> {
  const access = await requireAccess();
  const text = body.trim();
  if (!text) return { error: "Write a comment first." };
  if (text.length > 2000) return { error: "Keep comments under 2,000 characters." };
  if (!RECORD_HREF.test(recordHref)) return { error: "Unknown record." };
  const slug = recordHref.split("/")[1] as keyof typeof OBJECT_OF;
  if (!can(access, OBJECT_OF[slug], "read")) return { error: "You can't see this record." };

  const activity = await loadVisibleActivity(access, activityId);
  if (!activity) return { error: "This activity doesn't exist or you can't see it." };

  // Only real, active coworkers can be tagged (and not yourself).
  const tagged = await db.user.findMany({
    where: { id: { in: [...new Set(mentionIds)].filter((id) => id !== access.userId) }, active: true },
    select: { id: true },
  });

  const snippet = text.length > 80 ? `${text.slice(0, 77)}…` : text;
  await db.$transaction([
    db.activityComment.create({ data: { activityId, authorId: access.userId, body: text, mentionedUserIds: tagged.map((u) => u.id) } }),
    db.notification.createMany({
      data: tagged.map((u) => ({
        userId: u.id,
        message: `${access.name} tagged you on “${activity.subject}”: ${snippet}`,
        href: `${recordHref}?activity=${activityId}`,
      })),
    }),
  ]);
  revalidatePath(recordHref);
  revalidatePath(`${recordHref}/activity`);
  return { ok: true };
}

export async function deleteComment(commentId: string, recordHref: string): Promise<CommentState> {
  const access = await requireAccess();
  const c = await db.activityComment.findUnique({ where: { id: commentId } });
  if (!c || (c.authorId !== access.userId && !access.manageUsers)) return { error: "You can only delete your own comments." };
  await db.activityComment.delete({ where: { id: commentId } });
  if (RECORD_HREF.test(recordHref)) {
    revalidatePath(recordHref);
    revalidatePath(`${recordHref}/activity`);
  }
  return { ok: true };
}

export async function markNotificationRead(id: string) {
  const access = await requireAccess();
  await db.notification.updateMany({ where: { id, userId: access.userId }, data: { read: true } });
  revalidatePath("/", "layout");
}

export async function markAllNotificationsRead() {
  const access = await requireAccess();
  await db.notification.updateMany({ where: { userId: access.userId, read: false }, data: { read: true } });
  revalidatePath("/", "layout");
}

/** Delete a logged activity (and its comments). Needs edit rights on a record it belongs to. */
export async function deleteActivity(activityId: string, recordHref: string): Promise<CommentState> {
  const access = await requireAccess();
  const a = await db.activity.findUnique({
    where: { id: activityId },
    select: {
      lead: { select: { ownerId: true } },
      contact: { select: { ownerId: true } },
      account: { select: { ownerId: true } },
      opportunity: { select: { ownerId: true } },
    },
  });
  if (!a) return { error: "This activity no longer exists." };
  const allowed =
    (a.lead && can(access, "LEAD", "edit") && reachesOwner(access, a.lead.ownerId)) ||
    (a.contact && can(access, "CONTACT", "edit") && reachesOwner(access, a.contact.ownerId)) ||
    (a.account && can(access, "ACCOUNT", "edit") && reachesOwner(access, a.account.ownerId)) ||
    (a.opportunity && can(access, "OPPORTUNITY", "edit") && reachesOwner(access, a.opportunity.ownerId));
  if (!allowed) return { error: "You can't delete this activity." };
  await db.activity.delete({ where: { id: activityId } });
  await db.auditLog.create({ data: { userId: access.userId, action: "activity.delete", detail: activityId } }).catch(() => {});
  if (RECORD_HREF.test(recordHref)) {
    revalidatePath(recordHref);
    revalidatePath(`${recordHref}/activity`);
  }
  return { ok: true };
}
