import { z } from 'zod';

const configSchema = z.object({
  PROMO_API_URL: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//.test(value), 'PROMO_API_URL deve usar http ou https'),
  PROMO_API_KEY: z.string().min(1, 'PROMO_API_KEY é obrigatória'),
});

export interface Config {
  apiUrl: string;
  apiKey: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    // Só os nomes/mensagens dos campos: nunca ecoar os valores (a chave é segredo).
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Configuração inválida do MCP (${problems})`);
  }
  return {
    apiUrl: parsed.data.PROMO_API_URL.replace(/\/+$/, ''),
    apiKey: parsed.data.PROMO_API_KEY,
  };
}
