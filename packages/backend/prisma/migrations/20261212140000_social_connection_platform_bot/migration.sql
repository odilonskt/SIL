-- Conexão pelo bot da plataforma (BR-CHAN-019). Aditiva: colunas novas com padrão e índice único parcial por nulo.
ALTER TABLE "SocialConnection" ADD COLUMN "viaPlatformBot" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SocialConnection" ADD COLUMN "platformChatId" TEXT;

-- Um chat, um dono. NULL não colide no Postgres, então as conexões atuais não são afetadas.
CREATE UNIQUE INDEX "SocialConnection_platform_platformChatId_key" ON "SocialConnection"("platform", "platformChatId");
