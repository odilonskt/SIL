-- AlterTable: cotas mensais por plano (nulo = ilimitado). Aditiva; o backend antigo ignora as colunas.
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "maxChatMessagesPerMonth" INTEGER;
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "maxCanvasAiSuggestionsPerMonth" INTEGER;

-- CreateTable: uso mensal em tabelas próprias (a retenção BR-CHAT-012 apaga ChatMessage). Sem conteúdo, só contagem.
CREATE TABLE IF NOT EXISTS "ChatUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatUsage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CanvasAiSuggestionUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CanvasAiSuggestionUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ChatUsage_userId_createdAt_idx" ON "ChatUsage"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "CanvasAiSuggestionUsage_userId_createdAt_idx" ON "CanvasAiSuggestionUsage"("userId", "createdAt");

-- AddForeignKey (apagar a conta apaga o uso)
ALTER TABLE "ChatUsage" DROP CONSTRAINT IF EXISTS "ChatUsage_userId_fkey";
ALTER TABLE "ChatUsage" ADD CONSTRAINT "ChatUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CanvasAiSuggestionUsage" DROP CONSTRAINT IF EXISTS "CanvasAiSuggestionUsage_userId_fkey";
ALTER TABLE "CanvasAiSuggestionUsage" ADD CONSTRAINT "CanvasAiSuggestionUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Valores por tier (mensal = anual), também para quem já assina: o seed não roda em produção.
-- Linhas ausentes (ex.: FREE) não são criadas: o UPDATE só toca o que existe. Artes salvas (maxCanvasDesigns) é proposta
-- a confirmar pelo dono; ajustar aqui e em CHAT_CANVAS_QUOTAS (prisma/seed.ts).
UPDATE "Plan" AS p SET
  "maxChatMessagesPerMonth" = v.chat,
  "maxCanvasAiSuggestionsPerMonth" = v.canvas_ai,
  "maxCanvasDesigns" = v.designs
FROM (VALUES
  ('FREE'::"PlanTier",          3,    0,    3),
  ('STARTER'::"PlanTier",       60,   40,   20),
  ('PRO'::"PlanTier",           200,  150,  100),
  ('BUSINESS'::"PlanTier",      600,  500,  500),
  ('ENTERPRISE'::"PlanTier",    1500, 1500, NULL),
  ('GRUPOS_START'::"PlanTier",  100,  80,   20),
  ('GRUPOS_PLUS'::"PlanTier",   150,  120,  50),
  ('GRUPOS_PRO'::"PlanTier",    200,  150,  100),
  ('GRUPOS_MASTER'::"PlanTier", 400,  300,  NULL)
) AS v(tier, chat, canvas_ai, designs)
WHERE p."tier" = v.tier;
