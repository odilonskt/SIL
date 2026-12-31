-- CreateEnum
CREATE TYPE "CouponProviderKey" AS ENUM ('AWIN', 'AFILIO', 'RAKUTEN', 'SHOPEE', 'AMAZON', 'MERCADO_LIVRE');

-- CreateEnum
CREATE TYPE "CouponProviderStatus" AS ENUM ('CONNECTED', 'NOT_CONFIGURED', 'PENDING_APPROVAL', 'UNAVAILABLE', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "CouponSyncStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- AlterEnum
ALTER TYPE "CouponKind" ADD VALUE 'OTHER';

-- AlterTable
ALTER TABLE "Coupon" ADD COLUMN     "description" TEXT,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "importedAt" TIMESTAMP(3),
ADD COLUMN     "lastValidatedAt" TIMESTAMP(3),
ADD COLUMN     "providerId" TEXT,
ADD COLUMN     "removedAt" TIMESTAMP(3),
ADD COLUMN     "storeName" TEXT,
ALTER COLUMN "code" DROP NOT NULL,
ALTER COLUMN "createdByAdminId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CouponProvider" (
    "id" TEXT NOT NULL,
    "key" "CouponProviderKey" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "publishToClients" BOOLEAN NOT NULL DEFAULT false,
    "status" "CouponProviderStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
    "credential" TEXT,
    "syncIntervalMinutes" INTEGER NOT NULL DEFAULT 360,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CouponProvider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponSyncLog" (
    "id" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "status" "CouponSyncStatus" NOT NULL DEFAULT 'RUNNING',
    "fetched" INTEGER NOT NULL DEFAULT 0,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "removed" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "CouponSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CouponProvider_key_key" ON "CouponProvider"("key");

-- CreateIndex
CREATE INDEX "CouponSyncLog_providerId_startedAt_idx" ON "CouponSyncLog"("providerId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_providerId_externalId_key" ON "Coupon"("providerId", "externalId");

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "CouponProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponSyncLog" ADD CONSTRAINT "CouponSyncLog_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "CouponProvider"("id") ON DELETE CASCADE ON UPDATE CASCADE;
