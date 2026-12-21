import type { PlanTier } from '../generated/prisma/client';

// Único lugar dos números (mensal = anual): [chat/mês, sugestões de IA do canvas/mês, artes salvas]. Espelhado na migration
// 20261214120000_plan_chat_canvas_quotas (o seed não roda em produção; a migration só preenche artes salvas nulas).
// Chat e IA do canvas NUNCA nulos: nulo = ilimitado = custo de IA sem teto (guardado por plan-quotas.spec.ts).
export const CHAT_CANVAS_QUOTAS: Record<PlanTier, [number | null, number | null, number | null]> = {
  FREE: [3, 0, 3],
  STARTER: [60, 40, 20],
  PRO: [200, 150, 100],
  BUSINESS: [600, 500, 500],
  ENTERPRISE: [1500, 1500, null],
  GRUPOS_START: [100, 80, 20],
  GRUPOS_PLUS: [150, 120, 50],
  GRUPOS_PRO: [200, 150, 100],
  GRUPOS_MASTER: [400, 300, null],
};
