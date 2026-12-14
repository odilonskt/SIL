-- Vínculo de login social por confirmação de e-mail. Migration ADITIVA: só cria a tabela "OAuthLinkToken".
-- Rollback: DROP TABLE "OAuthLinkToken" (sem dados que outras tabelas dependam).
-- CreateTable
CREATE TABLE "OAuthLinkToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "OAuthProvider" NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OAuthLinkToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OAuthLinkToken_tokenHash_key" ON "OAuthLinkToken"("tokenHash");

-- CreateIndex
CREATE INDEX "OAuthLinkToken_userId_createdAt_idx" ON "OAuthLinkToken"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "OAuthLinkToken" ADD CONSTRAINT "OAuthLinkToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
