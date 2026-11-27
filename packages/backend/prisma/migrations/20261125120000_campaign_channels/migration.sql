-- Campanha em varios canais com ritmo por canal (#478)
ALTER TABLE "Plan" ADD COLUMN "maxPostsPerChannelPerDay" INTEGER;
ALTER TABLE "Plan" ADD COLUMN "minChannelIntervalMinutes" INTEGER;

CREATE TABLE "CampaignChannel" (
  "id" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CampaignChannel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CampaignChannel_campaignId_connectionId_key" ON "CampaignChannel"("campaignId", "connectionId");
CREATE INDEX "CampaignChannel_connectionId_idx" ON "CampaignChannel"("connectionId");
ALTER TABLE "CampaignChannel" ADD CONSTRAINT "CampaignChannel_campaignId_fkey"
  FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampaignChannel" ADD CONSTRAINT "CampaignChannel_connectionId_fkey"
  FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Campanhas existentes: o canal unico vira uma linha, para o runOnce ler so a tabela nova.
INSERT INTO "CampaignChannel" ("id", "campaignId", "connectionId")
SELECT gen_random_uuid()::text, "id", "connectionId" FROM "Campaign";
