// One-off repair: the first email import named some accounts after the domain ending
// ("Gov", "Com") and merged different companies into them. This regroups every contact
// from the import under one account per email domain, with a proper name.
// Run: npm run db:fix-import
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function companyName(domain: string) {
  const parts = domain.toLowerCase().split(".");
  if (parts.length > 2 && parts[parts.length - 1].length === 2 && /^(com|co|org|net|gov|edu|ac|or|ne|go|gob|gv|nic|mil)$/.test(parts[parts.length - 2])) parts.splice(-2, 2);
  else parts.splice(-1, 1);
  const base = parts[parts.length - 1] ?? domain;
  return base.split(/[-_]+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

async function main() {
  const imported = await db.account.findMany({ where: { source: "Email import" }, include: { contacts: { select: { id: true, email: true, ownerId: true } } } });
  const byDomain = new Map<string, string>();
  let moved = 0;
  let created = 0;
  for (const acc of imported) {
    for (const c of acc.contacts) {
      const domain = c.email?.split("@")[1]?.toLowerCase();
      if (!domain) continue;
      let target = byDomain.get(domain);
      if (!target) {
        const name = companyName(domain);
        const exact = await db.account.findFirst({ where: { website: { equals: domain, mode: "insensitive" }, name } });
        const a = exact ?? (await db.account.create({ data: { name, website: domain, source: "Email import", ownerId: c.ownerId } }));
        if (!exact) created++;
        target = a.id;
        byDomain.set(domain, target);
      }
      if (target !== acc.id) {
        await db.contact.update({ where: { id: c.id }, data: { accountId: target } });
        await db.activity.updateMany({ where: { contactId: c.id, accountId: acc.id }, data: { accountId: target } });
        moved++;
      }
    }
  }
  // Remove import accounts that are now empty
  let removed = 0;
  for (const acc of imported) {
    const [contacts, opps, acts] = await Promise.all([
      db.contact.count({ where: { accountId: acc.id } }),
      db.opportunity.count({ where: { accountId: acc.id } }),
      db.activity.count({ where: { accountId: acc.id } }),
    ]);
    if (!contacts && !opps && !acts) {
      await db.account.delete({ where: { id: acc.id } });
      removed++;
    }
  }
  console.log(`Moved ${moved} contacts, created ${created} accounts, removed ${removed} empty accounts.`);
}

main().finally(() => db.$disconnect());
