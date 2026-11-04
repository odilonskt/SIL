-- Expand-only: colunas nullable; assinantes existentes ficam confirmados.
ALTER TABLE "StatusSubscriber"
  ADD COLUMN "confirmedAt" TIMESTAMP(3),
  ADD COLUMN "confirmTokenHash" TEXT,
  ADD COLUMN "confirmExpiresAt" TIMESTAMP(3),
  ADD COLUMN "confirmationSentAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "StatusSubscriber_confirmTokenHash_key" ON "StatusSubscriber"("confirmTokenHash");

UPDATE "StatusSubscriber" SET "confirmedAt" = "createdAt" WHERE "confirmedAt" IS NULL;
