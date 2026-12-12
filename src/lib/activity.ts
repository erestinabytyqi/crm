import "server-only";
import type { ActivityStatus, ActivityType, EmailDirection, Prisma } from "@prisma/client";
import { db } from "./db";

export type NewActivity = {
  type: ActivityType;
  subject: string;
  description?: string | null;
  body?: string | null;
  direction?: EmailDirection | null;
  status?: ActivityStatus | null;
  fromAddress?: string | null;
  toAddress?: string | null;
  messageId?: string | null;
  occurredAt?: Date;
  leadId?: string | null;
  accountId?: string | null;
  contactId?: string | null;
  opportunityId?: string | null;
  campaignId?: string | null;
};

/**
 * The single entry point for logging activity: used by the "Log activity"
 * form now, and by Gmail / Outlook sync later. It also keeps the contact's
 * "last contacted", "last reply" and bounce flag up to date.
 */
export async function recordActivity(input: NewActivity) {
  const when = input.occurredAt ?? new Date();

  return db.$transaction(async (tx) => {
    // Same email synced twice? Keep the first one.
    if (input.messageId) {
      const existing = await tx.activity.findUnique({ where: { messageId: input.messageId } });
      if (existing) return existing;
    }

    // Logging on a contact also shows the activity on its account.
    let accountId = input.accountId ?? null;
    if (input.contactId && !accountId) {
      const c = await tx.contact.findUnique({ where: { id: input.contactId }, select: { accountId: true } });
      accountId = c?.accountId ?? null;
    }

    const activity = await tx.activity.create({ data: { ...input, accountId, occurredAt: when } });

    if (input.contactId) {
      const update: Prisma.ContactUpdateInput = {};
      if (input.status === "BOUNCED") {
        update.emailStatus = "BOUNCED";
        update.bouncedAt = when;
        update.bounceReason = input.description ?? "Email could not be delivered";
        update.emailOptIn = false;
      } else if (input.type === "EMAIL" && input.direction === "RECEIVED") {
        update.lastRepliedAt = when;
      } else if (input.type !== "NOTE") {
        update.lastContactedAt = when;
      }
      if (Object.keys(update).length) await tx.contact.update({ where: { id: input.contactId }, data: update });
    }
    return activity;
  });
}
