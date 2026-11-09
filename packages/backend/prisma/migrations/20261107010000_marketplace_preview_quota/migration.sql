-- Expand only: coluna com default constante (sem rewrite no PG 11+), tabela nova, backfill por tier.
-- AlterTable
ALTER TABLE "Plan" ADD COLUMN "maxMarketplacePreviewsPerMonth" INTEGER NOT NULL DEFAULT 30;

-- Valores iniciais provisórios (a confirmar pelo dono do produto): FREE 20, pagos 200. Idempotente com o seed.
UPDATE "Plan" SET "maxMarketplacePreviewsPerMonth" = 20 WHERE "tier" = 'FREE';
UPDATE "Plan" SET "maxMarketplacePreviewsPerMonth" = 200 WHERE "tier" <> 'FREE';

-- CreateTable
CREATE TABLE "MarketplacePreviewUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketplacePreviewUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketplacePreviewUsage_userId_createdAt_idx" ON "MarketplacePreviewUsage"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketplacePreviewUsage" ADD CONSTRAINT "MarketplacePreviewUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
