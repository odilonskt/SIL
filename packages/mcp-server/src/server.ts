import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z, type ZodRawShape } from 'zod';
import type { ApiClient } from './client';
import { metricsTools } from './tools/metrics';
import { productTools } from './tools/products';
import { errorResult, textResult, type ToolDefinition, type ToolResult } from './tools/types';

export const allTools: ToolDefinition[] = [...productTools, ...metricsTools];

export async function runTool(tool: ToolDefinition, client: ApiClient, rawArgs: unknown) {
  try {
    const args = z.object(tool.inputShape).parse(rawArgs ?? {});
    return textResult(await tool.run(client, args));
  } catch (error) {
    return errorResult(error);
  }
}

export function createServer(client: ApiClient): McpServer {
  const server = new McpServer({ name: 'promo-mcp-server', version: '0.1.0' });
  // A assinatura genérica de registerTool infere o schema do zod a fundo demais
  // para um ZodRawShape dinâmico (TS2589); o runTool já valida os args com o zod.
  const register = server.registerTool.bind(server) as (
    name: string,
    config: { description: string; inputSchema: ZodRawShape },
    cb: (args: unknown) => Promise<ToolResult>,
  ) => unknown;
  for (const tool of allTools) {
    register(
      tool.name,
      { description: tool.description, inputSchema: tool.inputShape },
      (args: unknown) => runTool(tool, client, args),
    );
  }
  return server;
}
