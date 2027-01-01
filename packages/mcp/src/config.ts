import { z } from 'zod';

export interface McpConfig {
  apiKey: string;
  apiUrl: string;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const configSchema = z.object({
  AFFILIATE_API_KEY: z
    .string({ error: 'AFFILIATE_API_KEY não definida' })
    .trim()
    .min(1, 'AFFILIATE_API_KEY está vazia'),
  AFFILIATE_API_URL: z
    .string({ error: 'AFFILIATE_API_URL não definida' })
    .trim()
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'AFFILIATE_API_URL deve ser uma URL http(s) válida, ex.: http://127.0.0.1:3001/api/v1')
    // A chave vai em todo pedido: fora da própria máquina, só por https (BR-SEC-009).
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'https:' || LOOPBACK_HOSTS.has(url.hostname);
      } catch {
        return true;
      }
    }, 'AFFILIATE_API_URL precisa usar https (http só vale para 127.0.0.1, ::1 ou localhost)'),
});

export class ConfigError extends Error {}

// A chave e a URL chegam só por ambiente: argumento de linha de comando apareceria na lista de processos.
// As mensagens citam o nome da variável, nunca o valor (zod não ecoa o input nesses erros).
export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `- ${issue.message}`).join('\n');
    throw new ConfigError(`Configuração inválida do servidor MCP:\n${problems}`);
  }

  return {
    apiKey: parsed.data.AFFILIATE_API_KEY,
    apiUrl: parsed.data.AFFILIATE_API_URL.replace(/\/+$/, ''),
  };
}
