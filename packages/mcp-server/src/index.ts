#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ApiClient } from './client';
import { loadConfig } from './config';
import { createServer } from './server';

async function main() {
  const server = createServer(new ApiClient(loadConfig()));
  await server.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  // stdout é o canal do protocolo MCP; erros vão para stderr, sem a chave.
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar o MCP');
  process.exit(1);
});
