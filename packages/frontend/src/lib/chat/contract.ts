import { z } from "zod";

/**
 * Espelho do contrato do backend (packages/backend/src/modules/chatbot/contract, PR #943).
 * Não há pacote compartilhado no monorepo: ao mudar o contrato, mude aqui e rode a fixture em contract.test.ts.
 * `userId` nunca existe no cliente (BR-CHAT-003).
 */
export const CHAT_MAX_MESSAGE_LENGTH = 2000;

export const chatToolNameSchema = z.enum([
  "pesquisar_produto",
  "tendencias_mercado",
  "gerar_anuncio",
  "abrir_no_canvas",
  "agendar_post",
]);
export type ChatToolName = z.infer<typeof chatToolNameSchema>;

export const chatSourceSchema = z.object({
  kind: z.enum(["product", "link", "post"]),
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(200),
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
    status: z.enum(["started", "done"]),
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
export const QUOTA_ERROR_CODE = "QUOTA_EXCEEDED";

/** Link do servidor só vale se for rota do próprio app (nunca URL externa nem "//host"). */
const appHref = z.string().regex(/^\/(?!\/)[^\s\\]*$/);

/** Teste único: o servidor diz se já foi usado e para onde levar quem quer um plano. Nada de plano/preço no front. */
export const chatAccessSchema = z.object({
  trial: z.object({ used: z.boolean() }),
  upgrade: z.object({ planName: z.string().min(1).max(60).nullable(), href: appHref }),
});
export type ChatAccess = z.infer<typeof chatAccessSchema>;
