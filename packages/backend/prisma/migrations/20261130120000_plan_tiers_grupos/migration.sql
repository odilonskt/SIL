-- Planos por grupos ativos (#688). Migration ADITIVA: só acrescenta valores ao enum "PlanTier"; nenhuma linha existente
-- muda. As linhas de "Plan" dos novos tiers vêm do seed (prisma/seed.ts). Rollback: valores de enum não se removem sem
-- recriar o tipo; basta não usar os tiers (desativar os Plans com isActive = false).
ALTER TYPE "PlanTier" ADD VALUE IF NOT EXISTS 'GRUPOS_START';
ALTER TYPE "PlanTier" ADD VALUE IF NOT EXISTS 'GRUPOS_PLUS';
ALTER TYPE "PlanTier" ADD VALUE IF NOT EXISTS 'GRUPOS_PRO';
ALTER TYPE "PlanTier" ADD VALUE IF NOT EXISTS 'GRUPOS_MASTER';
