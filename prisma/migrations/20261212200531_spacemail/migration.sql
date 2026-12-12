/*
  Warnings:

  - A unique constraint covering the columns `[userId]` on the table `MailboxConnection` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "MailboxConnection" ADD COLUMN     "displayName" TEXT,
ADD COLUMN     "imapHost" TEXT,
ADD COLUMN     "imapPort" INTEGER,
ADD COLUMN     "inboxUid" INTEGER,
ADD COLUMN     "inboxValidity" TEXT,
ADD COLUMN     "lastError" TEXT,
ADD COLUMN     "passwordEnc" TEXT,
ADD COLUMN     "sentUid" INTEGER,
ADD COLUMN     "sentValidity" TEXT,
ADD COLUMN     "smtpHost" TEXT,
ADD COLUMN     "smtpPort" INTEGER,
ADD COLUMN     "userId" TEXT,
ADD COLUMN     "username" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "MailboxConnection_userId_key" ON "MailboxConnection"("userId");

-- AddForeignKey
ALTER TABLE "MailboxConnection" ADD CONSTRAINT "MailboxConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
