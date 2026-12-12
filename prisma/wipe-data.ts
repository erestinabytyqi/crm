// Deletes ALL business records (leads, accounts, contacts, opportunities, activities,
// campaigns, lists, reports, dashboards, calendar events, notifications).
// Keeps: users, roles, permission sets, sessions, audit log, custom fields, list views,
// page layouts, campaign types, settings and mailbox connections.
// Run: npm run db:wipe -- --yes
import { PrismaClient } from "@prisma/client";

if (!process.argv.includes("--yes")) {
  console.log("This permanently deletes all CRM records. Run again with:  npm run db:wipe -- --yes");
  process.exit(1);
}

const db = new PrismaClient();

async function main() {
  const result = await db.$transaction([
    db.notification.deleteMany(),
    db.activityComment.deleteMany(),
    db.activity.deleteMany(),
    db.campaignRecipient.deleteMany(),
    db.campaignStep.deleteMany(),
    db.campaignList.deleteMany(),
    db.marketingListMember.deleteMany(),
    db.marketingList.deleteMany(),
    db.campaign.deleteMany(),
    db.opportunityContact.deleteMany(),
    db.opportunity.deleteMany(),
    db.contact.deleteMany(),
    db.account.deleteMany(),
    db.lead.deleteMany(),
    db.calendarEvent.deleteMany(),
    db.report.deleteMany(),
    db.dashboard.deleteMany(),
  ]);
  const names = ["notifications", "comments", "activities", "campaign recipients", "campaign steps", "campaign lists", "list members", "lists", "campaigns", "opportunity contacts", "opportunities", "contacts", "accounts", "leads", "calendar events", "reports", "dashboards"];
  result.forEach((r, i) => console.log(`Deleted ${r.count} ${names[i]}`));
  console.log("Done. Your login, users, roles, permissions, fields and settings are untouched.");
}

main().finally(() => db.$disconnect());
