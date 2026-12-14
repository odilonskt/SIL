import { z } from 'zod';
import { CHAT_POST_PREVIEW_MAX_CHARS, CHAT_TOOLS } from '../contract';
import type { ReadChatTool } from './chat-tool';
import { cleanExternalText, TOOL_TITLE_MAX_CHARS } from './tool-text';

/** Rótulo obrigatório no texto do rascunho (BR-CHAT-014); o link e o aviso de afiliado entram no envio pelo `affiliateLinkId`. */
export const AI_DRAFT_LABEL = 'Gerado por IA';

/** Porta mínima: tudo com `where: { userId }` (BR-CHAT-003); o link vem do próprio usuário, nunca do modelo. */
export interface AdDraftPort {
  findAffiliateLink(
    userId: string,
    productId: string,
  ): Promise<{ id: string; productName: string } | null>;
  createDraft(
    userId: string,
    input: { message: string; affiliateLinkId: string },
  ): Promise<{ id: string; message: string; created: boolean }>;
}

const outputSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.enum(['created', 'existing']),
    postId: z.uuid(),
    preview: z.string().max(CHAT_POST_PREVIEW_MAX_CHARS),
  }),
  z.object({ status: z.literal('no_affiliate_link') }),
]);

/** `gerar_anuncio`: cria só um `SalesPost` DRAFT com o link de afiliado do usuário. Não agenda nem envia. */
export function createGerarAnuncioTool(drafts: AdDraftPort): ReadChatTool {
  return {
    name: 'gerar_anuncio',
    description:
      'Cria um RASCUNHO de post para um produto do usuário (productId de listar_meus_produtos), com o link de afiliado dele. Nada é agendado nem enviado; para agendar use agendar_post com o postId. Sem link de afiliado para o produto, devolve no_affiliate_link: não invente. Não prometa venda nem comissão.',
    effect: 'propose',
    costWeight: 1,
    params: CHAT_TOOLS.gerar_anuncio.params,
    output: outputSchema,
    async execute(ctx, params) {
      const { productId } = CHAT_TOOLS.gerar_anuncio.params.parse(params);
      const link = await drafts.findAffiliateLink(ctx.userId, productId);
      if (!link) return { status: 'no_affiliate_link' };
      // Título de terceiro vai ao texto publicado: quebra @everyone/@here/<@id> (@ de largura total) e <#canal>.
      const name = cleanExternalText(link.productName, TOOL_TITLE_MAX_CHARS)
        .replace(/@/g, '＠')
        .replace(/<#/g, '<＃');
      const draft = await drafts.createDraft(ctx.userId, {
        message: `${name}\n\n(${AI_DRAFT_LABEL})`,
        affiliateLinkId: link.id,
      });
      return {
        status: draft.created ? 'created' : 'existing',
        postId: draft.id,
        preview: cleanExternalText(draft.message, CHAT_POST_PREVIEW_MAX_CHARS),
      };
    },
  };
}
