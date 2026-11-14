-- Rollup diario de cliques (#113) e tabela de correlacao canal x dia (#307/#108).
-- Expand-only: so tabelas novas, nenhuma coluna ou indice existente muda. Sem dado a migrar: o job `analytics-rollup`
-- preenche (e faz o backfill inicial) depois do deploy.

-- CreateTable
CREATE TABLE "AffiliateLinkClickDaily" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "affiliateLinkId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "platform" "SocialPlatform",
    "clicks" INTEGER NOT NULL,
    "uniqueClicks" INTEGER NOT NULL,

    CONSTRAINT "AffiliateLinkClickDaily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelPerformanceDaily" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "postsSent" INTEGER NOT NULL,
    "clicks" INTEGER NOT NULL,
    "uniqueClicks" INTEGER NOT NULL,
    "clicksByHour" INTEGER[],

    CONSTRAINT "ChannelPerformanceDaily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AffiliateLinkClickDaily_userId_date_idx" ON "AffiliateLinkClickDaily"("userId", "date");

-- CreateIndex
CREATE INDEX "AffiliateLinkClickDaily_affiliateLinkId_date_idx" ON "AffiliateLinkClickDaily"("affiliateLinkId", "date");

-- CreateIndex
CREATE INDEX "AffiliateLinkClickDaily_date_idx" ON "AffiliateLinkClickDaily"("date");

-- CreateIndex
CREATE INDEX "ChannelPerformanceDaily_date_idx" ON "ChannelPerformanceDaily"("date");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelPerformanceDaily_userId_date_platform_key" ON "ChannelPerformanceDaily"("userId", "date", "platform");

-- AddForeignKey
ALTER TABLE "AffiliateLinkClickDaily" ADD CONSTRAINT "AffiliateLinkClickDaily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AffiliateLinkClickDaily" ADD CONSTRAINT "AffiliateLinkClickDaily_affiliateLinkId_fkey" FOREIGN KEY ("affiliateLinkId") REFERENCES "AffiliateLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPerformanceDaily" ADD CONSTRAINT "ChannelPerformanceDaily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

