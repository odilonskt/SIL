import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ApiClient } from './client';
import { metricsTools } from './tools/metrics';
import { productTools } from './tools/products';
import { errorResult, textResult, type ToolDefinition } from './tools/types';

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
  for (const tool of allTools) {
    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.inputShape },
      (args: unknown) => runTool(tool, client, args),
    );
  }
  return server;
}
