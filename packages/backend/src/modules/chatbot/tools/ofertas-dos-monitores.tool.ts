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

// A ingestão grava a URL original: encurtador e subdomínio de loja conhecida voltam ao domínio da loja (um grupo só);
// os genéricos viram um grupo à parte. Mesma lista de encurtadores de `offer-monitor/domain/short-links.ts`.
const STORE_SHORTENERS: Record<string, string> = {
  'amzn.to': 'amazon.com.br',
  'a.co': 'amazon.com.br',
  'amzn.com': 'amazon.com.br',
  'shope.ee': 'shopee.com.br',
  'shp.ee': 'shopee.com.br',
  'meli.la': 'mercadolivre.com.br',
  's.click.aliexpress.com': 'aliexpress.com',
  'a.aliexpress.com': 'aliexpress.com',
};
const STORE_ROOTS = ['amazon.com.br', 'shopee.com.br', 'mercadolivre.com.br', 'aliexpress.com'];
const GENERIC_SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.ly', 'is.gd', 'cutt.ly', 'rb.gy']);

function canonicalStore(host: string): string {
  const known = STORE_SHORTENERS[host];
  if (known) return known;
  return STORE_ROOTS.find((root) => host === root || host.endsWith(`.${root}`)) ?? host;
}
const UNKNOWN_STORE = 'link encurtado (loja não identificada)';

const outputSchema = z.union([
  z.object({
    available: z.literal(true),
    window: z.string().min(1).max(40),
    total: z.number().int().positive(),
    // Ofertas que viraram post (agendado ou já enviado): o monitor marca PUBLISHED ao criar o post, antes do envio.
    turnedIntoPosts: z.number().int().nonnegative(),
    // true quando a resposta não cobre tudo: mais ofertas que o teto da amostra ou mais lojas que o teto da lista.
    partial: z.boolean(),
    // Lojas que ficaram fora da lista por causa do teto (as ofertas delas continuam em `total`).
    storesOmitted: z.number().int().nonnegative(),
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
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (GENERIC_SHORTENERS.has(host)) return UNKNOWN_STORE;
    return cleanExternalText(canonicalStore(host), 80) || null;
  } catch {
    return null;
  }
}

/**
 * `ofertas_dos_monitores {days?}`: quantas ofertas cada loja trouxe aos monitores do usuário e quantas foram
 * viraram post. Não é mercado nem venda: sem oferta devolve `available:false`, nunca número inventado.
 */
export function createOfertasDosMonitoresTool(offers: MonitorOffersPort): ReadChatTool {
  return {
    name: 'ofertas_dos_monitores',
    description:
      'Conta, por loja, as ofertas dos monitores do próprio usuário nos últimos dias (days, padrão 7) e quantas viraram post. São seus dados, não do mercado. Se partial for true, diga que não cobre tudo (storesOmitted = lojas fora da lista). Sem dados, não invente números.',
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
      let turnedIntoPosts = 0;
      let total = 0;
      for (const row of rows) {
        const store = storeOf(row.url);
        if (!store) continue;
        total += 1;
        if (row.status === 'PUBLISHED') turnedIntoPosts += 1;
        perStore.set(store, (perStore.get(store) ?? 0) + 1);
      }

      if (total === 0) {
        return {
          available: false,
          reason: `Nenhuma oferta chegou aos monitores do usuário nos últimos ${days} dias.`,
        };
      }
      const ranked = [...perStore]
        .map(([store, count]) => ({ store, offers: count }))
        .sort((a, b) => b.offers - a.offers || a.store.localeCompare(b.store));
      const stores = ranked.slice(0, MAX_STORES);
      const storesOmitted = ranked.length - stores.length;
      return {
        available: true,
        window: `últimos ${days} dias`,
        total,
        turnedIntoPosts,
        partial: rows.length >= MAX_ROWS || storesOmitted > 0,
        storesOmitted,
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
