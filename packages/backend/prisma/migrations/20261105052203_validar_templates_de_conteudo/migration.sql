-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "maxChannelSignatures" INTEGER,
ADD COLUMN     "maxContentTemplates" INTEGER;

-- CreateTable
CREATE TABLE "ChannelSignature" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "connectionId" TEXT,
    "platform" "SocialPlatform",
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChannelSignature_userId_idx" ON "ChannelSignature"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelSignature_userId_connectionId_key" ON "ChannelSignature"("userId", "connectionId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelSignature_userId_platform_key" ON "ChannelSignature"("userId", "platform");

-- AddForeignKey
ALTER TABLE "ChannelSignature" ADD CONSTRAINT "ChannelSignature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelSignature" ADD CONSTRAINT "ChannelSignature_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
