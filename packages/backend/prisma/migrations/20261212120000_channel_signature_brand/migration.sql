-- Marca do usuário por canal (add-group-message-branding): colunas nulas, sem backfill.
ALTER TABLE "ChannelSignature" ADD COLUMN "brandName" TEXT,
ADD COLUMN "brandLink" TEXT;
