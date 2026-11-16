-- Tipo do pagamento e quantidade do pacote de posts extras (#557, etapa 2). Expand-only: as linhas existentes
-- recebem kind = 'PLAN' pelo padrão e packQuantity nulo; nada é reescrito nem removido.

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('PLAN', 'PUBLICATION_PACK');

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "kind" "PaymentKind" NOT NULL DEFAULT 'PLAN',
ADD COLUMN "packOfferId" TEXT,
ADD COLUMN "packQuantity" INTEGER;
