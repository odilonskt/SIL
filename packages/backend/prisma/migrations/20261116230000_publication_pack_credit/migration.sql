-- Saldo de publicações extras comprado em pacote (#557). Expand-only: tabela nova, nenhum dado existente muda.

-- CreateTable
CREATE TABLE "PublicationPackCredit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicationPackCredit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicationPackCredit_paymentId_key" ON "PublicationPackCredit"("paymentId");

-- CreateIndex
CREATE INDEX "PublicationPackCredit_userId_expiresAt_idx" ON "PublicationPackCredit"("userId", "expiresAt");

-- AddForeignKey
ALTER TABLE "PublicationPackCredit" ADD CONSTRAINT "PublicationPackCredit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
