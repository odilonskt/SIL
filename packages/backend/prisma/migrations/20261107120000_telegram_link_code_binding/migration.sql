-- Expand only: coluna nullable (sem rewrite) + índice. Códigos antigos não usados não têm telegramId e
-- seriam aceitos por qualquer um; vivem no máximo 15 min, então são apagados.
-- AlterTable
ALTER TABLE "TelegramLinkCode" ADD COLUMN "telegramId" TEXT;

-- CreateIndex
CREATE INDEX "TelegramLinkCode_telegramId_idx" ON "TelegramLinkCode"("telegramId");

-- Invalida códigos pendentes sem vínculo ao solicitante
DELETE FROM "TelegramLinkCode" WHERE "usedAt" IS NULL;
