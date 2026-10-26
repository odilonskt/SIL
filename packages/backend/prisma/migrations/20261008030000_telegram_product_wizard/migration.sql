-- AlterTable
ALTER TABLE "Product" ADD COLUMN "suggestedByUserId" TEXT;

-- CreateIndex
CREATE INDEX "Product_suggestedByUserId_idx" ON "Product"("suggestedByUserId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_suggestedByUserId_fkey" FOREIGN KEY ("suggestedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "TelegramConversationState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "draft" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramConversationState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TelegramConversationState_userId_key" ON "TelegramConversationState"("userId");

-- AddForeignKey
ALTER TABLE "TelegramConversationState" ADD CONSTRAINT "TelegramConversationState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
