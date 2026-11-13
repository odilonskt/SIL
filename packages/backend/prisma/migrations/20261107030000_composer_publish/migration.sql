-- Expand only: colunas nullable (sem rewrite) e um índice único que ignora nulos (posts sem chave).
-- AlterTable
ALTER TABLE "SalesPost" ADD COLUMN "idempotencyKey" TEXT,
ADD COLUMN "idempotencyHash" TEXT;

-- AlterTable
ALTER TABLE "SalesPostTarget" ADD COLUMN "message" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SalesPost_userId_idempotencyKey_key" ON "SalesPost"("userId", "idempotencyKey");
