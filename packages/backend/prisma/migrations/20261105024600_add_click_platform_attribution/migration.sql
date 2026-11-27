-- DropIndex
DROP INDEX "AffiliateLinkClick_affiliateLinkId_idx";

-- AlterTable
ALTER TABLE "AffiliateLinkClick" ADD COLUMN     "isBot" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "platform" "SocialPlatform",
ADD COLUMN     "salesPostTargetId" TEXT;

-- CreateIndex
CREATE INDEX "AffiliateLinkClick_affiliateLinkId_createdAt_idx" ON "AffiliateLinkClick"("affiliateLinkId", "createdAt");

-- CreateIndex
CREATE INDEX "AffiliateLinkClick_salesPostTargetId_idx" ON "AffiliateLinkClick"("salesPostTargetId");

-- AddForeignKey
ALTER TABLE "AffiliateLinkClick" ADD CONSTRAINT "AffiliateLinkClick_salesPostTargetId_fkey" FOREIGN KEY ("salesPostTargetId") REFERENCES "SalesPostTarget"("id") ON DELETE SET NULL ON UPDATE CASCADE;
