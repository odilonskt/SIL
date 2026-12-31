-- CreateTable
CREATE TABLE "ProductPriceSnapshot" (
    "id" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "externalId" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "originalPrice" DOUBLE PRECISION,
    "currency" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductPriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductPriceSnapshot_marketplace_externalId_lastSeenAt_idx" ON "ProductPriceSnapshot"("marketplace", "externalId", "lastSeenAt");

-- CreateIndex
CREATE INDEX "ProductPriceSnapshot_lastSeenAt_idx" ON "ProductPriceSnapshot"("lastSeenAt");
