-- CreateEnum
CREATE TYPE "ChatPendingActionStatus" AS ENUM ('PENDING', 'CONFIRMING', 'CONFIRMED', 'CANCELED', 'EXPIRED', 'UNDONE', 'FAILED');

-- CreateTable
CREATE TABLE "ChatPendingAction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT,
    "tool" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "status" "ChatPendingActionStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "undoneAt" TIMESTAMP(3),
    "result" JSONB,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChatPendingAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChatPendingAction_userId_status_expiresAt_idx" ON "ChatPendingAction"("userId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "ChatPendingAction_userId_createdAt_idx" ON "ChatPendingAction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatPendingAction_status_createdAt_idx" ON "ChatPendingAction"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ChatPendingAction_conversationId_idx" ON "ChatPendingAction"("conversationId");

-- AddForeignKey
ALTER TABLE "ChatPendingAction" ADD CONSTRAINT "ChatPendingAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatPendingAction" ADD CONSTRAINT "ChatPendingAction_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "ChatConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

