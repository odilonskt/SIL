import { PlanTier, Prisma } from '../../../../generated/prisma/client';

/** Ordem dos planos para `minTier` (design D2). */
export const TIER_ORDER: readonly PlanTier[] = ['FREE', 'STARTER', 'PRO', 'BUSINESS', 'ENTERPRISE'];

const GROUP_TIER_ORDER: readonly PlanTier[] = [
  'GRUPOS_START',
  'GRUPOS_PLUS',
  'GRUPOS_PRO',
  'GRUPOS_MASTER',
];

/** Tiers que um plano alcança: o dele e todos abaixo. */
export function tiersUpTo(tier: PlanTier): PlanTier[] {
  // Planos por grupos: os bots do Profissional (de onde vêm as cotas deles) e os dos grupos até o próprio nível.
  const group = GROUP_TIER_ORDER.indexOf(tier);
  if (group >= 0) return [...tiersUpTo('PRO'), ...GROUP_TIER_ORDER.slice(0, group + 1)];
  return TIER_ORDER.slice(0, TIER_ORDER.indexOf(tier) + 1);
}

/**
 * Filtro dos bots que o usuário vê (D2): ativo, do catálogo ou dele, e `minTier` dentro do plano. Sem tier (sem
 * assinatura válida) não vê nenhum. Usado na listagem e na busca por id: fora do filtro é 404, nunca 403.
 */
export function visibleBotsWhere(
  userId: string,
  tier: PlanTier | null,
): Prisma.BotTemplateWhereInput {
  return {
    isActive: true,
    OR: [{ ownerUserId: null }, { ownerUserId: userId }],
    minTier: { in: tier ? tiersUpTo(tier) : [] },
  };
}

export interface BotFilters {
  intervalMinutes: number;
  minPrice: number | null;
  maxPrice: number | null;
  minDiscountPercent: number | null;
  minRating: number | null;
}

export type BotOverrides = Partial<{ [K in keyof BotFilters]: number }>;

const FLOORS = ['intervalMinutes', 'minPrice', 'minDiscountPercent', 'minRating'] as const;

/** Campos em que o cliente afrouxaria o modelo (spec: só pode apertar). Vazio = pode ativar. */
export function looserOverrides(bot: BotFilters, overrides: BotOverrides): string[] {
  const loose: string[] = FLOORS.filter((field) => {
    const value = overrides[field];
    const floor = bot[field];
    return value != null && floor != null && value < floor;
  });
  if (overrides.maxPrice != null && bot.maxPrice != null && overrides.maxPrice > bot.maxPrice) {
    loose.push('maxPrice');
  }
  return loose;
}
