-- Stripe global: moeda e valor exato por pagamento, prazo do checkout, preço por moeda e EXPIRED.

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'EXPIRED';

-- AlterTable: amountInMinor entra nullable para o backfill e vira NOT NULL no fim.
ALTER TABLE "Payment"
  ADD COLUMN "currency" TEXT,
  ADD COLUMN "amountInMinor" INTEGER,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "providerPaymentIntentId" TEXT,
  ADD COLUMN "planId" TEXT;

-- Backfill: tudo o que existe até aqui foi cobrado em BRL (Mercado Pago, ou Stripe de teste).
UPDATE "Payment" SET "currency" = 'brl', "amountInMinor" = ROUND("amount" * 100)::INTEGER;

ALTER TABLE "Payment" ALTER COLUMN "amountInMinor" SET NOT NULL;

-- CreateTable
CREATE TABLE "PlanPrice" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPrice_planId_currency_key" ON "PlanPrice"("planId", "currency");

-- CreateIndex
CREATE INDEX "Payment_status_expiresAt_idx" ON "Payment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Payment_providerPaymentIntentId_idx" ON "Payment"("providerPaymentIntentId");

-- AddForeignKey
ALTER TABLE "PlanPrice" ADD CONSTRAINT "PlanPrice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preço BRL de cada plano existente a partir de Plan.priceInCents (USD/EUR vêm do seed, para revisão do produto).
INSERT INTO "PlanPrice" ("id", "planId", "currency", "amountMinor", "updatedAt")
SELECT gen_random_uuid()::TEXT, "id", 'brl', "priceInCents", CURRENT_TIMESTAMP FROM "Plan";
