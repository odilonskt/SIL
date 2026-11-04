// MCP de desenvolvimento (stdio, somente leitura). Nada em stdout além do protocolo.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { changeStatus } from './change-status.mjs';
import { ToolError, cap } from './guard.mjs';
import { repoOutline } from './outline.mjs';
import { runCheck } from './run-check.mjs';

export const TOOLS = [
  {
    name: 'change_status',
    description: 'Progresso x/y de uma change OpenSpec, próximas tasks abertas e agente executor.',
    schema: { name: z.string().optional(), next: z.number().int().min(1).max(10).optional() },
    run: changeStatus,
  },
  {
    name: 'run_check',
    description: 'Roda type-check, test, lint ou build de um pacote e devolve só as falhas.',
    schema: {
      package: z.enum(['backend', 'frontend', 'mcp']),
      kind: z.enum(['type-check', 'test', 'lint', 'build']),
      filter: z.string().optional(),
    },
    run: runCheck,
  },
  {
    name: 'repo_outline',
    description: 'Assinaturas e exports de um arquivo .ts/.tsx, sem corpos.',
    schema: { path: z.string() },
    run: repoOutline,
  },
];

export function createServer() {
  const server = new McpServer({ name: 'dev-mcp', version: '0.1.0' });
  for (const t of TOOLS) {
    server.registerTool(
      t.name,
      { description: t.description, inputSchema: t.schema, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } },
      async (args) => {
        try {
          return { content: [{ type: 'text', text: cap(String(await t.run(args))) }] };
        } catch (e) {
          if (!(e instanceof ToolError)) console.error(`dev-mcp: ${t.name}: ${e?.message}`);
          return { isError: true, content: [{ type: 'text', text: e instanceof ToolError ? e.message : 'erro: falha interna' }] };
        }
      },
    );
  }
  return server;
}

// Só conecta quando executado direto (os testes importam createServer sem abrir stdio).
if (process.argv[1] && /server\.mjs$/.test(process.argv[1])) await createServer().connect(new StdioServerTransport());
