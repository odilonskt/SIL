#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ApiClient } from './api-client';
import { ConfigError, loadConfig } from './config';
import { createServer } from './server';

// stdout é exclusivo do protocolo MCP; todo diagnóstico vai para stderr.
function log(message: string): void {
  process.stderr.write(`[affiliate-mcp] ${message}\n`);
}

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (error) {
    log(error instanceof ConfigError ? error.message : 'Falha ao ler a configuração.');
    process.exit(1);
  }

  const server = createServer(new ApiClient(config.apiUrl, config.apiKey), log);
  await server.connect(new StdioServerTransport());
  log(`conectado; API em ${config.apiUrl}`);
}

main().catch((error: unknown) => {
  log(`falha ao iniciar: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
