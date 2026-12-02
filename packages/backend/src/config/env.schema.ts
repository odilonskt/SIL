import { z } from 'zod';

function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

const envObjectSchema = z.object({
  // Obrigatorio (sem default): um deploy sem a variavel nao pode subir com configuracao de desenvolvimento
  // (Swagger ligado, CSP desligada, cookie sem `secure`).
  NODE_ENV: z.enum(['development', 'production', 'test']),
  DATABASE_URL: z.string().url('DATABASE_URL deve ser uma URL de conexão válida'),
  // Pool de conexoes do Postgres (por instancia). Total no banco = instancias x DATABASE_POOL_MAX.
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).max(100).default(2),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),
  DATABASE_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET deve ter pelo menos 16 caracteres'),
  FRONTEND_URL: z.string().url().optional(),
  API_BASE_URL: z.string().url().optional(),
  // Origens do CORS, separadas por vírgula. O CORS usa credentials, então nunca `*` (#34).
  CORS_ORIGINS: z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    const list = v
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    return list.length ? list : undefined;
  }, z.array(z.string().refine(isOrigin, 'cada origem deve ser http(s)://host[:porta], sem caminho e sem *')).optional()),
  // Nome antigo, lido só para pedir a renomeação em produção.
  CORS_ORIGIN: z.string().optional(),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),

  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_CALLBACK_URL: z.string().url().optional(),

  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_CALLBACK_URL: z.string().url().optional(),

  MERCADOPAGO_ACCESS_TOKEN: z.string().optional(),
  MERCADOPAGO_WEBHOOK_SECRET: z.string().optional(),

  // Janela (dias) da reconciliação diária de pagamentos com a API do Mercado Pago.
  // Só lista e registra divergências; nunca corrige valores sozinha.
  RECONCILE_DAYS: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.coerce.number().int().min(1).max(30).default(3),
  ),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Desconto de primeira compra para indicados (%). Inteiro de 1 a 50.
  REFERRAL_DISCOUNT_PERCENT: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z
      .string()
      .regex(/^\d{1,3}$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(50))
      .default(10),
  ),

  // Nº de proxies de confiança à frente do backend (0 = ignora X-Forwarded-For; 1 = nginx).
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),

  REDIS_URL: z.string().url().optional(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    // só decimal simples: Number() aceitaria 0x1F, 5e2, +587
    z
      .string()
      .regex(/^[1-9]\d{0,4}$/)
      .transform(Number)
      .pipe(z.number().max(65535))
      .optional(),
  ),
  SMTP_SECURE: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v),
    z
      .enum(['true', 'false', '1', '0'], {
        error: 'SMTP_SECURE deve ser um destes valores: true, false, 1, 0',
      })
      .transform((v) => v === 'true' || v === '1')
      .optional(),
  ),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['smtp']).default('smtp'),

  CREDENTIAL_ENCRYPTION_KEY: z.string().optional(),
  // Chave anterior, só durante a rotação: `decrypt` a tenta depois da atual (ver CredentialCryptoService).
  CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: z.string().optional(),

  EBAY_CLIENT_ID: z.string().optional(),
  EBAY_CLIENT_SECRET: z.string().optional(),

  ETSY_API_KEY: z.string().optional(),

  ALIEXPRESS_APP_KEY: z.string().optional(),
  ALIEXPRESS_APP_SECRET: z.string().optional(),

  SHOPEE_AFFILIATE_APP_ID: z.string().optional(),
  SHOPEE_AFFILIATE_SECRET: z.string().optional(),

  TIKTOK_SHOP_APP_KEY: z.string().optional(),
  TIKTOK_SHOP_APP_SECRET: z.string().optional(),

  JD_UNION_APP_KEY: z.string().optional(),
  JD_UNION_APP_SECRET: z.string().optional(),
  JD_UNION_ACCESS_TOKEN: z.string().optional(),

  RAKUTEN_AFFILIATE_ID: z.string().optional(),
  RAKUTEN_APPLICATION_ID: z.string().optional(),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),

  DISCORD_BOT_TOKEN: z.string().optional(),
  DISCORD_APPLICATION_ID: z.string().optional(),
  DISCORD_PUBLIC_KEY: z.string().optional(),
  DISCORD_INVITE_URL: z.string().url().optional(),

  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MAX_GENERATIONS_PER_MINUTE: z.coerce.number().int().min(1).default(5),

  // Previews de marketplace por usuário por minuto (inclui cache hit); a cota mensal vem do plano. Ver #79/#209.
  MARKETPLACE_PREVIEW_MAX_PER_MINUTE: z.coerce.number().int().min(1).default(10),

  ANALYTICS_LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),

  // Janela de deduplicacao de cliques por (IP, link): cliques do mesmo IP dentro desse intervalo contam uma vez.
  CLICK_DEDUP_SECONDS: z.coerce.number().int().min(1).default(600),

  // Timeout (ms) para toda chamada fetch de saida do backend (fetchWithTimeout). Entre 1s e 60s.
  HTTP_FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // Composer (#208): janela de dedupe (mesmo produto no mesmo canal) e intervalo minimo entre publicacoes de um canal.
  COMPOSER_DEDUPE_WINDOW_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
});

