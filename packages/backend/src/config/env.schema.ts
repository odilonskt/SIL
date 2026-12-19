import { z } from 'zod';
import {
  CHAT_MAX_HISTORY_MESSAGES,
  CHAT_MAX_STEPS_CEILING,
  CHAT_RUN_TIMEOUT_MS_CEILING,
  CHAT_USER_MAX_PER_DAY_CEILING,
  CHAT_USER_MAX_PER_MINUTE_CEILING,
} from '../modules/chatbot/contract/chat-limits';
import { isLocalEnv } from './node-env';

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' ? value.trim() || undefined : value;

const envObjectSchema = z.object({
  // Obrigatorio (sem default): um deploy sem a variavel nao pode subir com configuracao de desenvolvimento
  // (Swagger ligado, CSP desligada, cookie sem `secure`).
  NODE_ENV: z.enum(['development', 'production', 'test']),
  DATABASE_URL: z.string().url('DATABASE_URL deve ser uma URL de conexão válida'),
  // Pool de conexoes do Postgres (por instancia). Total no banco = instancias x DATABASE_POOL_MAX.
  DATABASE_POOL_MIN: z.coerce.number().int().min(0).max(100).default(2),
  // Conferencia de preco e estoque antes de publicar (#555). Falha aberta: erro, timeout ou provider sem dados
  // nunca bloqueiam. Desligar com PRODUCT_CHECK_ENABLED=false.
  PRODUCT_CHECK_ENABLED: z.enum(['true', 'false']).default('true'),
  // Alta de preco acima disso (em %) sobre o preco de referencia do produto impede o envio.
  PRODUCT_PRICE_TOLERANCE_PERCENT: z.coerce.number().min(0).max(100).default(5),
  PRODUCT_CHECK_TIMEOUT_MS: z.coerce.number().int().min(500).max(15000).default(4000),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),
  DATABASE_POOL_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(5000),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET deve ter pelo menos 16 caracteres'),
  // Cifra o JWT no cookie (camada extra). Obrigatória em produção; gere com: openssl rand -hex 32
  JWT_COOKIE_ENCRYPTION_KEY: z
    .string()
    .min(32, 'JWT_COOKIE_ENCRYPTION_KEY deve ter pelo menos 32 caracteres')
    .optional(),
  // Chave do HMAC que pseudonimiza e-mail em log e em jobId da fila (`hashRecipient`, #809). Separada das demais:
  // trocar invalida só esses identificadores. Obrigatória fora de dev/test; gere com: openssl rand -hex 32
  // Vazia (`LOG_PII_HMAC_KEY=` do .env.example) vale como ausente.
  LOG_PII_HMAC_KEY: z.preprocess(
    // Só em branco = ausente; chave não vazia mantém o valor original (sem trim, o hash não muda).
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .refine(
        (v) => Buffer.byteLength(v, 'utf8') >= 32,
        'LOG_PII_HMAC_KEY deve ter pelo menos 32 bytes',
      )
      .optional(),
  ),
  // Duracao do JWT, da Session e do cookie. Unidade obrigatoria (s, m, h, d, w): sem ela o jsonwebtoken le ms.
  JWT_EXPIRATION: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z
      .string()
      .regex(
        /^[1-9]\d*[smhdw]$/,
        'JWT_EXPIRATION deve ser um numero inteiro com unidade s, m, h, d ou w (ex.: 7d)',
      )
      .default('7d'),
  ),
  // Nivel minimo do logger do Nest (error < warn < info < debug < verbose).
  LOG_LEVEL: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.enum(['error', 'warn', 'info', 'debug', 'verbose']).default('info'),
  ),
  // Porta HTTP da API (o mapeamento da porta do host no compose usa APP_PORT, que o backend nao le).
  PORT: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.coerce.number().int().min(1).max(65535).default(3001),
  ),
  FRONTEND_URL: z.string().url().optional(),
  API_BASE_URL: z.string().url().optional(),

  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),

  // Idade minima (minutos) de um post SCHEDULED vencido para o sweeper reenfileira-lo (#60).
  SALES_POST_SWEEP_AFTER_MINUTES: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim() || undefined : v),
    z.coerce.number().int().min(1).max(1440).default(15),
  ),

  // Stripe (opcional; sem elas o checkout "stripe" responde 503). Aceita chave de teste e live sem diferenca de
  // comportamento. Vazio no .env conta como ausente.
  STRIPE_SECRET_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^sk_(test|live)_\S+$/, 'deve comecar com sk_test_ ou sk_live_')
      .optional(),
  ),
  STRIPE_WEBHOOK_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^whsec_\S+$/, 'deve comecar com whsec_')
      .optional(),
  ),
  // Teste grátis no cadastro (BR-PAY-022): conta nova começa no Profissional mensal por N dias e volta ao FREE no
  // vencimento (BR-PAY-011). 0 desliga: a conta nova entra direto no FREE.
  SIGNUP_TRIAL_DAYS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(90).default(7),
  ),
  // Prazo do checkout (Checkout Session expires_at). Limites da Stripe: 30 min a 24 h.
  STRIPE_CHECKOUT_TTL_MINUTES: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(30).max(1440).default(30),
  ),
  // Moedas aceitas no checkout Stripe (ISO 4217, separadas por virgula). Cada uma ainda precisa de PlanPrice.
  STRIPE_ENABLED_CURRENCIES: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .default('brl,usd,eur')
      .transform((value) =>
        value
          .split(',')
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean),
      )
      .pipe(
        z
          .array(
            z.string().regex(/^[a-z]{3}$/, 'cada moeda deve ser um codigo ISO 4217 de 3 letras'),
          )
          .min(1),
      ),
  ),
  // Stripe Tax (automatic_tax) no checkout. Desligado por padrao: exige cadastro fiscal no painel da Stripe.
  STRIPE_TAX_ENABLED: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  ),
  // Tolerancia (s) entre o timestamp assinado do webhook e o relogio local; reduz a janela de replay.
  STRIPE_WEBHOOK_TOLERANCE_SECONDS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(30).max(3600).default(300),
  ),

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

  // N� de proxies de confian�a � frente do backend (0 = ignora X-Forwarded-For; 1 = nginx).
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),

  // Segredo que o Worker do front (Cloudflare) envia em x-sil-proxy-secret junto com o IP real em x-sil-client-ip.
  // Vazio = desligado (req.ip continua o do ALB). Nunca logar. Ver config/forwarded-client-ip.ts.
  FRONTEND_PROXY_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),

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
  // Remetente por fluxo; sem eles vale o MAIL_FROM. Permite subdomínios separados (transacional x marketing).
  MAIL_FROM_TRANSACTIONAL: z.string().optional(),
  MAIL_FROM_MARKETING: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['smtp']).default('smtp'),

  // Chave que cifra as credenciais de canais em repouso (AES-256-GCM). Mínimo de 32 caracteres; obrigatória em
  // produção (superRefine). Vazia (como no .env.example) vale como ausente. A PREVIOUS só serve para decifrar durante
  // a rotação (docs/DEPLOY_AWS.md); gere com: openssl rand -hex 32
  CREDENTIAL_ENCRYPTION_KEY: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(32, 'CREDENTIAL_ENCRYPTION_KEY deve ter pelo menos 32 caracteres').optional(),
  ),
  CREDENTIAL_ENCRYPTION_KEY_PREVIOUS: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    // Só decifra: aceita chave legada curta (o schema antigo aceitava qualquer string); a atual exige 32+.
    z.string().min(1).optional(),
  ),

  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_BOT_USERNAME: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),

  DISCORD_BOT_TOKEN: z.string().optional(),
  DISCORD_APPLICATION_ID: z.string().optional(),
  DISCORD_PUBLIC_KEY: z.string().optional(),
  DISCORD_INVITE_URL: z.string().url().optional(),

  // Geração de copy por IA: Gemini (Google), único provedor.
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_CONTENT_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  AI_MAX_GENERATIONS_PER_MINUTE: z.coerce.number().int().min(1).default(5),
  // Texto por IA já gerado para o mesmo usuário, produto e parâmetros é reaproveitado por este tempo (#275).
  AI_CACHE_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  // Cache dos agregados de métricas de clientes do admin (BR-ADM-002); a lista nunca é cacheada.
  ADMIN_METRICS_CACHE_TTL_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
  AI_MAX_TOKENS: z.coerce.number().int().min(1).max(8192).default(512),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(20000),
  AI_COST_CEILING_CENTS: z.coerce.number().int().min(1).optional(),
  // Chat (BR-CHAT-009): só baixam os tetos técnicos de `chat-limits.ts`; sem a env, vale o teto.
  CHAT_MAX_STEPS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(CHAT_MAX_STEPS_CEILING).optional(),
  ),
  CHAT_RUN_TIMEOUT_MS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1000).max(CHAT_RUN_TIMEOUT_MS_CEILING).optional(),
  ),
  CHAT_MAX_HISTORY_MESSAGES: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(CHAT_MAX_HISTORY_MESSAGES).optional(),
  ),
  // Cota técnica por usuário (BR-CHAT-011): só baixa os tetos de `chat-limits.ts`.
  CHAT_USER_MAX_PER_MINUTE: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(CHAT_USER_MAX_PER_MINUTE_CEILING).optional(),
  ),
  CHAT_USER_MAX_PER_DAY: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).max(CHAT_USER_MAX_PER_DAY_CEILING).optional(),
  ),
  // Orçamento global diário do chat em centavos de real (custo estimado somado de todos os usuários). Sem valor, só vale o teto por execução.
  CHAT_GLOBAL_DAILY_COST_CENTS: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(1).optional(),
  ),
  // Liga as rotas /chatbot (BR-CHAT-012). Desligado por padrão: todas respondem 404.
  CHATBOT_ENABLED: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  ),
  // Leitura de página de produto pelo chat (BR-CHAT-012, emenda de BR-MON-006). Desligado por padrão: nenhuma página é lida.
  // Mesmo ligado, só lê para quem aceitou o termo e em host da allowlist do chat (hoje vazia: recusa tudo).
  CHATBOT_PAGE_READ_ENABLED: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  ),
  // Painel de custo de IA do admin (#940): orçamento mensal em R$ e câmbio US$->R$. O câmbio é uma
  // aproximação configurável, não cotação ao vivo: o custo exibido é estimado.
  AI_MONTHLY_BUDGET_BRL: z.coerce.number().positive().default(50),
  AI_USD_BRL_RATE: z.coerce.number().positive().default(5.5),
  // Versão exibida no painel admin de saúde (#940); sem ela, usa a versão do package.json.
  GIT_SHA: z.string().min(1).optional(),

  // Previews de marketplace por usuário por minuto (inclui cache hit); a cota mensal vem do plano. Ver #79/#209.
  MARKETPLACE_PREVIEW_MAX_PER_MINUTE: z.coerce.number().int().min(1).default(10),

  ANALYTICS_LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),

  // Retenção das conversas do chat por lastMessageAt (BR-CHAT-012). 90 é padrão a confirmar pelo dono.
  CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),

  // Dias de antecedencia para avisar que a assinatura vai vencer (job diario de
  // billing-email-scheduler). Inteiro positivo, padrao 3.
  BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS: z.coerce.number().int().positive().default(3),
  // Janela de deduplicacao de cliques por (IP, link): cliques do mesmo IP dentro desse intervalo contam uma vez.
  CLICK_DEDUP_SECONDS: z.coerce.number().int().min(1).default(600),

  // Timeout (ms) para toda chamada fetch de saida do backend (fetchWithTimeout). Entre 1s e 60s.
  HTTP_FETCH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),

  // WhatsApp em grupos por QR Code (Baileys, nao oficial): limites anti-banimento aplicados pelo nosso lado em todo envio.
  // Silencio noturno (horario de Brasilia, inicio inclusivo e fim exclusivo), intervalo minimo entre envios do mesmo
  // canal (+ variacao aleatoria), espera maxima dentro do job antes de adiar e teto por hora por instancia.
  // O teto diario vem do plano (Plan.maxZapiSendsPerDay). Detalhes em docs/ZAPI_WHATSAPP_GRUPOS.md.
  ZAPI_QUIET_START_HOUR: z.coerce.number().int().min(0).max(23).default(22),
  ZAPI_QUIET_END_HOUR: z.coerce.number().int().min(0).max(23).default(7),
  ZAPI_MIN_GAP_SECONDS: z.coerce.number().int().min(30).max(3600).default(90),
  ZAPI_GAP_JITTER_SECONDS: z.coerce.number().int().min(0).max(1800).default(60),
  ZAPI_MAX_WAIT_SECONDS: z.coerce.number().int().min(0).max(120).default(30),
  ZAPI_HOURLY_CAP: z.coerce.number().int().min(1).max(60).default(10),
  // Regra de conteudo (BR-CHAN-018): o mesmo texto nao repete no mesmo grupo na janela, nem vai a mais de N grupos na janela curta.
  ZAPI_DUPLICATE_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  ZAPI_SPREAD_MAX_GROUPS: z.coerce.number().int().min(1).max(20).default(3),
  ZAPI_SPREAD_WINDOW_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),

  // Monitor de ofertas (change add-offer-monitor). O piso do intervalo para destino WhatsApp NAO tem variavel propria:
  // sai da politica de envio (ZAPI_*). Detalhes e o porque de cada numero: docs/MIGRACAO_MONITOR.md.
  MONITOR_MIN_INTERVAL_SECONDS: z.coerce.number().int().min(60).max(86400).default(300),
  MONITOR_QUEUE_MAX: z.coerce.number().int().min(1).max(200).default(20),
  MONITOR_OFFER_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(120),
  MONITOR_DEDUPE_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  MONITOR_BREAKER_THRESHOLD: z.coerce.number().int().min(1).max(20).default(3),
  MONITOR_ABUSE_STRIKES: z.coerce.number().int().min(1).max(100).default(5),
  MONITOR_ABUSE_WINDOW_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
  MONITOR_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(60),
  MONITOR_INGEST_PER_MINUTE: z.coerce.number().int().min(1).max(600).default(30),
  MONITOR_MAX_SOURCE_GROUPS: z.coerce.number().int().min(1).max(20).default(3),
  MONITOR_MAX_SCAN_URLS: z.coerce.number().int().min(1).max(50).default(5),
  MONITOR_OFFER_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  // Scanner de paginas de listagem: nunca baixa pagina de produto de loja (dados vem dos providers oficiais).
  SCAN_MIN_INTERVAL_MINUTES: z.coerce.number().int().min(5).max(1440).default(15),
  SCAN_HOST_MIN_GAP_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
  SCAN_MAX_BYTES: z.coerce.number().int().min(10000).max(10000000).default(2000000),
  SCAN_MAX_LINKS_PER_PAGE: z.coerce.number().int().min(1).max(500).default(50),

  // Composer (#208): janela de dedupe (mesmo produto no mesmo canal) e intervalo minimo entre publicacoes de um canal.
  COMPOSER_DEDUPE_WINDOW_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

  // Upload de imagem do canvas (#866): diretório local (fora de uploads/, que é estático público) e segredo
  // do HMAC das URLs assinadas. Fora de produção sem segredo = aleatório por processo.
  CANVAS_UPLOAD_DIR: z.string().min(1).default('./storage/canvas-uploads'),
  CANVAS_UPLOAD_URL_SECRET: z.preprocess(
    emptyToUndefined,
    z.string().min(32, 'CANVAS_UPLOAD_URL_SECRET deve ter pelo menos 32 caracteres').optional(),
  ),
});

