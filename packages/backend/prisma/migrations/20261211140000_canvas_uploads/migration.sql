-- CreateTable
CREATE TABLE "CanvasUpload" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "rightsConfirmedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanvasUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CanvasUpload_storageKey_key" ON "CanvasUpload"("storageKey");

-- CreateIndex
CREATE INDEX "CanvasUpload_userId_createdAt_idx" ON "CanvasUpload"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "CanvasUpload" ADD CONSTRAINT "CanvasUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
