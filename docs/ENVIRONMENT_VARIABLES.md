# 🔧 Variáveis de Ambiente

Documentação completa de todas as variáveis de ambiente necessárias para o projeto.

## Estrutura

```
SIL/
├── .env                          # Interpolação do docker compose: DB_PASSWORD e REDIS_PASSWORD (obrigatórias; `./scripts/dev.sh env` gera), POSTGRES_HOST_PORT, REDIS_HOST_PORT...
├── .env.example                  # Template geral (commitar)
├── packages/backend/
│   ├── .env                      # Backend NO HOST: 127.0.0.1 + portas publicadas (NÃO commitar)
│   ├── .env.example              # Template do .env do host (commitar)
│   ├── .env.docker               # Backend DENTRO do compose: postgres:5432, redis:6379 (NÃO commitar)
│   └── .env.docker.example       # Template do .env.docker (commitar)
└── packages/frontend/
    ├── .env.local               # Frontend vars locais (NÃO commitar)
    └── .env.example             # Template frontend (commitar)
```

## Backend (NestJS + Prisma)

### Variáveis Obrigatórias

| Variável       | Descrição                    | Exemplo                                             |
| -------------- | ---------------------------- | --------------------------------------------------- |
| `DATABASE_URL` | String de conexão PostgreSQL | `postgresql://admin:<DB_PASSWORD>@127.0.0.1:5433/monorepo_db` |
| `JWT_SECRET`   | Chave secreta for JWT tokens | `seu-secret-de-producao-muito-seguro`               |
| `JWT_COOKIE_ENCRYPTION_KEY` | Chave (32+ caracteres) que cifra o JWT no cookie; obrigatória em produção | `openssl rand -hex 32` |
| `CREDENTIAL_ENCRYPTION_KEY` | Chave (32+ caracteres) que cifra em repouso credenciais de canais, tag de afiliado e segredo TOTP (AES-256-GCM); obrigatória em produção, o boot falha sem ela ou com chave curta | `openssl rand -hex 32` |
| `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` | Opcional (32+ caracteres). A chave antiga durante a rotação: só decifra, nunca cifra. Procedimento em [DEPLOY_AWS.md](DEPLOY_AWS.md) | a chave que estava em `CREDENTIAL_ENCRYPTION_KEY` |
| `LOG_PII_HMAC_KEY` | Chave (32+ bytes) do HMAC-SHA-256 que pseudonimiza e-mail em log e em `jobId` da fila (`hashRecipient`); obrigatória fora de development/test, separada das outras chaves. Trocar a chave muda todos os hashes (só afeta correlação de log e dedupe de jobs em voo) | `openssl rand -hex 32` |
| `NODE_ENV`     | Ambiente de execução (obrigatória: sem ela o boot falha) | `development`, `production`, `test` |

### Pool de conexões do banco

Por instância do backend. Total de conexões no Postgres = instâncias x `DATABASE_POOL_MAX`; mantenha abaixo do
`max_connections` do banco (com margem para migrations e ferramentas).

| Variável                              | Padrão  | Descrição                                                 |
| ------------------------------------- | ------- | --------------------------------------------------------- |
| `DATABASE_POOL_MAX`                   | `10`    | Máximo de conexões abertas (1–100)                        |
| `DATABASE_POOL_MIN`                   | `2`     | Conexões mantidas abertas (nunca acima do máximo)         |
| `DATABASE_POOL_IDLE_TIMEOUT_MS`       | `30000` | Fecha conexão ociosa após este tempo                      |
| `DATABASE_POOL_CONNECTION_TIMEOUT_MS` | `5000`  | Falha a requisição se o pool não entregar conexão a tempo |

### Variáveis Opcionais