// Segredo do webhook do Telegram: a única defesa da rota pública (sem JWT). Mínimo de 32 caracteres
// (ex.: `openssl rand -hex 32`); em produção com o bot ligado ele é obrigatório. Ver #80.
export const TELEGRAM_WEBHOOK_SECRET_MIN_LENGTH = 32;

// Sem elas produção sobe quebrada: CORS só libera localhost, credenciais não cifram, Redis e links apontam
// para localhost (#34).
const PRODUCTION_REQUIRED = [
  'REDIS_URL',
  'FRONTEND_URL',
  'API_BASE_URL',
  'CORS_ORIGINS',
  'CREDENTIAL_ENCRYPTION_KEY',
] as const;
export const CREDENTIAL_ENCRYPTION_KEY_MIN_BYTES = 32;

const envSchema = envObjectSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV === 'production') {
    for (const name of PRODUCTION_REQUIRED) {
      if (env[name]) continue;
      ctx.addIssue({
        code: 'custom',
        path: [name],
        message:
          name === 'CORS_ORIGINS' && env.CORS_ORIGIN
            ? 'renomeie CORS_ORIGIN para CORS_ORIGINS (lista separada por vírgula)'
            : 'obrigatória em produção',
      });
    }
    const key = env.CREDENTIAL_ENCRYPTION_KEY;
    if (key && Buffer.byteLength(key, 'utf8') < CREDENTIAL_ENCRYPTION_KEY_MIN_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['CREDENTIAL_ENCRYPTION_KEY'],
        message: `deve ter pelo menos ${CREDENTIAL_ENCRYPTION_KEY_MIN_BYTES} bytes em produção (ex.: openssl rand -hex 32)`,
      });
    }
  }

  if (!env.TELEGRAM_BOT_TOKEN) return;
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    if (env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['TELEGRAM_WEBHOOK_SECRET'],
        message: `obrigatório em produção quando TELEGRAM_BOT_TOKEN está definido (mínimo ${TELEGRAM_WEBHOOK_SECRET_MIN_LENGTH} caracteres)`,
      });
    }
    return;
  }
  if (secret.length < TELEGRAM_WEBHOOK_SECRET_MIN_LENGTH) {
    ctx.addIssue({
      code: 'custom',
      path: ['TELEGRAM_WEBHOOK_SECRET'],
      message: `deve ter pelo menos ${TELEGRAM_WEBHOOK_SECRET_MIN_LENGTH} caracteres quando TELEGRAM_BOT_TOKEN está definido`,
    });
  }
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Variáveis de ambiente inválidas:\n${issues}`);
  }

  return result.data;
}
