-- AlterTable
ALTER TABLE "SalesPost" ADD COLUMN "jobId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SalesPost_campaignId_jobId_key" ON "SalesPost"("campaignId", "jobId");
