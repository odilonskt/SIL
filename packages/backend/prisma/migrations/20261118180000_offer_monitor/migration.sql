-- Monitor de ofertas (change add-offer-monitor). Migration ADITIVA: só cria tipos, tabelas, índices e duas colunas
-- com DEFAULT 0 em "Plan" (nada é liberado até o dono definir os tetos). Sem DROP e sem reescrever linha existente.
-- Ordem de deploy, verificação e rollback: docs/MIGRACAO_MONITOR.md.

-- CreateEnum
CREATE TYPE "OfferMonitorStatus" AS ENUM ('ACTIVE', 'PAUSED', 'PAUSED_BY_GUARD');

-- CreateEnum
CREATE TYPE "OfferSourceKind" AS ENUM ('WHATSAPP_GROUP', 'PAGE_SCAN');

-- CreateEnum
CREATE TYPE "OfferSourceStatus" AS ENUM ('ACTIVE', 'BLOCKED_BY_SITE', 'DISABLED');

-- CreateEnum
CREATE TYPE "MonitorOfferStatus" AS ENUM ('QUEUED', 'PUBLISHED', 'DISCARDED');

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "maxMonitorSources" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "maxMonitors" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "OfferMonitor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "OfferMonitorStatus" NOT NULL DEFAULT 'PAUSED',
    "destinationConnectionId" TEXT NOT NULL,
    "intervalSeconds" INTEGER NOT NULL,
    "windowStartHour" INTEGER NOT NULL,
    "windowEndHour" INTEGER NOT NULL,
    "minDiscountPct" INTEGER NOT NULL DEFAULT 0,
    "keywords" TEXT[],
    "stores" "Marketplace"[],
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastTickAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfferMonitor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferMonitorSource" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "kind" "OfferSourceKind" NOT NULL,
    "groupId" TEXT,
    "url" TEXT,
    "status" "OfferSourceStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastError" TEXT,
    "lastRunAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferMonitorSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonitorOffer" (
    "id" TEXT NOT NULL,
    "monitorId" TEXT NOT NULL,
    "dedupeHash" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "status" "MonitorOfferStatus" NOT NULL DEFAULT 'QUEUED',
    "discardReason" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "salesPostId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "MonitorOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferMonitorWebhook" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "signingSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OfferMonitorWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfferMonitor_userId_idx" ON "OfferMonitor"("userId");

-- CreateIndex
CREATE INDEX "OfferMonitor_status_lastTickAt_idx" ON "OfferMonitor"("status", "lastTickAt");

-- CreateIndex
CREATE INDEX "OfferMonitor_destinationConnectionId_idx" ON "OfferMonitor"("destinationConnectionId");

-- CreateIndex
CREATE INDEX "OfferMonitorSource_monitorId_idx" ON "OfferMonitorSource"("monitorId");

-- CreateIndex
CREATE INDEX "OfferMonitorSource_kind_groupId_idx" ON "OfferMonitorSource"("kind", "groupId");

-- CreateIndex
CREATE INDEX "MonitorOffer_monitorId_status_createdAt_idx" ON "MonitorOffer"("monitorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MonitorOffer_monitorId_dedupeHash_createdAt_idx" ON "MonitorOffer"("monitorId", "dedupeHash", "createdAt");

-- CreateIndex
CREATE INDEX "MonitorOffer_createdAt_idx" ON "MonitorOffer"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OfferMonitorWebhook_userId_key" ON "OfferMonitorWebhook"("userId");

-- AddForeignKey
ALTER TABLE "OfferMonitor" ADD CONSTRAINT "OfferMonitor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferMonitor" ADD CONSTRAINT "OfferMonitor_destinationConnectionId_fkey" FOREIGN KEY ("destinationConnectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferMonitorSource" ADD CONSTRAINT "OfferMonitorSource_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "OfferMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitorOffer" ADD CONSTRAINT "MonitorOffer_monitorId_fkey" FOREIGN KEY ("monitorId") REFERENCES "OfferMonitor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfferMonitorWebhook" ADD CONSTRAINT "OfferMonitorWebhook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

