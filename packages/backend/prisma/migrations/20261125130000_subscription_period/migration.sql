-- Periodo corrente da assinatura e do pagamento (#101). Expand-only: so colunas novas, nenhuma removida.
ALTER TYPE "SubscriptionStatus" ADD VALUE 'PAST_DUE';

ALTER TABLE "Subscription" ADD COLUMN "currentPeriodStart" TIMESTAMP(3);
ALTER TABLE "Subscription" ADD COLUMN "currentPeriodEnd" TIMESTAMP(3);
ALTER TABLE "Subscription" ADD COLUMN "provider" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "externalSubscriptionId" TEXT;
ALTER TABLE "Subscription" ADD COLUMN "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Subscription" ADD COLUMN "canceledAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Subscription_provider_externalSubscriptionId_key"
  ON "Subscription"("provider", "externalSubscriptionId");

ALTER TABLE "Payment" ADD COLUMN "periodStart" TIMESTAMP(3);
ALTER TABLE "Payment" ADD COLUMN "periodEnd" TIMESTAMP(3);

-- Assinaturas existentes: o periodo corrente e o que ja estava gravado, e o provedor e o do ultimo pagamento de plano aprovado.
UPDATE "Subscription" SET "currentPeriodStart" = "startedAt", "currentPeriodEnd" = "expiresAt";
UPDATE "Subscription" s SET "provider" = (
  SELECT p."provider" FROM "Payment" p
  WHERE p."userId" = s."userId" AND p."status" = 'CONFIRMED' AND p."kind" = 'PLAN'
  ORDER BY COALESCE(p."confirmedAt", p."createdAt") DESC LIMIT 1
);
