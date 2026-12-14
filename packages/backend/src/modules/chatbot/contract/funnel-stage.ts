/** Etapas do funil, na ordem, e a fonte de cada uma em dado existente (BR-CHAT-005). */
export const FUNNEL_STAGES = [
  'pesquisado',
  'anuncio_criado',
  'arte_criada',
  'agendado',
  'publicado',
  'com_cliques',
] as const;

export type FunnelStage = (typeof FUNNEL_STAGES)[number];

export interface FunnelStageSource {
  model: string;
  condition: string;
}

/** `null` = sem fonte ainda (arte_criada até #849; nunca derivada de SalesPost.imageUrl). */
export const FUNNEL_STAGE_SOURCES: Record<FunnelStage, readonly FunnelStageSource[] | null> = {
  pesquisado: [{ model: 'AffiliateLink', condition: 'userId e productId' }],
  anuncio_criado: [
    { model: 'AiGeneration', condition: 'userId, productId e result = success' },
    {
      model: 'SalesPost',
      condition: 'userId, status DRAFT e affiliateLink.productId',
    },
  ],
  arte_criada: null,
  agendado: [{ model: 'SalesPost', condition: 'userId e scheduledAt não nulo' }],
  publicado: [{ model: 'SalesPostTarget', condition: 'status SENT, post do usuário' }],
  com_cliques: [{ model: 'AffiliateLinkClick', condition: 'isBot = false, link do usuário' }],
};
