// Sample data so the app isn't empty on first run: `npm run db:seed`
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);

async function main() {
  // Start clean (sample data only, safe to run again).
  await db.$transaction([
    db.activity.deleteMany(), db.campaignRecipient.deleteMany(), db.campaignStep.deleteMany(), db.campaign.deleteMany(),
    db.opportunityContact.deleteMany(), db.opportunity.deleteMany(), db.contact.deleteMany(), db.account.deleteMany(),
    db.lead.deleteMany(), db.fieldDefinition.deleteMany(), db.listView.deleteMany(),
  ]);

  const nova = await db.account.create({ data: { name: "Nova Dental", industry: "Healthcare", city: "Prishtina", country: "Kosovo", website: "novadental.example", employees: 12, source: "LinkedIn", custom: { preferredLanguage: "Albanian" } } });
  const peak = await db.account.create({ data: { name: "Peak Logistics", industry: "Logistics", city: "Munich", country: "Germany", source: "Referral" } });
  const urban = await db.account.create({ data: { name: "Urban Fit Studio", industry: "Fitness", city: "Vienna", country: "Austria", source: "Website form" } });
  const alpin = await db.account.create({ data: { name: "Alpin Consulting", type: "CUSTOMER", industry: "Consulting", city: "Zurich", country: "Switzerland" } });
  const dardan = await db.account.create({ data: { name: "Dardan Auto", type: "CUSTOMER", industry: "Automotive", city: "Prizren", country: "Kosovo" } });

  const arta = await db.contact.create({ data: { firstName: "Arta", lastName: "Shala", title: "Owner", email: "arta@novadental.example", language: "Albanian, English", accountId: nova.id, lastContactedAt: daysAgo(2), lastRepliedAt: daysAgo(0) } });
  const drita = await db.contact.create({ data: { firstName: "Drita", lastName: "Berisha", title: "Office manager", email: "drita@novadental.example", accountId: nova.id, emailStatus: "BOUNCED", bouncedAt: daysAgo(2), bounceReason: "Address does not exist", emailOptIn: false, lastContactedAt: daysAgo(2) } });
  const jonas = await db.contact.create({ data: { firstName: "Jonas", lastName: "Weber", title: "IT lead", email: "j.weber@peak.example", accountId: peak.id, lastContactedAt: daysAgo(0) } });
  const lea = await db.contact.create({ data: { firstName: "Lea", lastName: "Krasniqi", title: "Founder", email: "lea@urbanfit.example", accountId: urban.id, lastContactedAt: daysAgo(1), lastRepliedAt: daysAgo(1) } });
  await db.contact.create({ data: { firstName: "Sara", lastName: "Meier", title: "Head of Sales", email: "sara@alpin.example", accountId: alpin.id, lastContactedAt: daysAgo(7) } });
  await db.contact.create({ data: { firstName: "Besnik", lastName: "Gashi", title: "Owner", email: "besnik@dardan.example", accountId: dardan.id } });

  const website = await db.opportunity.create({ data: { name: "New clinic website", accountId: nova.id, stage: "PROPOSAL", amount: 4800, probability: 60, closeDate: inDays(35), service: "Website", nextStep: "Follow up on quote", contacts: { create: [{ contactId: arta.id, role: "Decision maker" }, { contactId: drita.id, role: "Influencer" }] } } });
  await db.opportunity.create({ data: { name: "Salesforce setup", accountId: peak.id, stage: "CONTACTED", amount: 8000, probability: 30, closeDate: inDays(50), service: "Salesforce", nextStep: "Proposal by Friday", contacts: { create: { contactId: jonas.id, role: "Decision maker" } } } });
  await db.opportunity.create({ data: { name: "Booking app", accountId: urban.id, stage: "PROPOSAL", amount: 9600, probability: 60, closeDate: inDays(30), service: "Mobile app", nextStep: "Demo on Wednesday", contacts: { create: { contactId: lea.id, role: "Decision maker" } } } });
  await db.opportunity.create({ data: { name: "Salesforce reports", accountId: alpin.id, stage: "NEGOTIATION", amount: 7000, probability: 80, closeDate: inDays(10), service: "Salesforce", nextStep: "Agree on timeline" } });
  await db.opportunity.create({ data: { name: "Website + SEO", accountId: dardan.id, stage: "WON", amount: 5200, probability: 100, closeDate: daysAgo(5), service: "Website" } });

  const marco = await db.lead.create({ data: { firstName: "Marco", lastName: "Rossi", company: "Verde Foods", title: "COO", email: "marco@verde.example", source: "AI campaign", interestedIn: "AI automation", score: 64, description: "Wants to automate order confirmations and supplier emails." } });
  await db.lead.createMany({
    data: [
      { firstName: "Elira", lastName: "Hoxha", company: "Kodra Bakery", title: "Manager", source: "Instagram", interestedIn: "Online shop", status: "NURTURING", score: 58 },
      { firstName: "Tom", lastName: "Fischer", company: "Lumen Events", title: "CEO", source: "Cold email", interestedIn: "Event app", status: "NURTURING", score: 41 },
      { firstName: "Agon", lastName: "Morina", company: "Smile Clinic", title: "Dentist", source: "AI campaign", interestedIn: "Website", status: "WORKING", score: 77 },
      { firstName: "Ivana", lastName: "Horvat", company: "Blue Harbor Hotels", source: "Cold email", interestedIn: "Website", status: "DISQUALIFIED", score: 22 },
    ],
  });

  const types = ["AI email", "Cold outreach", "Newsletter", "Event", "Follow-up"];
  for (const [i, name] of types.entries()) {
    await db.campaignType.upsert({ where: { name }, update: {}, create: { name, position: i } });
  }
  const aiType = await db.campaignType.findUnique({ where: { name: "AI email" } });
  await db.marketingList.deleteMany();
  const clinics = await db.marketingList.create({
    data: { name: "Clinics in Kosovo", kind: "CONTACT", description: "Dentists and clinics", members: { create: [{ contactId: arta.id }, { contactId: drita.id }] } },
  });
  await db.marketingList.create({ data: { name: "Hot leads", kind: "LEAD", members: { create: [{ leadId: marco.id }] } } });

  const campaign = await db.campaign.create({
    data: {
      typeId: aiType?.id,
      lists: { create: { listId: clinics.id } },
      name: "Healthcare Kosovo", audience: "Clinics & dentists in Kosovo", status: "ACTIVE", startsAt: daysAgo(20),
      steps: { create: [
        { order: 1, subject: "Quick question about your clinic site", body: "Hi {firstName}, I noticed {company} doesn't take bookings online yet…" },
        { order: 2, subject: "Re: Quick question about your clinic site", body: "Just bringing this back to the top of your inbox…", waitDays: 4 },
      ] },
      recipients: { create: [{ contactId: arta.id, status: "REPLIED", repliedAt: daysAgo(19) }, { contactId: drita.id, status: "BOUNCED" }] },
    },
  });

  await db.activity.createMany({
    data: [
      { type: "EMAIL", direction: "SENT", status: "SENT", subject: "Quick question about your clinic site", body: "Hi Arta, I noticed Nova Dental doesn't take bookings online yet…", contactId: arta.id, accountId: nova.id, campaignId: campaign.id, occurredAt: daysAgo(20) },
      { type: "NOTE", subject: "Account created from lead", contactId: arta.id, accountId: nova.id, occurredAt: daysAgo(19) },
      { type: "CALL", subject: "Intro call, 20 min", description: "Wants a modern site in Albanian and English, online appointments for both locations. Budget around €5k.", contactId: arta.id, accountId: nova.id, opportunityId: website.id, occurredAt: daysAgo(7) },
      { type: "EMAIL", direction: "SENT", status: "OPENED", subject: "Your website quote", body: "Hi Arta,\nas promised, here's the quote for the new Nova Dental website with online booking. It covers design, build, booking setup and the first year of hosting.", contactId: arta.id, accountId: nova.id, opportunityId: website.id, occurredAt: daysAgo(2) },
      { type: "EMAIL", direction: "SENT", status: "BOUNCED", subject: "Photos for the new website", description: "Address does not exist (hard bounce)", contactId: drita.id, accountId: nova.id, occurredAt: daysAgo(2) },
      { type: "EMAIL", direction: "RECEIVED", subject: "Re: Your website quote", body: "Thanks, the quote looks good. Can we start in January? Drita will send you the photos of both clinics.", fromAddress: "Arta Shala", contactId: arta.id, accountId: nova.id, opportunityId: website.id, occurredAt: daysAgo(0) },
      { type: "EMAIL", direction: "RECEIVED", subject: "Re: Automating your order emails", body: "Interesting. We spend hours every week on order confirmations. Can you send an example?", fromAddress: "Marco Rossi", leadId: marco.id, occurredAt: daysAgo(3) },
    ],
  });

  await db.fieldDefinition.createMany({
    data: [
      { object: "ACCOUNT", key: "preferredLanguage", label: "Preferred language", type: "PICKLIST", options: ["Albanian", "English", "German"], position: 0 },
      { object: "ACCOUNT", key: "contractValue", label: "Contract value", type: "CURRENCY", position: 1 },
      { object: "LEAD", key: "budget", label: "Budget", type: "CURRENCY", position: 0 },
    ],
  });

  await db.listView.create({ data: { object: "LEAD", name: "Hot leads from AI campaigns", filters: [{ field: "source", op: "equals", value: "AI campaign" }, { field: "score", op: "gt", value: "60" }], columns: [] } });

  // Give the sample records to the first user (if you already created your admin account).
  const owner = await db.user.findFirst({ orderBy: { createdAt: "asc" } });
  if (owner) {
    for (const m of [db.lead, db.account, db.contact, db.opportunity, db.campaign, db.marketingList] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (m as any).updateMany({ where: { ownerId: null }, data: { ownerId: owner.id } });
    }
  }

  console.log("Sample data ready.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
