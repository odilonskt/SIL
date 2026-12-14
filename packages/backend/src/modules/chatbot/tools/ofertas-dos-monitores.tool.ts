import { z } from 'zod';
import { CHAT_TOOLS, type ChatSource } from '../contract';
import type { ReadChatTool } from './chat-tool';
import { cleanExternalText } from './tool-text';

/** Ofertas recentes dos monitores do próprio usuário. Só URL e status: o texto das mensagens nunca é guardado (BR-MON-008). */
export interface MonitorOffersPort {
  findRecentOffers(
    userId: string,
    since: Date,
    take: number,
  ): Promise<readonly { url: string; status: string }[]>;
}

export const MONITOR_OFFERS_NOTE = 'dados dos seus monitores';
export const MONITOR_OFFERS_SOURCE_LABEL = 'Ofertas recebidas pelos seus monitores, por loja';
const DEFAULT_DAYS = 7;
const MAX_STORES = 10;
// shortcut: agrega só as 500 ofertas mais recentes da janela, sobe o teto se o volume passar disso.
const MAX_ROWS = 500;

const outputSchema = z.union([
  z.object({
    available: z.literal(true),
    window: z.string().min(1).max(40),
    total: z.number().int().positive(),
    published: z.number().int().nonnegative(),
    stores: z
      .array(z.object({ store: z.string().min(1).max(80), offers: z.number().int().positive() }))
      .min(1)
      .max(MAX_STORES),
    note: z.literal(MONITOR_OFFERS_NOTE),
  }),
  z.object({ available: z.literal(false), reason: z.string().min(1).max(200) }),
]);

function storeOf(url: string): string | null {
  try {
    return cleanExternalText(new URL(url).hostname.replace(/^www\./, ''), 80) || null;
  } catch {
    return null;
  }
}

/**
 * `ofertas_dos_monitores {days?}`: quantas ofertas cada loja trouxe aos monitores do usuário e quantas foram
 * publicadas. Não é mercado nem venda: sem oferta devolve `available:false`, nunca número inventado.
 */
export function createOfertasDosMonitoresTool(offers: MonitorOffersPort): ReadChatTool {
  return {
    name: 'ofertas_dos_monitores',
    description:
      'Conta, por loja, as ofertas que chegaram aos monitores do próprio usuário nos últimos dias (days, padrão 7). São seus dados, não do mercado. Se available for false, diga que não há dados; nunca invente números.',
    effect: 'read',
    costWeight: 1,
    params: CHAT_TOOLS.ofertas_dos_monitores.params,
    output: outputSchema,
    async execute(ctx, params) {
      const { days = DEFAULT_DAYS } = CHAT_TOOLS.ofertas_dos_monitores.params.parse(params);
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      // userId só do contexto do servidor: a porta escopa pelos monitores do usuário.
      const rows = await offers.findRecentOffers(ctx.userId, since, MAX_ROWS);

      const perStore = new Map<string, number>();
      let published = 0;
      let total = 0;
      for (const row of rows) {
        const store = storeOf(row.url);
        if (!store) continue;
        total += 1;
        if (row.status === 'PUBLISHED') published += 1;
        perStore.set(store, (perStore.get(store) ?? 0) + 1);
      }

      if (total === 0) {
        return {
          available: false,
          reason: `Nenhuma oferta chegou aos monitores do usuário nos últimos ${days} dias.`,
        };
      }
      const stores = [...perStore]
        .map(([store, count]) => ({ store, offers: count }))
        .sort((a, b) => b.offers - a.offers || a.store.localeCompare(b.store))
        .slice(0, MAX_STORES);
      return {
        available: true,
        window: `últimos ${days} dias`,
        total,
        published,
        stores,
        note: MONITOR_OFFERS_NOTE,
      };
    },
    toSources(output): ChatSource[] {
      const shown = outputSchema.safeParse(output);
      if (!shown.success || !shown.data.available) return [];
      return [{ kind: 'link', id: 'ofertas-dos-monitores', label: MONITOR_OFFERS_SOURCE_LABEL }];
    },
  };
}