// Segredo do webhook do Telegram: a única defesa da rota pública (sem JWT). Mínimo de 32 caracteres
// (ex.: `openssl rand -hex 32`); em produção com o bot ligado ele é obrigatório. Ver #80.
export const TELEGRAM_WEBHOOK_SECRET_MIN_LENGTH = 32;

const envSchema = envObjectSchema.superRefine((env, ctx) => {
  if (!isLocalEnv(env.NODE_ENV) && !env.LOG_PII_HMAC_KEY) {
    ctx.addIssue({
      code: 'custom',
      path: ['LOG_PII_HMAC_KEY'],
      message: 'obrigatório fora de development/test',
    });
  }
  if (env.NODE_ENV === 'production' && !env.JWT_COOKIE_ENCRYPTION_KEY) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_COOKIE_ENCRYPTION_KEY'],
      message: 'obrigatório em produção',
    });
  }
  if (env.NODE_ENV === 'production' && !env.CREDENTIAL_ENCRYPTION_KEY) {
    ctx.addIssue({
      code: 'custom',
      path: ['CREDENTIAL_ENCRYPTION_KEY'],
      message: 'obrigatório em produção',
    });
  }
  // SMTP configurado em produção sem credenciais ou remetente: o envio falharia só em runtime.
  if (env.NODE_ENV === 'production' && env.SMTP_HOST) {
    for (const key of ['SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM'] as const) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'obrigatório em produção quando SMTP_HOST está definido',
        });
      }
    }
  }
  if (env.NODE_ENV === 'production' && !env.CANVAS_UPLOAD_URL_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['CANVAS_UPLOAD_URL_SECRET'],
      message: 'obrigatório em produção',
    });
  }
  // Producao com Stripe ativa sem segredo de webhook: pagamentos nunca seriam confirmados.
  if (env.STRIPE_SECRET_KEY && !env.STRIPE_WEBHOOK_SECRET && env.NODE_ENV === 'production') {
    ctx.addIssue({
      code: 'custom',
      path: ['STRIPE_WEBHOOK_SECRET'],
      message: 'obrigatorio em producao quando STRIPE_SECRET_KEY esta definido',
    });
  }
  // Chave live fora de producao (dev, staging, CI): uma cobranca real por engano. Recusada no boot.
  if (env.STRIPE_SECRET_KEY?.startsWith('sk_live_') && env.NODE_ENV !== 'production') {
    ctx.addIssue({
      code: 'custom',
      path: ['STRIPE_SECRET_KEY'],
      message: 'chave sk_live_ so e aceita com NODE_ENV=production; use sk_test_',
    });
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
