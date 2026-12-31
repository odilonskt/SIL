/** Funil de vendas próprio: só contadores diários, sem nenhum dado pessoal (nem usuário, IP ou cookie). */

export const FUNNEL_STEPS = ['pricing_view', 'subscribe_click'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const FUNNEL_MAX_DAYS = 90;

/** Os últimos `days` dias em UTC, hoje incluído, no formato AAAA-MM-DD (o mais antigo primeiro). */
export function lastDays(days: number, now = new Date()): string[] {
  return Array.from({ length: days }, (_, i) =>
    new Date(now.getTime() - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}
