import { BELEZA_FUNNEL } from './beleza';
import { CASA_FUNNEL } from './casa';
import { ELETRONICOS_FUNNEL } from './eletronicos';
import { FUNNEL_NICHES, type FunnelNiche, type NicheFunnel } from './funnel.schema';

export * from './funnel.schema';

export const NICHE_FUNNELS: Readonly<Record<FunnelNiche, NicheFunnel>> = {
  casa: CASA_FUNNEL,
  beleza: BELEZA_FUNNEL,
  eletronicos: ELETRONICOS_FUNNEL,
};

export type NicheFunnelLookup =
  { found: true; funnel: NicheFunnel } | { found: false; availableNiches: readonly FunnelNiche[] };

/**
 * Funil do nicho pedido (BR-CHAT-020). A entrada pode vir do modelo ou do usuário: é normalizada (caixa, acento) e
 * comparada com a lista fechada; nicho desconhecido devolve os disponíveis e nunca um funil inventado.
 */
export function findNicheFunnel(rawNiche: string): NicheFunnelLookup {
  const key = rawNiche
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();
  const niche = FUNNEL_NICHES.find((n) => n === key);
  return niche
    ? { found: true, funnel: NICHE_FUNNELS[niche] }
    : { found: false, availableNiches: FUNNEL_NICHES };
}
