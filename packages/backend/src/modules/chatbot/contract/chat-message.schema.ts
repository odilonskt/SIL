import { z } from 'zod';
import { CHAT_MAX_MESSAGE_LENGTH } from './chat-limits';

export const CHAT_ROLES = ['user', 'assistant'] as const;

export const chatSourceSchema = z
  .object({
    kind: z.enum(['product', 'link', 'post']),
    id: z.string().min(1).max(64),
    label: z.string().min(1).max(200),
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
