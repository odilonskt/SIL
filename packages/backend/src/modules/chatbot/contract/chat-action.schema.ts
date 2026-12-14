import { z } from 'zod';
import { chatToolNameSchema } from './chat-tools';

export const CHAT_ACTION_STATUSES = [
  'PENDING',
  'CONFIRMING',
  'CONFIRMED',
  'CANCELED',
  'EXPIRED',
  'UNDONE',
  'FAILED',
] as const;

export const chatActionStatusSchema = z.enum(CHAT_ACTION_STATUSES);
export type ChatActionStatus = z.infer<typeof chatActionStatusSchema>;

/** Resumo montado no servidor a partir do banco (BR-CHAT-016): nunca texto do modelo. */
export const chatActionSummarySchema = z
  .object({
    postId: z.uuid(),
    preview: z.string().max(400),
    channels: z
      .array(
        z
          .object({ platform: z.string().min(1).max(40), label: z.string().max(120).nullable() })
          .strict(),
      )
      .max(50),
    scheduledAt: z.iso.datetime(),
    /** Mesmo instante em horário de Brasília, já formatado ("12/12/2026 14:30"). */
    scheduledAtBrt: z.string().min(1).max(40),
    warnings: z.array(z.string().min(1).max(300)).max(5),
  })
  .strict();

export const chatActionResultSchema = z
  .object({ postId: z.uuid(), status: z.string().min(1).max(20), scheduledAt: z.iso.datetime() })
  .strict();

/** Corpo de `GET /chatbot/actions/:id` e das respostas de confirm, cancel e undo. */
export const chatActionViewSchema = z
  .object({
    id: z.uuid(),
    tool: chatToolNameSchema,
    status: chatActionStatusSchema,
    /** `null` quando o post deixou de existir. */
    summary: chatActionSummarySchema.nullable(),
    expiresAt: z.iso.datetime(),
    /** Só em ação CONFIRMED com o prazo de desfazer ainda aberto. */
    undoableUntil: z.iso.datetime().nullable(),
    result: chatActionResultSchema.nullable(),
  })
  .strict();

export type ChatActionSummary = z.infer<typeof chatActionSummarySchema>;
export type ChatActionView = z.infer<typeof chatActionViewSchema>;
