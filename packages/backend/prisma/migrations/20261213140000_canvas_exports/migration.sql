-- CreateEnum
CREATE TYPE "CanvasExportStatus" AS ENUM ('QUEUED', 'PROCESSING', 'DONE', 'FAILED', 'EXPIRED');

-- CreateTable
CREATE TABLE "CanvasExport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "designId" TEXT NOT NULL,
    "status" "CanvasExportStatus" NOT NULL DEFAULT 'QUEUED',
    "storageKey" TEXT,
    "sizeBytes" INTEGER,
    "errorCode" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CanvasExport_storageKey_key" ON "CanvasExport"("storageKey");

-- CreateIndex
CREATE INDEX "CanvasExport_userId_createdAt_idx" ON "CanvasExport"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CanvasExport_designId_status_idx" ON "CanvasExport"("designId", "status");

-- AddForeignKey
ALTER TABLE "CanvasExport" ADD CONSTRAINT "CanvasExport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CanvasExport" ADD CONSTRAINT "CanvasExport_designId_fkey" FOREIGN KEY ("designId") REFERENCES "CanvasDesign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

