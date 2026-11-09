-- Expand only: novas colunas com default, nenhuma coluna existente perde dado.
-- CreateEnum
CREATE TYPE "WebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'FAILED', 'IGNORED');

-- AlterTable
ALTER TABLE "WebhookEvent"
  ADD COLUMN     "status" "WebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
  ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN     "lastError" TEXT,
  ADD COLUMN     "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill: o fluxo antigo só gravava a linha depois de aplicar o efeito, então toda
-- linha existente já foi processada com sucesso; não tínhamos o instante de
-- recebimento, então usamos o de processamento como aproximação.
UPDATE "WebhookEvent" SET "status" = 'PROCESSED', "receivedAt" = "processedAt" WHERE "processedAt" IS NOT NULL;

-- processedAt deixa de ser obrigatório: a partir de agora só é preenchido quando o
-- processamento termina (sucesso); linhas RECEIVED/FAILED ficam com processedAt nulo.
ALTER TABLE "WebhookEvent" ALTER COLUMN "processedAt" DROP NOT NULL;
ALTER TABLE "WebhookEvent" ALTER COLUMN "processedAt" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "WebhookEvent_status_idx" ON "WebhookEvent"("status");
