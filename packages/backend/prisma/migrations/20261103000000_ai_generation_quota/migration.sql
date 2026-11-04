-- Expand only: coluna com default constante (sem rewrite no PG 11+), tabela nova, backfill por tier.
-- AlterTable
ALTER TABLE "Plan" ADD COLUMN "maxAiGenerationsPerMonth" INTEGER NOT NULL DEFAULT 30;

-- Valores iniciais decididos pelo dono do produto: FREE 10, pagos 100 (9 linhas no seed; idempotente).
UPDATE "Plan" SET "maxAiGenerationsPerMonth" = 10 WHERE "tier" = 'FREE';
UPDATE "Plan" SET "maxAiGenerationsPerMonth" = 100 WHERE "tier" <> 'FREE';

-- CreateTable
CREATE TABLE "AiGeneration" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT,
    "cached" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGeneration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiGeneration_userId_createdAt_idx" ON "AiGeneration"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiGeneration" ADD CONSTRAINT "AiGeneration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
