-- Bots prontos (#578)
ALTER TABLE "Plan" ADD COLUMN "maxActiveBots" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "BotTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "categoryIds" TEXT[],
    "platforms" "SocialPlatform"[],
    "minTier" "PlanTier" NOT NULL,
    "ownerUserId" TEXT,
    "intervalMinutes" INTEGER NOT NULL,
    "approvalMode" "CampaignApprovalMode" NOT NULL DEFAULT 'AUTOMATIC',
    "minPrice" DOUBLE PRECISION,
    "maxPrice" DOUBLE PRECISION,
    "minDiscountPercent" DOUBLE PRECISION,
    "minRating" DOUBLE PRECISION,
    "repeatCooldownHours" INTEGER NOT NULL DEFAULT 24,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BotTemplate_ownerUserId_idx" ON "BotTemplate"("ownerUserId");
CREATE INDEX "BotTemplate_isActive_minTier_idx" ON "BotTemplate"("isActive", "minTier");

ALTER TABLE "BotTemplate" ADD CONSTRAINT "BotTemplate_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Campaign" ADD COLUMN "botTemplateId" TEXT;
CREATE INDEX "Campaign_botTemplateId_idx" ON "Campaign"("botTemplateId");
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_botTemplateId_fkey" FOREIGN KEY ("botTemplateId") REFERENCES "BotTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
