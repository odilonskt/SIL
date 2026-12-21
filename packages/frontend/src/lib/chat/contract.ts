import { z } from "zod";

/**
 * Espelho do contrato do backend (packages/backend/src/modules/chatbot/contract, PR #943).
 * Não há pacote compartilhado no monorepo: ao mudar o contrato, mude aqui e rode a fixture em contract.test.ts.
 * `userId` nunca existe no cliente (BR-CHAT-003).
 */
export const CHAT_MAX_MESSAGE_LENGTH = 2000;

/** Mesma lista do backend (`chatbot/contract/chat-tools.ts`); ferramenta nova sem rótulo aqui é ignorada no stream. */
export const chatToolNameSchema = z.enum([
  "pesquisar_produto",
  "tendencias_mercado",
  "ofertas_dos_monitores",
  "listar_rascunhos",
  "listar_meus_produtos",
  "gerar_anuncio",
  "abrir_no_canvas",
  "agendar_post",
]);
export type ChatToolName = z.infer<typeof chatToolNameSchema>;

export const chatSourceSchema = z.object({
  kind: z.enum(["product", "link", "post"]),
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(200),
  /** Cartão de produto (#883): tudo opcional; sem dado, o cartão mostra só o título e a fonte. */
  imageUrl: z
    .url()
    .refine((u) => u.startsWith("https://"))
    .optional(),
  price: z.string().min(1).max(40).optional(),
  store: z.string().min(1).max(60).optional(),
});
export type ChatSource = z.infer<typeof chatSourceSchema>;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().min(1).max(CHAT_MAX_MESSAGE_LENGTH),
  sources: z.array(chatSourceSchema).max(20),
  createdAt: z.iso.datetime(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const chatStreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), delta: z.string().max(4000) }),
  z.object({
    type: z.literal("tool"),
    name: chatToolNameSchema,
    status: z.enum(["started", "done", "error"]),
    /** Quanto o passo levou (#903); o servidor mede, o cliente só mostra. */
    durationMs: z.number().int().min(0).optional(),
  }),
  z.object({
    type: z.literal("proposed_action"),
    actionId: z.uuid(),
    tool: chatToolNameSchema,
    params: z.record(z.string(), z.unknown()),
  }),
  z.object({ type: z.literal("end") }),
  z.object({
    type: z.literal("error"),
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(300),
  }),
]);
export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;

/** Cota diária informada pelo servidor; o cliente só exibe (o contrato ainda não a traz: ver #881/#855). */
export const chatQuotaSchema = z.object({
  limit: z.number().int().min(0),
  used: z.number().int().min(0),
  /** Quando a cota renova (ISO), decidido pelo servidor. */
  resetsAt: z.iso.datetime().optional(),
});
export type ChatQuota = z.infer<typeof chatQuotaSchema>;

/** Código de erro do stream que significa cota esgotada (igual ao do backend: 429 antes do stream e evento de erro). */
export const QUOTA_ERROR_CODE = "CHAT_QUOTA_EXCEEDED";
/** Cota mensal do plano esgotada (403 do backend, BR-CHAT-008): só some quando o GET /state diz que renovou. */
export const MONTHLY_QUOTA_ERROR_CODE = "CHAT_MONTHLY_QUOTA";

/** Link do servidor só vale se for rota do próprio app (nunca URL externa nem "//host"). */
const appHref = z.string().regex(/^\/(?!\/)[^\s\\]*$/);

/** Teste único: o servidor diz se já foi usado e para onde levar quem quer um plano. Nada de plano/preço no front. */
export const chatAccessSchema = z.object({
  /** Legado: o teste único foi removido (cota mensal); o backend não envia mais. */
  trial: z.object({ used: z.boolean() }).optional(),
  upgrade: z.object({ planName: z.string().min(1).max(60).nullable(), href: appHref }),
  /** Roteiros que o plano não inclui (#907); o servidor decide, o front só explica e leva ao upgrade. */
  blockedScripts: z.array(z.enum(["search", "trends", "ad", "promote"])).optional(),
});
export type ChatAccess = z.infer<typeof chatAccessSchema>;

/** Etapas do funil na ordem do backend (funnel-stage.ts, BR-CHAT-005). */
export const FUNNEL_STAGES = [
  "pesquisado",
  "anuncio_criado",
  "arte_criada",
  "agendado",
  "publicado",
  "com_cliques",
] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];

/** Só números reais da conta (#889): `count` null = etapa sem fonte ainda, nunca zero inventado. */
export const chatFunnelSchema = z.object({
  stages: z.array(
    z.object({ stage: z.enum(FUNNEL_STAGES), count: z.number().int().min(0).nullable() })
  ),
  next: z.object({ tool: chatToolNameSchema, label: z.string().min(1).max(80) }).nullable(),
});
export type ChatFunnel = z.infer<typeof chatFunnelSchema>;

/** Roteiro "Divulgar" (#893): texto editável, destinos com prévia e o resultado de cada envio. */
export const chatPromoSchema = z.object({
  id: z.uuid(),
  text: z.string().min(1).max(CHAT_MAX_MESSAGE_LENGTH),
  destinations: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        name: z.string().min(1).max(80),
        preview: z.string().max(300),
      })
    )
    .max(10),
});
export type ChatPromo = z.infer<typeof chatPromoSchema>;

export type PromoResult = { destinationId: string; status: "sent" | "failed" | "scheduled" };

/** Motivo opcional de "não ajudou" (#908): lista curta fixa. */
export const FEEDBACK_REASONS = ["wrong", "unclear", "outdated", "other"] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];
export const FEEDBACK_COMMENT_MAX = 200;
export const chatFeedbackSchema = z.object({
  value: z.enum(["up", "down"]),
  reason: z.enum(FEEDBACK_REASONS).optional(),
  comment: z.string().max(FEEDBACK_COMMENT_MAX).optional(),
});
export type ChatFeedback = z.infer<typeof chatFeedbackSchema>;
