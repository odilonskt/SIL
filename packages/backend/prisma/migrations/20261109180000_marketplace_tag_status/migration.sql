-- Estado da conexão da afiliação por marketplace (aditivo: linhas existentes ficam PENDING).
CREATE TYPE "MarketplaceTagStatus" AS ENUM ('PENDING', 'CONNECTED', 'INVALID');

ALTER TABLE "MarketplaceTag"
  ADD COLUMN "status" "MarketplaceTagStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "lastCheckedAt" TIMESTAMP(3),
  ADD COLUMN "lastError" TEXT;
