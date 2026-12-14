import { z } from 'zod';
import { CHAT_MAX_MESSAGE_LENGTH } from './chat-limits';

export const CHAT_ROLES = ['user', 'assistant'] as const;

export const chatSourceSchema = z
  .object({
    kind: z.enum(['product', 'link', 'post']),
    id: z.string().min(1).max(64),
    label: z.string().min(1).max(200),
    /** Só https (BR-CHAT-015): o servidor descarta qualquer outro esquema antes de chegar aqui. */
    imageUrl: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
    /** Preço já formatado no servidor em pt-BR (ex.: "R$ 49,90"); o cliente só exibe. */
    price: z.string().min(1).max(40).optional(),
    store: z.string().min(1).max(60).optional(),
  })
  .strict();

export const chatMessageSchema = z
  .object({
    role: z.enum(CHAT_ROLES),
    text: z.string().min(1).max(CHAT_MAX_MESSAGE_LENGTH),
    sources: z.array(chatSourceSchema).max(20),
    createdAt: z.iso.datetime(),
  })
  .strict();

export type ChatSource = z.infer<typeof chatSourceSchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