| Variável         | Descrição                         | Valor Padrão            |
| ---------------- | --------------------------------- | ----------------------- |
| `JWT_EXPIRATION` | Duração do JWT, da sessão e do cookie `access_token`: inteiro + unidade `s`, `m`, `h`, `d` ou `w` (sem unidade é rejeitado na validação) | `7d` |
| `PORT`           | Porta HTTP em que a API escuta (1 a 65535). `APP_PORT` do compose é só o mapeamento da porta do host; o backend não a lê | `3001` |
| `LOG_LEVEL`      | Nível mínimo do logger do Nest: `error`, `warn`, `info`, `debug` ou `verbose` | `info` |
| `CORS_ORIGIN`    | URL permitida para CORS           | `http://localhost:3000` |
| `API_VERSION`    | Prefixo de versão da API          | `v1`                    |
| `UPLOAD_DIR`     | Diretório para uploads            | `./uploads`             |
| `CANVAS_UPLOAD_DIR` | Pasta privada das artes do canvas (fora de `uploads/`, que é pública). Em produção é um volume (`canvas_storage`); no Fargate precisa de EFS (uid 1000) ou da troca para S3 | `./storage/canvas-uploads` |
| `CANVAS_UPLOAD_URL_SECRET` | Segredo das URLs assinadas das artes do canvas: mínimo 32 caracteres, obrigatório em produção. Gere com `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Trocá-lo invalida as URLs já emitidas. Defina também `API_BASE_URL` em produção: sem ela a URL assinada sai relativa e o `<img>` do front em outra origem não carrega | vazio (dev) |
| `MAX_FILE_SIZE`  | Tamanho máximo de arquivo (bytes) | `5242880` (5MB)         |
| `AI_MAX_GENERATIONS_PER_MINUTE` | Gerações de IA por usuário por minuto (inteiro >= 1) | `5` |
| `MARKETPLACE_PREVIEW_MAX_PER_MINUTE` | Previews de marketplace (`POST /marketplace/preview`) por usuário por minuto, inclusive cache hit (inteiro >= 1). Acima disso: `429`. A cota mensal vem do plano (`Plan.maxMarketplacePreviewsPerMonth`; 0 = sem direito, `403`) | `10` |
| `GEMINI_API_KEY` | Chave do Gemini (Google), só no servidor. Sem ela a geração de copy por IA responde "indisponível" | vazio |
| `GEMINI_CONTENT_MODEL` | Modelo do Gemini usado na geração de copy por IA. Confira o id vigente no console do Google | `gemini-3.5-flash-lite` |
| `AI_CACHE_TTL_SECONDS` | Tempo em segundos que o texto de IA gerado fica em cache por usuário, produto e parâmetros (60 a 86400) | `3600` |
| `AI_MAX_TOKENS` | Teto de tokens de saída por geração (inteiro 1-8192) | `512` |
| `AI_TIMEOUT_MS` | Timeout da chamada ao provedor em ms (inteiro 1000-120000) | `20000` |
| `AI_COST_CEILING_CENTS` | Teto de custo estimado em centavos de real **por execução do agente do chat** (opcional; **sem valor = não há teto de custo, só o teto de tokens**; decisão do dono: não é obrigatória). **Lida uma vez no boot** por `chatbot/agent/chat-run-limits.ts` (alterar exige reiniciar o backend), mas o valor é comparado a cada execução, com o custo estimado só daquela execução; acima dele a execução falha fechada com `error` e `end`. Estimativa pela tabela de preço Standard do `gemini-3.5-flash-lite` (fixa no código) com câmbio pessimista fixo: **se `GEMINI_CONTENT_MODEL` apontar para outro modelo, a estimativa pode estar errada** (o teto de tokens vale de qualquer forma). Vale antes de cada chamada (entrada estimada mais saída máxima do passo, cerca de 2 centavos no pior passo): abaixo disso nenhuma execução roda. **A geração de copy não lê esta variável.** Orçamento combinado em 2026-12-11: R$ 50/mês no Gemini, aplicado à mão no Google Cloud (orçamento com alerta) | — (opcional) |
| `CHAT_MAX_STEPS` | Passos (chamadas HTTP ao modelo, incluindo a retentativa) por execução do chat. Só **baixa** o teto técnico de `contract/chat-limits.ts` (inteiro de 1 até o teto; acima dele a validação recusa). Vazio = o teto (BR-CHAT-009) | teto (6) |
| `CHAT_RUN_TIMEOUT_MS` | Tempo total de uma execução do chat em ms. Só **baixa** o teto técnico (inteiro de 1000 até o teto; acima dele a validação recusa). Vazio = o teto (BR-CHAT-009) | teto (60000) |
| `CHAT_MAX_HISTORY_MESSAGES` | Mensagens anteriores enviadas ao modelo (as mais recentes). Só **baixa** o teto técnico (inteiro 1 a 20). Vazio = o teto (BR-CHAT-001) | teto (20) |
| `CHAT_USER_MAX_PER_MINUTE` | Mensagens do chat por usuário por minuto. Só **baixa** o teto técnico, "técnico, não comercial" (inteiro 1 a 6). Contador Redis que falha fechado (BR-CHAT-011) | teto (6) |
| `CHAT_USER_MAX_PER_DAY` | Mensagens do chat por usuário por dia (UTC). Só **baixa** o teto técnico (inteiro 1 a 100) (BR-CHAT-011) | teto (100) |
| `CHAT_GLOBAL_DAILY_COST_CENTS` | Orçamento global diário do chat em centavos de real: custo **estimado** somado de todos os usuários no dia (UTC); ao atingi-lo, HTTP 429 `CHAT_BUDGET_EXHAUSTED`. Opcional; sem valor só vale `AI_COST_CEILING_CENTS` por execução | vazio |
| `CHATBOT_ENABLED` | `true` liga as rotas `/chatbot/*`; qualquer outro valor (padrão) as faz responder 404 (BR-CHAT-012) | `false` |
| `CHATBOT_PAGE_READ_ENABLED` | `true` permite ao chat ler a página de produto (BR-CHAT-012). Só vale para quem aceitou o termo de risco e em host da allowlist do chat (`chatbot/page-read/page-read-hosts.ts`, vazia: sem a decisão do dono nada é lido). Qualquer outro valor (padrão): nenhuma página é lida | `false` |
| `AI_MONTHLY_BUDGET_BRL` | Orçamento mensal de IA em R$ (número > 0). Base do alerta do painel admin `GET /admin/monitoring/ai` (aviso a partir de 80%, estourado a partir de 100%) | `50` |
| `AI_USD_BRL_RATE` | Câmbio US$ -> R$ usado para estimar o custo de IA (número > 0). É uma aproximação configurável, não cotação ao vivo: o custo exibido é estimado | `5.5` |
| `GIT_SHA` | Versão exibida em `GET /admin/monitoring/health` (opcional; sem valor usa a versão do `package.json`) | — (opcional) |
| `CHATBOT_PAGE_READ_ENABLED` | `true` permite ao chat ler a página de produto (BR-CHAT-012). Só vale para quem aceitou o termo de risco e em host da allowlist do chat (`chatbot/page-read/page-read-hosts.ts`, vazia: sem a decisão do dono nada é lido). Qualquer outro valor (padrão): nenhuma página é lida | `false` |
| `ANALYTICS_LOG_RETENTION_DAYS` | Dias até anular `ip`/`userAgent` de views e cliques (inteiro 1 a 3650; job diário, as linhas ficam) | `90` |
| `CHAT_RETENTION_DAYS` | Dias até apagar conversas do chat (e as mensagens, em cascata) contado por `lastMessageAt` (inteiro 1 a 3650; job diário de retenção). Padrão a confirmar pelo dono (BR-CHAT-012) | `90` |
| `CLICK_DEDUP_SECONDS` | Janela de deduplicação de cliques de afiliado por (IP, link): cliques do mesmo IP dentro desse intervalo contam uma vez (inteiro >= 1, segundos) | `600` |
| `SALES_POST_SWEEP_AFTER_MINUTES` | Idade mínima (minutos) de um post `SCHEDULED` vencido (sem `scheduledAt`, ou com `scheduledAt` já passado) para o sweeper reenfileirá-lo quando o job se perdeu (inteiro 1 a 1440) | `15` |
| `HTTP_FETCH_TIMEOUT_MS` | Timeout aplicado por `fetchWithTimeout` a toda chamada `fetch` de saída do backend (inteiro 1000 a 60000, ms) | `15000` |
| `ZAPI_QUIET_START_HOUR` / `ZAPI_QUIET_END_HOUR` | Silêncio noturno do WhatsApp em grupos (Baileys, QR Code) em horário de Brasília (0 a 23; início inclusive, fim exclusive; 22 e 7 atravessam a meia-noite). `0` e `0` desligam o silêncio, **só para teste local**; nunca em produção (proteção contra banimento do número) | `22` / `7` |
| `ZAPI_MIN_GAP_SECONDS` | Intervalo mínimo entre dois envios da mesma conexão de WhatsApp em grupos (30 a 3600 s) | `90` |
| `ZAPI_GAP_JITTER_SECONDS` | Variação aleatória somada ao intervalo (0 a 1800 s) | `60` |
| `ZAPI_MAX_WAIT_SECONDS` | Espera máxima dentro do job pelo intervalo; acima disso o envio é adiado com retry (0 a 120 s) | `30` |
| `ZAPI_HOURLY_CAP` | Teto de envios por hora por conexão de WhatsApp em grupos (1 a 60). O teto diário vem do plano (`Plan.maxZapiSendsPerDay`). Ver `docs/ZAPI_WHATSAPP_GRUPOS.md` | `10` |
| `ZAPI_DUPLICATE_WINDOW_HOURS` | Janela em que o mesmo texto não vai duas vezes ao mesmo grupo (1 a 168 h). Ver `docs/ZAPI_WHATSAPP_GRUPOS.md` | `24` |
| `ZAPI_SPREAD_MAX_GROUPS` | Quantos grupos diferentes do mesmo número podem receber o mesmo texto na janela abaixo (1 a 20) | `3` |
| `ZAPI_SPREAD_WINDOW_MINUTES` | Janela do limite acima (5 a 1440 min) | `60` |
| `MONITOR_MIN_INTERVAL_SECONDS` | Piso do intervalo do monitor quando o destino NÃO é WhatsApp (60 a 86400 s). Para WhatsApp o piso sai das variáveis `ZAPI_*`: `max(MIN_GAP + JITTER, ceil(3600 / HOURLY_CAP))`. Ver `docs/MIGRACAO_MONITOR.md` | `300` |
| `MONITOR_QUEUE_MAX` | Ofertas esperando vez por monitor (1 a 200); ao encher, a mais antiga é descartada. Ver `docs/MIGRACAO_MONITOR.md` | `20` |
| `MONITOR_OFFER_TTL_MINUTES` | Validade de uma oferta na fila (5 a 1440 min); vencida não é publicada. Ver `docs/MIGRACAO_MONITOR.md` | `120` |
| `MONITOR_DEDUPE_HOURS` | A mesma oferta não sai de novo no mesmo destino dentro desta janela (1 a 720 h). Ver `docs/MIGRACAO_MONITOR.md` | `24` |
| `MONITOR_BREAKER_THRESHOLD` | Falhas de envio seguidas que pausam o monitor (1 a 20). Ver `docs/MIGRACAO_MONITOR.md` | `3` |
| `MONITOR_ABUSE_STRIKES` | Violações de limite do usuário na janela que disparam o bloqueio temporário (1 a 100). Ver `docs/MIGRACAO_MONITOR.md` | `5` |
| `MONITOR_ABUSE_WINDOW_MINUTES` | Janela de contagem das violações (1 a 1440 min). Ver `docs/MIGRACAO_MONITOR.md` | `60` |
| `MONITOR_LOCKOUT_MINUTES` | Duração do bloqueio temporário do usuário (1 a 1440 min). Ver `docs/MIGRACAO_MONITOR.md` | `60` |
| `MONITOR_INGEST_PER_MINUTE` | Mensagens de grupo processadas por minuto e por grupo; o excesso é ignorado (1 a 600). Ver `docs/MIGRACAO_MONITOR.md` | `30` |
| `MONITOR_MAX_SOURCE_GROUPS` | Grupos de origem por monitor (1 a 20). Ver `docs/MIGRACAO_MONITOR.md` | `3` |
| `MONITOR_MAX_SCAN_URLS` | Páginas de listagem por monitor (1 a 50). Ver `docs/MIGRACAO_MONITOR.md` | `5` |
| `MONITOR_OFFER_RETENTION_DAYS` | Retenção das ofertas do monitor (1 a 365 dias); só URL e hash, nunca texto de terceiros. Ver `docs/MIGRACAO_MONITOR.md` | `30` |
| `PRICE_HISTORY_WINDOW_DAYS` | Janela da mediana do desconto verificado (7 a 365 dias) | `30` |
| `PRICE_HISTORY_MIN_DAYS` | Tempo mínimo de preço observado para haver desconto (1 a 90 dias) | `7` |
| `PRICE_DISCOUNT_MIN_MARGIN_PERCENT` | Queda mínima abaixo da mediana (1 a 50%) | `5` |
| `PRICE_HISTORY_RETENTION_DAYS` | Retenção do histórico de preço (30 a 1095 dias) | `365` |
| `SCAN_MIN_INTERVAL_MINUTES` | Intervalo mínimo entre duas leituras da mesma página de listagem (5 a 1440 min). Ver `docs/MIGRACAO_MONITOR.md` | `15` |
| `SCAN_HOST_MIN_GAP_SECONDS` | Intervalo mínimo entre duas leituras do mesmo site, de qualquer usuário (10 a 3600 s). Ver `docs/MIGRACAO_MONITOR.md` | `60` |
| `SCAN_MAX_BYTES` | Tamanho máximo da resposta do scanner (10000 a 10000000 bytes). Ver `docs/MIGRACAO_MONITOR.md` | `2000000` |
| `SCAN_MAX_LINKS_PER_PAGE` | Links aproveitados por leitura de página (1 a 500). Ver `docs/MIGRACAO_MONITOR.md` | `50` |
| `COMPOSER_DEDUPE_WINDOW_HOURS` | Janela (horas) em que o mesmo produto no mesmo canal pede `confirmDuplicate` no compose (inteiro 1 a 720) | `24` |
| `COMPOSER_MIN_CHANNEL_INTERVAL_MINUTES` | Intervalo mínimo (minutos) entre publicações do mesmo canal no compose; conflito responde 429 com `nextAvailableAt` (inteiro 1 a 1440) | `15` |
| `PRODUCT_CHECK_ENABLED` | Liga a conferência de preço e estoque antes de publicar (#555); `false` desliga | `true` |
| `PRODUCT_PRICE_TOLERANCE_PERCENT` | Alta de preço (%) acima do preço de referência do produto que impede o envio (0 a 100) | `5` |
| `PRODUCT_CHECK_TIMEOUT_MS` | Tempo máximo (ms) da consulta ao marketplace; estourou, publica como sempre (500 a 15000) | `4000` |
| `TELEGRAM_BOT_TOKEN` | Token do bot oficial do Telegram; sem ele o bot não responde | — (opcional) |
| `TELEGRAM_WEBHOOK_SECRET` | Segredo do webhook `POST /telegram-bot/webhook` (cabeçalho `x-telegram-bot-api-secret-token`, mesmo valor do `secret_token` do `setWebhook`). Com `TELEGRAM_BOT_TOKEN` definido exige **32+ caracteres** (`openssl rand -hex 32`) e é obrigatório em produção: o boot falha se faltar ou for curto. IP com 10 ou mais segredos inválidos em 15 min recebe `429` (contador no Redis) | — (opcional sem o bot) |
| `MERCADOPAGO_ACCESS_TOKEN` | Access Token do Mercado Pago (Checkout Pro, BRL); sem ele o checkout responde `503`. Em produção, token `TEST-` é recusado no boot | — (opcional) |
| `MERCADOPAGO_WEBHOOK_SECRET` | Assinatura secreta do webhook (painel do Mercado Pago), usada para conferir `x-signature`; sem ela o webhook responde `503`. **Obrigatória em produção** quando o token está definido, junto de `PAYMENT_ALERT_EMAIL`, `API_BASE_URL` e `FRONTEND_URL` | — (opcional sem Mercado Pago) |
| `PAYMENT_ALERT_EMAIL` | E-mail que recebe os alertas de pagamento (ver `docs/PAYMENTS.md`). **Obrigatória em produção** quando o token está definido; fora dela, vazio = só log | — (opcional fora de produção) |
| `SIGNUP_TRIAL_DAYS` | Dias de teste grátis do Profissional mensal para toda conta nova (BR-PAY-022); no vencimento a conta volta ao Grátis. `0` desliga (conta nova entra direto no Grátis). Inteiro de 0 a 90 | `7` || `FRONTEND_URL`   | Base dos links de confirmação e cancelamento da inscrição de status (e do CORS); sem ela os e-mails apontam para `localhost`, configure em produção | `http://localhost:3000` |
| `TZ`             | Fuso do processo; os containers do backend fixam `UTC` (compose e Dockerfile) | `UTC` |
| `TRUST_PROXY_HOPS` | Quantos proxies confiáveis há na frente do backend (inteiro 0 a 10). `0` = nenhum (dev); `1` = atrás do nginx; `2` = CDN + nginx. Só use > 0 com a porta 3001 fechada ao público (ver `docs/DEPLOY.md`). No `docker-compose.prod.yml` o padrão é `1`; no staging continua `0` (porta publicada em todas as interfaces) | `0` |
| `FRONTEND_PROXY_SECRET` | Opcional (32+ caracteres). Segredo que o Worker do front manda em `x-sil-proxy-secret`; com ele, `x-sil-client-ip` vira o `req.ip`. Vazio = desligado. Segredo: nunca no git (ver `docs/DEPLOY_CLOUDFLARE.md`) | vazio |
| `EMAIL_PROVIDER` | Nome do `EmailProvider` resolvido pelo `EmailProviderRegistry` para a fila `email-outbound`; único valor aceito hoje é `smtp` (ponto de extensão para o provedor com API oficial da issue #161, ainda não decidido) | `smtp` |

> `TZ=UTC`: a cota mensal de IA começa no mês corrente. O código usa UTC; o `TZ` fixo é uma camada extra para que
> o virada de mês não dependa do fuso do host/container.
| `REFERRAL_DISCOUNT_PERCENT` | Desconto (%) na primeira compra de quem se cadastrou com código de indicação; inteiro de 1 a 50, calculado só no servidor | `10` |
| `BILLING_SUBSCRIPTION_EXPIRY_WARNING_DAYS` | Dias de antecedência do aviso de assinatura prestes a vencer (job diário `billing-email-scheduler`); inteiro positivo | `3` |

### Exemplo `.env` Backend

```bash
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/feedback_db"

# JWT
JWT_SECRET="sua_chave_secreta_super_segura_aqui"
JWT_EXPIRATION="7d"

# Environment
NODE_ENV="development"
PORT=3001
LOG_LEVEL="info"

# CORS
CORS_ORIGIN="http://localhost:3000"

# API
API_VERSION="v1"
API_PREFIX="/api"
```

### Senhas do Compose (Postgres e Redis)

São variáveis do **Compose** (interpoladas no `docker-compose*.yml`), não do backend: o backend recebe `DATABASE_URL` e
`REDIS_URL` já montadas. São **obrigatórias e sem valor padrão**: sem elas `docker compose ... config|up` falha com
`defina <VARIÁVEL>`. Gere cada uma com `openssl rand -hex 24` (hex, porque a senha entra em URLs e `@`, `:` e `/` as
quebrariam). Nunca commite valores reais.

| Variável            | Ambiente                             | Descrição                                                                                                  |
| ------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `DB_PASSWORD`       | dev (`docker-compose.yml`)           | Senha do Postgres de dev (`POSTGRES_PASSWORD` do container e `DATABASE_URL` do backend). `./scripts/dev.sh env` gera |
| `POSTGRES_PASSWORD` | produção (`docker-compose.prod.yml`) | Senha do Postgres (`postgres`, `migrate` e `DATABASE_URL` do backend). Só vale na criação do volume (ver abaixo) |
| `REDIS_PASSWORD`    | dev e produção                       | Senha do Redis (`--requirepass`) e da `REDIS_URL` do backend (`redis://:<senha>@redis:6379`)                |

- No dev as senhas ficam no `.env` da raiz (ignorado pelo Git), gerado por `./scripts/dev.sh env`, que cria também
  `packages/backend/.env` e `.env.docker` com as mesmas senhas. Todas as portas do compose de dev são só em `127.0.0.1`.
- Volume existente: o Postgres só aplica a senha ao inicializar um volume vazio. Dev: ver "Volume do Postgres que já
  existe" em [DEVELOPMENT.md](DEVELOPMENT.md). Produção: trocar a variável num banco já em uso exige `ALTER USER` antes de
  reiniciar (ação HUMANA; procedimento em [DEPLOY.md](DEPLOY.md)).
- `DB_PORT` foi removida: o Postgres de produção não publica porta no host (acesso por `exec postgres`).
- O Compose lê sozinho apenas o `.env` da raiz. Com o arquivo de produção em `.env.production`, use
  `--env-file .env.production` ou `export COMPOSE_ENV_FILES=.env.production` (ver [DEPLOY.md](DEPLOY.md)).

## Frontend (Next.js)

### Variáveis Obrigatórias

| Variável              | Descrição          | Exemplo                     |
| --------------------- | ------------------ | --------------------------- |
| `NEXT_PUBLIC_API_URL` | URL da API backend | `http://localhost:3001/api` |
| `NEXT_PUBLIC_ENV`     | Ambiente           | `development`, `production` |

> ⚠️ Todas as variáveis prefixadas com `NEXT_PUBLIC_` são **expostas no cliente**. Não coloque secrets aqui!

### Variáveis Opcionais

| Variável                    | Descrição                         | Valor Padrão |
| --------------------------- | --------------------------------- | ------------ |
| `NEXT_PUBLIC_API_TIMEOUT`   | Timeout em ms para requisições    | `30000`      |
| `NEXT_PUBLIC_MAX_FILE_SIZE` | Tamanho máximo de arquivo         | `5242880`    |
| `NEXT_PUBLIC_ANALYTICS_ID`  | ID do Google Analytics            | ``           |
| `NEXT_PUBLIC_SENTRY_DSN`    | DSN do Sentry para error tracking | ``           |
| `NEXT_PUBLIC_META_PIXEL_ID` | Meta Pixel; só com consentimento de publicidade (BR-SEC-018) | `` |
| `NEXT_PUBLIC_GOOGLE_ADS_ID` | ID do Google Ads (`AW-...`), mesmo consentimento | `` |
| `NEXT_PUBLIC_GOOGLE_ADS_CONVERSION_LABEL` | Rótulo da conversão de compra do Google Ads | `` |

### Exemplo `.env.local` Frontend

```bash
# API
NEXT_PUBLIC_API_URL="http://localhost:3001/api"
NEXT_PUBLIC_API_TIMEOUT=30000

# Environment
NEXT_PUBLIC_ENV="development"
NEXT_PUBLIC_APP_DOMAIN="localhost"

# Feature Flags
NEXT_PUBLIC_ENABLE_FEEDBACK_EXPORT=true
NEXT_PUBLIC_ENABLE_ANALYTICS=true
```

## Setup Local

### 1. Backend

```bash
cd packages/backend

# Gerar o .env do backend no host (e o .env.docker do compose) a partir dos exemplos, com as senhas do compose
# (DB_PASSWORD e REDIS_PASSWORD, no .env da raiz). Só cria o que falta; roda de qualquer pasta.
../../scripts/dev.sh env

# Editar variáveis (segredos); banco e Redis já apontam para 127.0.0.1
nano .env  # ou seu editor preferido

# Aplicar as migrations existentes (sem reset)
npx prisma migrate deploy

# Iniciar desenvolvimento
yarn dev
```

### 2. Frontend

```bash
cd packages/frontend

# Copiar template
cp .env.example .env.local

# Editar variáveis
nano .env.local

# Iniciar desenvolvimento
yarn dev
```

## Boas Práticas de Segurança

### ✅ Faça

- Sempre use valores seguros em produção
- Diferencie secrets de desenvolvimento e produção
- Revise `.gitignore` para garantir que `.env` não seja commitado
- Use variáveis de ambiente para todas as configurações sensíveis
- Documente todas as variáveis necessárias

### ❌ Não Faça

- Não commite arquivos `.env` (use `.env.example`)
- Não coloque secrets em código-fonte
- Não use `NEXT_PUBLIC_` para informações sensíveis
- Não exporte credentials em logs
- Não reutilize secrets em múltiplos ambientes

## Variáveis por Ambiente

### Desenvolvimento Local

```bash
NODE_ENV=development
NEXT_PUBLIC_ENV=development
JWT_SECRET=dev-secret-123
DATABASE_URL=postgresql://user:pass@localhost:5432/feedback_dev
```

### Staging

```bash
NODE_ENV=staging
NEXT_PUBLIC_ENV=staging
JWT_SECRET=$(openssl rand -base64 32)
DATABASE_URL=postgresql://...staging...
```

### Produção

```bash
NODE_ENV=production
NEXT_PUBLIC_ENV=production
JWT_SECRET=$(openssl rand -base64 32)  # Gerar novo secret seguro
DATABASE_URL=postgresql://...production...
```

## Gerando Secrets Seguros

```bash
# JWT Secret
openssl rand -base64 32

# Session Secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Ou use um gerador online confiável
```

## Validação de Variáveis

O projeto valida automaticamente variáveis de ambiente no startup:

```bash
# Backend
yarn start  # Valida DATABASE_URL, JWT_SECRET, etc.

# Frontend
yarn dev    # Valida NEXT_PUBLIC_API_URL, etc.
```

Se alguma variável obrigatória estiver faltando, o servidor não iniciará e mostrará um erro claro.

## Troubleshooting

### Problema: "DATABASE_URL is required"

**Solução**: Certifique-se de que o arquivo do papel certo contém a variável: `packages/backend/.env` (backend no host)
ou `packages/backend/.env.docker` (backend no compose):

```bash
# packages/backend/.env (host): a senha é a DB_PASSWORD do .env da raiz (`./scripts/dev.sh env` preenche)
DATABASE_URL="postgresql://admin:<DB_PASSWORD>@127.0.0.1:5433/monorepo_db"
# packages/backend/.env.docker (compose)
DATABASE_URL=postgresql://admin:<DB_PASSWORD>@postgres:5432/monorepo_db
```

### Problema: "API endpoint error" no frontend

**Solução**: Verificar se `NEXT_PUBLIC_API_URL` está correto:

```bash
# .env.local do frontend: só a base; o cliente acrescenta /api/v1
NEXT_PUBLIC_API_URL="http://localhost:3001"
```

### Problema: "CORS error"

**Solução**: O backend libera CORS para `FRONTEND_URL` (padrão `http://localhost:3000`). Ela precisa
corresponder à URL do frontend:

```bash
# packages/backend/.env (ou .env.docker)
FRONTEND_URL="http://localhost:3000"

# Frontend acessando a API (só a base)
NEXT_PUBLIC_API_URL="http://localhost:3001"
```

## Referências

- [NestJS Configuration](https://docs.nestjs.com/techniques/configuration)
- [Next.js Environment Variables](https://nextjs.org/docs/basic-features/environment-variables)
- [Prisma Environment Variables](https://www.prisma.io/docs/reference/database-reference/connection-urls)
- [OWASP Environment Variable Security](https://owasp.org/www-community/configuration/Environment_variable)
