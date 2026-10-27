import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ZodError } from 'zod';
import { ApiClient, ApiError } from './api-client';
import { tools } from './tools';

export const SERVER_NAME = 'affiliate-mcp';
export const SERVER_VERSION = '1.0.0';

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

function errorResult(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

// Falha de requisição vira resultado de erro da ferramenta: o processo nunca cai por causa da API.
function toErrorResult(error: unknown, log: (message: string) => void): ToolResult {
  if (error instanceof ApiError) {
    log(`erro da API${error.status ? ` (HTTP ${error.status})` : ''}: ${error.message}`);
    return errorResult(error.message);
  }
  if (error instanceof ZodError) {
    return errorResult(`Parâmetros inválidos: ${error.issues.map((issue) => issue.message).join('; ')}`);
  }
  log(`erro inesperado: ${error instanceof Error ? error.message : String(error)}`);
  return errorResult('Erro inesperado no servidor MCP.');
}

export function createServer(client: ApiClient, log: (message: string) => void = () => undefined): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputShape,
        annotations: {
          title: tool.title,
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args: unknown): Promise<ToolResult> => {
        try {
          const data = await tool.run(client, args);
          return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
        } catch (error) {
          return toErrorResult(error, log);
        }
      },
    );
  }

  return server;
}
