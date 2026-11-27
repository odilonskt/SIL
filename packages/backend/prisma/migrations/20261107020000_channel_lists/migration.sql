-- Expand only: colunas nullable (sem rewrite), duas tabelas novas, backfill dos tetos por tier.
-- AlterTable
ALTER TABLE "Plan" ADD COLUMN "maxChannelLists" INTEGER,
ADD COLUMN "maxChannelListItems" INTEGER;

-- Tetos iniciais provisórios (a confirmar pelo dono do produto); ENTERPRISE fica sem teto (NULL). Idempotente com o seed.
UPDATE "Plan" SET "maxChannelLists" = 1, "maxChannelListItems" = 5 WHERE "tier" = 'FREE';
UPDATE "Plan" SET "maxChannelLists" = 3, "maxChannelListItems" = 10 WHERE "tier" = 'STARTER';
UPDATE "Plan" SET "maxChannelLists" = 10, "maxChannelListItems" = 30 WHERE "tier" = 'PRO';
UPDATE "Plan" SET "maxChannelLists" = 30, "maxChannelListItems" = 100 WHERE "tier" = 'BUSINESS';

-- CreateTable
CREATE TABLE "ChannelList" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelListItem" (
    "id" TEXT NOT NULL,
    "channelListId" TEXT NOT NULL,
    "socialConnectionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelListItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChannelList_userId_idx" ON "ChannelList"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelList_userId_name_key" ON "ChannelList"("userId", "name");

-- CreateIndex
CREATE INDEX "ChannelListItem_socialConnectionId_idx" ON "ChannelListItem"("socialConnectionId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelListItem_channelListId_socialConnectionId_key" ON "ChannelListItem"("channelListId", "socialConnectionId");

-- AddForeignKey
ALTER TABLE "ChannelList" ADD CONSTRAINT "ChannelList_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelListItem" ADD CONSTRAINT "ChannelListItem_channelListId_fkey" FOREIGN KEY ("channelListId") REFERENCES "ChannelList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelListItem" ADD CONSTRAINT "ChannelListItem_socialConnectionId_fkey" FOREIGN KEY ("socialConnectionId") REFERENCES "SocialConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;
