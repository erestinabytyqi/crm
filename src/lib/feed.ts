import type { FeedItem } from "@/components/ActivityFeed";
import { ago, fullName } from "./format";
import type { ActivityWithLinks } from "./queries";

/** Turns a database activity into what the activity list and its pop-up show. */
export function toFeedItem(a: ActivityWithLinks, currentUserId: string): FeedItem {
  const who = a.contact ? fullName(a.contact) : a.lead ? fullName(a.lead) : null;
  const parts =
    a.type === "EMAIL"
      ? [a.direction === "RECEIVED" ? `From ${a.fromAddress ?? who ?? "contact"} to you` : `From you${who ? ` to ${who}` : ""}`, a.campaign ? `AI campaign “${a.campaign.name}”` : null]
      : [who ? `With ${who}` : null, "Logged by you"];
  const links = [
    a.contact && { label: `Contact: ${fullName(a.contact)}`, href: `/contacts/${a.contact.id}` },
    a.lead && { label: `Lead: ${fullName(a.lead)}`, href: `/leads/${a.lead.id}` },
    a.account && { label: `Account: ${a.account.name}`, href: `/accounts/${a.account.id}` },
    a.opportunity && { label: `Opportunity: ${a.opportunity.name}`, href: `/opportunities/${a.opportunity.id}` },
  ].filter(Boolean) as { label: string; href: string }[];

  return {
    id: a.id,
    type: a.type,
    direction: a.direction,
    status: a.status,
    subject: a.status === "BOUNCED" ? `Email bounced: ${a.subject}` : a.subject,
    description: a.description,
    body: a.body,
    meta: parts.filter(Boolean).join(" · "),
    when: ago(a.occurredAt),
    fullDate: a.occurredAt.toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" }),
    from: a.fromAddress,
    to: a.toAddress,
    links,
    comments: a.comments.map((c) => ({
      id: c.id,
      author: c.author.name,
      mine: c.author.id === currentUserId,
      body: c.body,
      mentioned: c.mentionedUserIds,
      when: ago(c.createdAt),
      fullDate: c.createdAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }),
    })),
  };
}
