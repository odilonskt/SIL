import { z } from 'zod';
import { CHAT_TOOLS, type ChatSource } from '../contract';
import type { ReadChatTool } from './chat-tool';
import { cleanExternalText } from './tool-text';

/** Cliques humanos por categoria só dos links do usuário (`AnalyticsService.getUserClicksByCategory`). */
export interface ClicksByCategoryPort {
  getUserClicksByCategory(
    userId: string,
  ): Promise<readonly { category: string; clickCount: number }[]>;
}

export const TRENDS_NOTE = 'dados dos seus links';
export const TRENDS_SOURCE_LABEL = 'Cliques dos seus links por categoria';
const MAX_CATEGORIES = 10;

const outputSchema = z.union([
  z.object({
    available: z.literal(true),
    window: z.string().min(1).max(80),
    categories: z
      .array(
        z.object({
          name: z.string().min(1).max(80),
          clicks: z.number().int().nonnegative(),
        }),
      )
      .min(1)
      .max(MAX_CATEGORIES),
    note: z.literal(TRENDS_NOTE),
  }),
  z.object({ available: z.literal(false), reason: z.string().min(1).max(200) }),
]);

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * `tendencias_mercado {category?}`: só os cliques dos links do próprio usuário (BR-CHAT-014). Não é tendência de
 * mercado: sem cliques devolve `available:false`, nunca número inventado.
 */
export function createTendenciasMercadoTool(analytics: ClicksByCategoryPort): ReadChatTool {
  return {
    name: 'tendencias_mercado',
    description:
      'Mostra os cliques dos links do próprio usuário por categoria (seus dados, não do mercado todo). Se available for false, diga que ainda não há dados; nunca invente números nem tendência de mercado.',
    effect: 'read',
    costWeight: 1,
    params: CHAT_TOOLS.tendencias_mercado.params,
    output: outputSchema,
    async execute(ctx, params) {
      const { category } = CHAT_TOOLS.tendencias_mercado.params.parse(params);
      // userId só do contexto do servidor: o serviço escopa pelos links do usuário.
      const rows = await analytics.getUserClicksByCategory(ctx.userId);

      const wanted = category ? normalize(cleanExternalText(category, 100)) : '';
      const categories = rows
        .map((row) => ({
          name: cleanExternalText(row.category, 80),
          clicks: Number.isFinite(row.clickCount) ? Math.max(0, Math.trunc(row.clickCount)) : 0,
        }))
        .filter((row) => row.name && row.clicks > 0)
        .filter((row) => !wanted || normalize(row.name).includes(wanted));

      if (categories.length === 0) {
        return {
          available: false,
          reason: wanted
            ? 'Nenhum clique registrado nessa categoria nos links do usuário.'
            : 'Ainda não há cliques registrados nos links do usuário.',
        };
      }
      return {
        available: true,
        window: 'todo o período registrado',
        categories: categories.slice(0, MAX_CATEGORIES),
        note: TRENDS_NOTE,
      };
    },
    toSources(output): ChatSource[] {
      const shown = outputSchema.safeParse(output);
      if (!shown.success || !shown.data.available) return [];
      return [{ kind: 'link', id: 'cliques-por-categoria', label: TRENDS_SOURCE_LABEL }];
    },
  };
}
