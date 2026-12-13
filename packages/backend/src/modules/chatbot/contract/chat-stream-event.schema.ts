import { z } from 'zod';
import { chatToolNameSchema, refineToolParams } from './chat-tools';

/** Eventos de stream fechados (BR-CHAT-006). O erro não carrega stack nem detalhe interno. */
export const chatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), delta: z.string().max(4000) }).strict(),
  z
    .object({
      type: z.literal('tool'),
      name: chatToolNameSchema,
      status: z.enum(['started', 'done']),
    })
    .strict(),
  z
    .object({
      type: z.literal('proposed_action'),
      actionId: z.uuid(),
      tool: chatToolNameSchema,
      params: z.record(z.string(), z.unknown()),
    })
    .strict()
    .superRefine((ev, ctx) => refineToolParams(ev.tool, ev.params, ctx, ['params'])),
  z.object({ type: z.literal('end') }).strict(),
  z
    .object({
      type: z.literal('error'),
      code: z.string().min(1).max(64),
      message: z.string().min(1).max(300),
    })
    .strict(),
]);

export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;
