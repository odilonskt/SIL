import type { ZodRawShape } from 'zod';
import type { ApiClient } from '../client';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputShape: ZodRawShape;
  run: (client: ApiClient, args: Record<string, unknown>) => Promise<unknown>;
}

export function textResult(data: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

export function errorResult(error: unknown): ToolResult {
  const message = error instanceof Error ? error.message : 'Erro desconhecido';
  return { content: [{ type: 'text', text: message }], isError: true };
}
