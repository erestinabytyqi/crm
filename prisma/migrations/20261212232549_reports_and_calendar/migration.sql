/*
  Warnings:

  - A unique constraint covering the columns `[activityId]` on the table `CalendarEvent` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[ownerId,externalId]` on the table `CalendarEvent` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "CalendarEvent_externalId_key";

-- AlterTable
ALTER TABLE "CalendarEvent" ADD COLUMN     "activityId" TEXT,
ADD COLUMN     "allDay" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "attendees" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "caldavEtag" TEXT,
ADD COLUMN     "caldavHref" TEXT,
ADD COLUMN     "invitedAt" TIMESTAMP(3),
ADD COLUMN     "leadId" TEXT,
ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "recurring" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sequence" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "MailboxConnection" ADD COLUMN     "caldavUrl" TEXT,
ADD COLUMN     "calendarError" TEXT,
ADD COLUMN     "calendarSyncedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "dateBucket" TEXT,
ADD COLUMN     "logic" TEXT NOT NULL DEFAULT 'all',
ADD COLUMN     "related" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "sortBy" TEXT,
ADD COLUMN     "sortDir" TEXT NOT NULL DEFAULT 'asc',
ADD COLUMN     "summary" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_activityId_key" ON "CalendarEvent"("activityId");

-- CreateIndex
CREATE INDEX "CalendarEvent_ownerId_startsAt_idx" ON "CalendarEvent"("ownerId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarEvent_ownerId_externalId_key" ON "CalendarEvent"("ownerId", "externalId");

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
