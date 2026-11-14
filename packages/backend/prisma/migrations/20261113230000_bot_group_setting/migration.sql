-- Configuração do bot por grupo/servidor (BR-CHAN-012). Aditiva: tabela nova, sem backfill e sem tocar em dados
-- existentes; sem linha para um grupo = padrão (link automático ligado, o comportamento anterior).
-- CreateTable
CREATE TABLE "BotGroupSetting" (
    "id" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "groupId" TEXT NOT NULL,
    "autoLinkEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedByExternalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BotGroupSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BotGroupSetting_platform_groupId_key" ON "BotGroupSetting"("platform", "groupId");
