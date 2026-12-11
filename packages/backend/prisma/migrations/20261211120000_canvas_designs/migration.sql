-- CreateEnum
CREATE TYPE "CanvasFormat" AS ENUM ('feed', 'stories', 'status');

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "maxCanvasDesigns" INTEGER;

-- CreateTable
CREATE TABLE "CanvasDesign" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "format" "CanvasFormat" NOT NULL,
    "document" JSONB NOT NULL,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "thumbnailKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CanvasDesign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CanvasDesign_userId_updatedAt_idx" ON "CanvasDesign"("userId", "updatedAt");

-- AddForeignKey
ALTER TABLE "CanvasDesign" ADD CONSTRAINT "CanvasDesign_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

