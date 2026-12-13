import { z } from 'zod';

export const CHAT_PLAN_OFFER_QUESTION = 'Quer ativar um plano que inclui isso?';

/**
 * Oferta mostrada depois do teste único (BR-CHAT-022): pergunta, link da página de planos existente e roteiro que leva
 * à conexão dos bots já suportados. Sem preço, sem prazo e sem promessa de venda ou resultado. O nome do plano não
 * vai aqui: quais planos incluem o chat é decisão do dono (BR-CHAT-008, aberta) e o texto não pode inventá-la.
 */
export const chatPlanOfferSchema = z
  .object({
    question: z.literal(CHAT_PLAN_OFFER_QUESTION),
    plansPath: z.literal('/precos'),
    /** Roteiro guiado, só se o usuário aceitar: telas que já existem no painel. */
    onboarding: z
      .array(z.object({ label: z.string().min(1).max(80), path: z.string().regex(/^\/[a-z/-]*$/) }))
      .min(1)
      .max(5),
  })
  .strict();

export type ChatPlanOffer = z.infer<typeof chatPlanOfferSchema>;

export function buildChatPlanOffer(): ChatPlanOffer {
  return chatPlanOfferSchema.parse({
    question: CHAT_PLAN_OFFER_QUESTION,
    plansPath: '/precos',
    onboarding: [
      { label: 'Conectar o bot do Telegram', path: '/bots/telegram' },
      { label: 'Conectar o bot do Discord', path: '/bots/discord' },
      { label: 'Conectar o WhatsApp', path: '/bots/whatsapp' },
    ],
  });
}
