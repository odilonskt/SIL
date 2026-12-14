# Prompt — Observabilidade (ID/Request/IP) + Docker + Nginx + Nx do SIL

> Prompt para agente (Claude Code), calibrado para o estado do repositório em 2026-11-06 e alinhado ao
> fluxo **Space Drive + SDD + DDD + BDD**. Cobre monitoramento de ID (correlation/request/trace ID, IP
> tracking), Docker (dev e prod), Nginx (reverse proxy, `TRUST_PROXY_HOPS`, headers, rate limit, SSL) e
> Nx (pipeline, cache, affected, CI). Complementa [BACKEND_SECURITY_PROMPT.md](BACKEND_SECURITY_PROMPT.md).

---

## 1. Contexto

Projeto **SIL** (SaaS de automação de marketing de afiliados). Monorepo **Yarn 1 workspaces + Nx** (sem Turborepo — `docs/README.md` confirma; `NX_GUIDE.md` e `TURBOREPO_DIAGRAM.md` estão em `archive/` e descrevem o modelo antigo, incorretamente). Backend **NestJS + Prisma + PostgreSQL + Redis/BullMQ**. Frontend **Next.js App Router**. Infra: `docker-compose.yml` (dev), `docker-compose.prod.yml`, `docker-compose.staging.yml` (se existir), `nginx.conf`, `nginx.staging.conf`, `Makefile`, `scripts/`, `.github/workflows/`.

**Observabilidade já existe parcialmente:**
- `AuditLog`, `LoginAttempt`, `UserIpSession`, `RequestLog` no `schema.prisma` (últimos três com uso parcial).
- Redis keys documentadas em `docs/REDIS_MODELING.md`: `audit:request-log:{userId}:{timestamp}`, `security:ip:{ipAddress}:first-seen`, `security:ip:{ipAddress}:requests`, `security:anomaly:{userId}:{ipAddress}`.
- `docs/IP_SECURITY_IMPLEMENTATION.md` é roadmap: schema pronto, serviços (`IpSecurityService`, `IpValidationGuard`) ausentes.
- Health check em `/api/v1/status` (`HealthModule`).
- BullMQ com `stalledInterval`, `maxStalledCount`, retry exponencial.

**Lacunas conhecidas (ver `BUSINESS_RULES_CATALOG.md`):**
- `BR-AUTH-016` — `TRUST_PROXY_HOPS` (0–10) não configurado em produção; porta 3001 publicada expõe `X-Forwarded-For` forjável.
- `BR-SEC-006` — `AuditLog` e `ApiKeyRequestLog` guardam IP e UA crus, retidos **para sempre** (sem prazo).
- `BR-SEC-015` — erros Prisma viram 500; sem filtro global.
- `BR-SEC-016` — chamadas externas sem timeout.
- `harden-compose-network-exposure` e `harden-containers-and-nginx` são changes de infra citadas mas parciais.
- Logs sem `correlation_id` propagado entre request → fila → worker.
- Dockerfiles e compose sem non-root, sem health check consistente, sem resource limits.

**Objetivo:** auditar, especificar e implementar **quatro frentes**, cada uma com spec OpenSpec + cenários Gherkin executáveis:

1. **Monitoramento de ID** — correlation ID (`X-Request-ID`), request ID, trace ID, propagação até BullMQ, structured logging, audit log correlacionável, IP tracking com hash e retenção.
2. **Docker** — Dockerfiles multi-stage seguros, compose dev e prod com health check, network isolation, resource limits, non-root, secrets fora da imagem.
3. **Nginx** — reverse proxy, security headers, rate limit por IP, SSL/TLS, real IP (`TRUST_PROXY_HOPS`), WebSocket, cache estático, gzip, health check dedicado.
4. **Nx** — `nx.json` com pipeline de tarefas, cache, `affected` em CI, project graph, `nx reset` documentado, sem regressão do tempo de build.

**Orquestração:** use o **Space Drive** para o ciclo `Descoberta → Spec (OpenSpec + Gherkin) → Implementação → Validação → Merge`. Delegue ao subagente `devops` para infra e ao `verifier` para rodar as checagens.

**Escopo:** `packages/backend`, `packages/frontend`, `docker-compose*.yml`, `Dockerfile*`, `nginx*.conf`, `nx.json`, `Makefile`, `scripts/`, `.github/workflows/`. Contratos com o front-end (ex.: propagação de header) devem ser documentados, não simulados.

---

## 2. Pré-requisitos e leitura obrigatória

1. Ler: `CLAUDE.md`, `AGENTS.md`, `packages/backend/CLAUDE.md`, `packages/frontend/CLAUDE.md`, `docs/README.md`, `docs/WORKFLOW.md`, `docs/DEPLOY.md`, `docs/DOCKER.md`, `docs/DEVELOPMENT.md`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/REDIS_MODELING.md`, `docs/PERFORMANCE.md`, `docs/IP_SECURITY_IMPLEMENTATION.md`, `docs/business-rules/BUSINESS_RULES_CATALOG.md`, `docs/business-rules/SECURITY_AND_COMPLIANCE.md`.
2. Ler os arquivos de infraestrutura atuais: `docker-compose.yml`, `docker-compose.prod.yml`, `docker-compose.staging.yml` (se existir), `nginx.conf`, `nginx.staging.conf` (se existir), `packages/*/Dockerfile`, `nx.json`, `package.json` (raiz e packages), `Makefile`, `scripts/prod.sh`, `scripts/dev.sh`, `.github/workflows/pr-validation.yml`, `.github/workflows/staging.yml`, `.github/workflows/backend-deploy.yml`.
3. Ler as changes OpenSpec existentes: `harden-compose-network-exposure`, `harden-containers-and-nginx`, `harden-api-keys-and-pii-retention` — **atualizar**, não recriar.
4. Respeitar guardrails do `.claude/hooks/guard.js`: bloqueio de `.env*` reais, `yarn.lock`, migrations existentes, force push, commit em `main`/`develop`, resets Prisma/Docker.
5. Usar **Graphify** para localizar middlewares, interceptors, guards, publishers BullMQ, `HealthController`, `AuditLog` service, `RequestLog`, `LoginAttempt`, `UserIpSession`. Não abrir dezenas de arquivos.
6. **Modo de tokens: `profundo`** — toca produção, segredos, logs e PII.
7. **Não alterar arquivos na Fase 1.** Primeiro auditar.

---

## 3. Fase 1 — Descoberta e auditoria (produzir relatórios)

Produzir quatro relatórios em `openspec/changes/infra-observability-hardening/audit/`:

### 3.1. Observabilidade (`audit/observability.md`)
- Middlewares/interceptors atuais (search por `MiddlewareConsumer`, `APP_INTERCEPTOR`, `NestMiddleware`).
- Onde `correlation_id` ou `X-Request-ID` já aparecem (grep `correlation`, `requestId`, `x-request-id`).
- Como `AuditLog` é gravado hoje: campos, se leva `correlation_id`, IP, UA.
- Como `RequestLog` e `ApiKeyRequestLog` são usados (ou não).
- Como o job BullMQ carrega contexto: `job.data` tem `userId`? `correlation_id`? `session_id`?
- Logs estruturados: `Logger` do Nest ou `console.log`? JSON ou texto? Nível configurável?
- Stack de métricas: Prometheus? `/metrics`? Sentry/OTel?

### 3.2. Docker (`audit/docker.md`)
- Dockerfiles: stage, `USER`, health check, `.dockerignore`, cache de camadas, `COPY` desnecessário.
- `docker-compose.yml` (dev): portas publicadas, health check, `env_file`, volumes, bind mounts, `depends_on` com `condition`.
- `docker-compose.prod.yml`: **porta 3001 publicada** (sabotagem de `TRUST_PROXY_HOPS`), secrets em env, `restart`, resource limits, `read_only`, `cap_drop`.
- `.env*.example`: variáveis obrigatórias em prod vs dev.
- Tamanho das imagens, tempo de build, cache hit.

### 3.3. Nginx (`audit/nginx.md`)
- `nginx.conf` (dev) e `nginx.staging.conf` / `nginx.prod.conf` (se existirem).
- Headers de segurança (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP).
- `real_ip` configurado? `X-Forwarded-For` repassado como? `X-Request-ID` propagado?
- Rate limit no nginx (`limit_req_zone`, `limit_req`) — hoje está só no Throttler do Nest.
- SSL: certbot, renovação, HSTS.
- WebSocket (`/ws`).
- Compressão, cache de estáticos, `client_max_body_size` (avatar 5 MB → `MAX_FILE_SIZE`).
- Health check do próprio nginx.

### 3.4. Nx (`audit/nx.md`)
- `nx.json` atual: `tasksRunnerOptions`, `targetDefaults`, `namedInputs`, `cacheableOperations`, `defaultBase`.
- Tempo de `yarn build`, `yarn test`, `yarn type-check` com e sem cache.
- Uso de `nx affected` em CI (`pr-validation.yml` usa `nx run-many`).
- Project graph: `npx nx graph --file=graph.html` — deps cruzadas.
- `nx reset` documentado em `docs/DEVELOPMENT.md`; `.nx/` no `.gitignore`.
- `packages/mcp` está no workspace? Confirmar.

Saídas: os quatro `audit/*.md` + **plano de remediação** (`openspec/changes/infra-observability-hardening/remediation.md`) ordenado por risco, citando `BR-XXX`.

---

## 4. Fase 2 — Monitoramento de ID

Spec em `openspec/changes/infra-observability-hardening/specs/observability/spec.md` + `scenarios.feature`.

### 4.1. Correlation ID (`X-Request-ID`)

Toda requisição HTTP carrega um `correlation_id` (UUID v4, ou reutiliza `X-Request-ID` do cliente **apenas** se for UUID válido; senão gera). O `correlation_id` é:
- Devolvido no header `X-Request-ID` da resposta.
- Inserido no `AsyncLocalStorage` (`nestjs-cls` ou equivalente).
- Incluído em **todo** log do request (JSON estruturado).
- Incluído em `AuditLog` (nova coluna `correlationId`) e em `RequestLog`.
- Propagado para jobs BullMQ (`job.data.correlationId`) e para chamadas HTTP externas (header `X-Request-ID`).

### 4.2. Structured logging

- `Logger` do Nest com `json: true` em produção, texto em dev.
- Campos mínimos: `timestamp`, `level`, `correlation_id`, `method`, `path`, `status`, `duration_ms`, `user_id?`, `ip_hash?`, `error_code?`, `msg`.
- Nível por env `LOG_LEVEL` (`debug|info|warn|error`) — confirmar se já existe no schema.
- **Nunca** logar: password, token, `Authorization`, `Cookie`, payload de IA, payload de webhook completo.
- Filtro que **remove** campos sensíveis antes de serializar.

### 4.3. Audit log correlacionável

Coluna `correlationId` (`String?`, index) em `AuditLog`. Toda escrita carrega o `correlationId` do request (ou do job). Sem PII adicional.

### 4.4. IP tracking com hash e retenção

- `RequestLog`, `LoginAttempt`, `UserIpSession`: IP **como hash** (`sha256(ip + IP_HASH_SALT)`) + prefixo legível (/24 IPv4, /48 IPv6).
- TTL por tabela (`LOGIN_ATTEMPT_RETENTION_DAYS` padrão 90, `USER_IP_SESSION_RETENTION_DAYS` padrão 90), job diário como o `data-retention.service.ts` já faz com cliques.
- `AuditLog` e `ApiKeyRequestLog`: TTL configurável e hash do IP.
- `IP_HASH_SALT` no `env.schema.ts` (obrigatório em produção, fallback em dev).

### 4.5. BullMQ

- Payload mínimo com `correlationId`, `userId`, `idempotencyKey`.
- Worker reidrata o `correlationId` no `AsyncLocalStorage`.
- Retry mantém o mesmo `correlationId`.
- DLQ: falha persistente gera `AuditLog` com o `correlationId` original.

### 4.6. Frontend (contrato)

- Next.js envia `X-Request-ID` em toda chamada via `lib/api.ts`.
- Se o backend devolver `X-Request-ID`, o frontend loga em `console` (dev) com o mesmo ID.
- `/status` mostra o último `X-Request-ID` observado (opcional, útil para suporte).

### 4.7. Métricas (opcional)

- `/metrics` (Prometheus) só pela rede interna (nginx) ou com `METRICS_TOKEN`.
- Contadores: `http_requests_total{method,path,status}`, `http_request_duration_seconds`, `bullmq_jobs_processed_total{queue,status}`, `bullmq_jobs_failed_total{queue,reason}`, `ai_tokens_consumed_total{user,feature}`.
- Não expor `/metrics` publicamente.

### 4.8. Cenários Gherkin obrigatórios

```gherkin
# language: pt
Funcionalidade: Correlation ID (BR-SEC-012, BR-SEC-006)
  Cenário: Correlation ID é gerado quando o cliente não envia
    Quando faço GET /api/v1/status sem header X-Request-ID
    Então a resposta tem header X-Request-ID no formato UUID v4
    E o log do request contém o mesmo X-Request-ID

  Cenário: Correlation ID inválido do cliente é substituído
    Quando faço POST /api/v1/auth/login com header X-Request-ID: "abc"
    Então a resposta tem header X-Request-ID diferente de "abc"
    E o valor é UUID v4

  Cenário: Correlation ID válido do cliente é preservado
    Dado o UUID v4 "550e8400-e29b-41d4-a716-446655440000"
    Quando faço POST /api/v1/auth/login com header X-Request-ID neste valor
    Então a resposta tem header X-Request-ID igual ao valor enviado

  Cenário: Correlation ID chega ao AuditLog
    Dado um login bem-sucedido com X-Request-ID "550e8400-..."
    Quando consulto AuditLog do usuário
    Então o registro de LOGIN_SUCCESS tem correlationId igual ao valor enviado
    E o IP no AuditLog está hasheado

  Cenário: Correlation ID propaga para job BullMQ
    Dado que enviei POST /api/v1/automation/posts com X-Request-ID "550e8400-..."
    Quando o job é processado pelo worker
    Então o log do worker contém o mesmo correlationId
    E o AuditLog gerado pelo worker carrega o mesmo correlationId
```

```gherkin
Funcionalidade: Logs sem PII (BR-SEC-006)
  Cenário: Log de falha de integração não vaza credencial
    Dado um erro 401 do Telegram
    Quando o log é gravado
    Então o JSON do log NÃO contém "Authorization"
    E NÃO contém "bot_token"
    E contém "provider=telegram", "status=401", "correlation_id"

  Cenário: Log de login não vaza senha
    Quando um POST /auth/login falha
    Então o log NÃO contém o campo "password"
```

---

## 5. Fase 3 — Docker

Spec em `openspec/changes/infra-observability-hardening/specs/docker/spec.md` + `scenarios.feature`. Atualizar `harden-compose-network-exposure` e `harden-containers-and-nginx` em vez de criar novas.

### 5.1. Dockerfile backend (`packages/backend/Dockerfile`)

Multi-stage: `base` → `deps` → `build` → `runner`. Produção:
- `FROM node:24-alpine AS runner` (ou distroless — decidir com o dono).
- `USER node`, `WORKDIR /app`, `COPY --chown=node:node` só do necessário.
- `ENV NODE_ENV=production`.
- `HEALTHCHECK CMD wget -q -O- http://127.0.0.1:3001/api/v1/status || exit 1`.
- `CMD ["node", "dist/main.js"]` (não `yarn start`).
- Sem `prisma migrate` no `CMD` — serviço `migrate` separado com `depends_on: postgres healthy`.
- `.dockerignore` cobrindo `node_modules`, `.git`, `.env*`, `dist`, `coverage`, `.nx`.
- `COPY package.json yarn.lock ./` antes de `RUN yarn install --frozen-lockfile`.

### 5.2. Dockerfile frontend

- Multi-stage `deps` → `build` → `runner`, `NEXT_TELEMETRY_DISABLED=1`.
- `output: 'standalone'` em `next.config.ts` se ainda não tem.
- `USER node`, `HEALTHCHECK` em `/` (ou `/api/health`).

### 5.3. `docker-compose.yml` (dev)

- `healthcheck` em todos (`pg_isready`, `redis-cli ping`, `wget /api/v1/status`, `wget /`).
- `depends_on` com `condition: service_healthy`; `restart: unless-stopped`.
- Bind mount só onde precisa hot reload.
- `env_file: packages/backend/.env.docker`.
- Volumes nomeados `postgres_data`, `redis_data`.
- Sem `privileged`, sem `network_mode: host`.

### 5.4. `docker-compose.prod.yml` (crítico)

- **Porta 3001 NÃO publicada** — pré-requisito de `TRUST_PROXY_HOPS=1` (ver `docs/DEPLOY.md`).
- Só o `nginx` publica `80`/`443`; `postgres` e `redis` sem porta publicada.
- `read_only: true` + `tmpfs: /tmp` em backend e frontend.
- `cap_drop: [ALL]` (+ `NET_BIND_SERVICE` no nginx se preciso), `security_opt: [no-new-privileges:true]`.
- `deploy.resources.limits`/`reservations` (backend 1 CPU / 1 GB; frontend 0.5 CPU / 512 MB; postgres 1 CPU / 1 GB).
- `logging.driver: json-file`, `max-size: 10m`, `max-file: 3`.
- Secrets via `secrets:` ou `env_file` com permissão restrita (documentar escolha).
- `restart: always`.

### 5.5. Cenários Gherkin

```gherkin
Funcionalidade: Docker em produção
  Cenário: Backend não é alcançável diretamente da internet
    Quando executo `docker compose -f docker-compose.prod.yml up -d` na VPS
    Então a porta 3001 não está publicada no host
    E apenas a porta 80/443 do nginx está publicada
    E um `curl http://<host>:3001/api/v1/status` de fora retorna timeout ou recusa

  Cenário: Backend não roda como root
    Quando executo `docker compose -f docker-compose.prod.yml exec backend id -u`
    Então o UID não é 0

  Cenário: Health check derruba container doente
    Dado o backend respondendo 500 em /api/v1/status
    Quando o healthcheck falha por 3 tentativas
    Então o container é marcado como `unhealthy`
    E é reiniciado (`restart: always`)

  Cenário: Postgres não escuta fora da rede
    Quando executo `docker compose -f docker-compose.prod.yml exec postgres psql -c "SHOW listen_addresses"`
    Então só aceita conexões da rede do compose
    E a porta 5432 não está publicada no host
```

---

## 6. Fase 4 — Nginx

Spec em `openspec/changes/infra-observability-hardening/specs/nginx/spec.md` + `scenarios.feature`.

### 6.1. Reverse proxy e real IP

- Proxy para `backend:3001` e `frontend:3000` pela rede interna.
- `real_ip` conforme `TRUST_PROXY_HOPS`: atrás de CDN, `set_real_ip_from <range do CDN>`, `real_ip_header X-Forwarded-For`, `real_ip_recursive on`. Ranges documentados em bloco comentado; **não** confiar em `X-Forwarded-For` arbitrário.
- `proxy_set_header X-Real-IP $remote_addr;` e `X-Forwarded-For $proxy_add_x_forwarded_for;`.
- **Decisão:** gerar `X-Request-ID` no nginx (`$request_id`) e repassar ao backend, que **preserva** o valor. Documentar.
- `proxy_http_version 1.1`, `proxy_set_header Connection ""`.
- Timeouts: `proxy_connect_timeout 5s`, `proxy_send_timeout 60s`, `proxy_read_timeout 60s`.
- `client_max_body_size 10m`.

### 6.2. Security headers

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
add_header Content-Security-Policy "default-src 'self'; ..." always;  # alinhar com o CSP do backend (helmet)
```

O CSP do nginx e o do backend precisam ser **compatíveis** — o mais restritivo vence. Documentar a fonte única.

### 6.3. Rate limit no nginx

```nginx
limit_req_zone $binary_remote_addr zone=global:10m rate=120r/m;
limit_req_zone $binary_remote_addr zone=auth:10m rate=10r/m;        # login, 2FA, forgot, reset
limit_req_zone $binary_remote_addr zone=public_api:10m rate=60r/m;
limit_conn_zone $binary_remote_addr zone=conn:10m; limit_conn conn 20;
limit_req_status 429; limit_conn_status 429;
```

- **Manter** o Throttler do Nest (segunda camada). Documentar a duplicação.
- Aplicar `limit_req` em `/api/v1/auth/`, `/api/v1/public-api/`, `/r/`.

### 6.4. SSL/TLS

- `ssl_protocols TLSv1.2 TLSv1.3;`, ciphers Mozilla Intermediate, `ssl_prefer_server_ciphers off;`.
- `ssl_session_cache shared:SSL:10m; ssl_session_timeout 1d; ssl_session_tickets off;`.
- OCSP stapling opcional; renovação via certbot/cron documentada em `docs/DEPLOY.md`.
- Redirect 80 → 443.

### 6.5. WebSocket

- Se usado (confirmar no `audit/nginx.md`): `proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";` e `proxy_read_timeout 3600s`.

### 6.6. Estáticos e compressão

- `/_next/static/`: `expires 1y`, `Cache-Control "public, immutable"`.
- `~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff2?)$`: `expires 30d`.
- `gzip on; gzip_types text/plain text/css application/json application/javascript text/xml application/xml;`
- Brotli opcional (decidir com o dono).

### 6.7. Health check do nginx

- `location /nginx-health { access_log off; return 200 "ok\n"; }` — só pela rede interna; health check do container aponta para ele.

### 6.8. Cenários Gherkin

```gherkin
Funcionalidade: Nginx em produção
  Cenário: Headers de segurança aplicados
    Quando faço GET / na VPS via https
    Então a resposta contém Strict-Transport-Security
    E contém X-Content-Type-Options: nosniff
    E contém X-Frame-Options: DENY
    E contém Referrer-Policy
    E contém Content-Security-Policy

  Cenário: Rate limit de login funciona no nginx
    Quando faço 15 POST /api/v1/auth/login em 1 minuto do mesmo IP
    Então a 11ª requisição retorna 429
    E o corpo NÃO contém stack trace

  Cenário: X-Request-ID é gerado no nginx e preservado pelo backend
    Quando faço GET /api/v1/status
    Então a resposta tem header X-Request-ID
    E o backend loga o mesmo valor

  Cenário: TRUST_PROXY_HOPS alinhado
    Dado TRUST_PROXY_HOPS=1 em produção
    E a porta 3001 fechada ao público
    Quando faço login de 3 IPs diferentes via X-Forwarded-For do CDN
    Então cada IP tem seu próprio balde de rate limit
    E o IP de auditoria (LoginAttempt) é o IP real, não o do proxy

  Cenário: Redirecionamento 80 → 443
    Quando faço http://sil.example.com
    Então sou redirecionado para https://sil.example.com (301)
```

> Nota: o `$request_id` do nginx é hex de 32 caracteres, não UUID v4. Se o backend validar UUID, aceite também
> esse formato quando vier do nginx (ou formate como UUID no nginx). Decidir na spec.

---

## 7. Fase 5 — Nx

Spec em `openspec/changes/infra-observability-hardening/specs/nx/spec.md` + `scenarios.feature`.

### 7.1. `nx.json` — pipeline

```json
{
  "targetDefaults": {
    "build": {
      "cache": true,
      "dependsOn": ["^build"],
      "outputs": ["{projectRoot}/dist", "{projectRoot}/.next"]
    },
    "test": {
      "cache": true,
      "dependsOn": ["^build"],
      "outputs": ["{projectRoot}/coverage"]
    },
    "type-check": { "cache": true },
    "lint": { "cache": true, "inputs": ["default", "{workspaceRoot}/.eslintrc*"] }
  },
  "namedInputs": {
    "default": ["{projectRoot}/**/*", "sharedGlobals"],
    "production": [
      "default",
      "!{projectRoot}/**/*.spec.ts",
      "!{projectRoot}/**/*.test.ts",
      "!{projectRoot}/test/**/*"
    ],
    "sharedGlobals": ["{workspaceRoot}/tsconfig.base.json", "{workspaceRoot}/nx.json"]
  }
}
```

- `defaultBase: "origin/develop"`.
- Cache para `build`, `test`, `lint`, `type-check`; **não** para `dev` nem `start`.
- `.nx/cache` no `.gitignore`.

### 7.2. Project graph

- `npx nx graph --file=<scratch>/graph.html` para validar que `packages/mcp` e `packages/frontend` **não** importam código de `packages/backend` (só HTTP).
- Import cruzado indevido → issue `[devops]`, **não** corrigir aqui.

### 7.3. Affected em CI

- `pr-validation.yml`: trocar `nx run-many -t <target>` por `nx affected -t <target> --base=origin/main --head=HEAD` onde fizer sentido.
- Manter `run-many` para jobs que precisam rodar tudo (audit de dependências, `prisma validate`).
- Documentar em `docs/WORKFLOW.md` quando usar `affected` vs `run-many`.

### 7.4. Cache remoto (opcional)

- `nx-cloud` (pago) ou S3-compatible self-hosted. **Não** implementar sem decisão do dono — abrir `[decisão]`.

### 7.5. `nx reset`

- Adicionar `make nx-reset` no `Makefile`; medir ganho no `audit/nx.md`.

### 7.6. Cenários Gherkin

```gherkin
Funcionalidade: Nx em CI
  Cenário: PR que só toca frontend não rebuilda backend
    Dado um PR que muda apenas packages/frontend/src/**
    Quando `nx affected -t build --base=origin/main --head=HEAD` roda
    Então o backend NÃO é rebuildado
    E o frontend é rebuildado

  Cenário: Cache invalida quando muda dependência compartilhada
    Dado que alterei tsconfig.base.json
    Quando `nx affected -t type-check` roda
    Então todos os packages rodam type-check

  Cenário: Cache reutiliza build sem mudanças
    Dado que o último build foi bem-sucedido
    Quando rodo `yarn build` sem mudar nada
    Então o tempo é < 5% do tempo de build frio

  Cenário: packages/mcp não importa código do backend
    Quando inspeciono o project graph
    Então packages/mcp tem aresta apenas de HTTP (documentada), não de código
```

---

## 8. Testes e validação

- **Unitários** (Jest): middleware de correlation, filtro de log, `IpSecurityService` (quando existir).
- **Integração** (Supertest): cenários Gherkin de observabilidade.
- **E2E de infra** — `scripts/smoke-prod.sh`: sobe `docker-compose.prod.yml` localmente, faz `curl` em endpoints críticos, valida headers e `X-Request-ID`, confirma porta 3001 fechada, faz 15 requests em `/auth/login` e espera 429, lê logs JSON e valida `correlation_id`.
- **Nx** — `scripts/benchmark-nx.sh`: build frio vs quente.
- **Nginx** — `nginx -t` no container; `curl -I` por cenário.

Ferramentas: Jest, Supertest, Playwright (opcional), `shellcheck`.

---

## 9. Critérios de aceite (DoD)

### Observabilidade
- [ ] `X-Request-ID` gerado/preservado e devolvido em toda resposta.
- [ ] `correlation_id` em todo log estruturado e em `AuditLog`.
- [ ] `correlation_id` propaga para jobs BullMQ.
- [ ] IPs hasheados em `LoginAttempt`, `UserIpSession`, `RequestLog`, `AuditLog`, `ApiKeyRequestLog`.
- [ ] TTL de retenção configurável e job aplicando.
- [ ] `LOG_LEVEL` controla verbosidade.
- [ ] Nenhum log contém password, token, `Authorization`, `Cookie`, payload de IA ou webhook completo.
- [ ] `/metrics` (se implementado) só acessível internamente.

### Docker
- [ ] Porta 3001 não publicada em prod; Postgres e Redis sem porta publicada.
- [ ] Backend/frontend non-root; `read_only: true` + `tmpfs: /tmp`.
- [ ] `cap_drop: [ALL]`, `no-new-privileges:true`.
- [ ] Health check em todos os serviços; resource limits definidos.
- [ ] `restart: unless-stopped` (dev) / `always` (prod).
- [ ] `.dockerignore` cobrindo `node_modules`, `.git`, `.env*`, `dist`, `coverage`, `.nx`.
- [ ] `COPY package.json yarn.lock` antes de `RUN yarn install`.
- [ ] Migrations em step separado, não no `CMD`.

### Nginx
- [ ] Headers de segurança aplicados; rate limit devolvendo 429.
- [ ] `X-Request-ID` gerado e preservado.
- [ ] `TRUST_PROXY_HOPS` documentado e alinhado com o backend.
- [ ] Redirect 80 → 443; TLS 1.2+ com ciphers modernos.
- [ ] `nginx -t` passa; `nginx -s reload` funciona.
- [ ] `/_next/static` com cache imutável; gzip ativo; `/nginx-health` interno.

### Nx
- [ ] `nx.json` com `targetDefaults` e `namedInputs` coerentes.
- [ ] `nx affected` em CI onde faz sentido.
- [ ] Cache reutiliza build sem mudanças (medido).
- [ ] `docs/WORKFLOW.md` atualizado com `affected` vs `run-many`.
- [ ] `make nx-reset` disponível.

---

## 10. Entrega

Relatório final com:

1. **Auditoria** por frente (antes/depois com evidência `arquivo:linha`).
2. **Specs OpenSpec** criadas/atualizadas (nome + `BR-XXX`).
3. **Arquivos alterados** (Dockerfiles, compose, nginx, `nx.json`, middlewares, migrations).
4. **Cenários Gherkin** adicionados (quantidade por frente).
5. **Testes executados** (unit, integração, smoke, benchmark Nx) e resultados.
6. **Riscos residuais** e próximos passos.
7. **Dúvidas para decisão humana:**
   - `TRUST_PROXY_HOPS`: valor em produção e ranges do CDN.
   - Retenção de `AuditLog` e `ApiKeyRequestLog` (prazo).
   - Distroless no backend em vez de alpine.
   - `IP_HASH_SALT` rotacionável? Como migrar hashes antigos.
   - Cache remoto do Nx (`nx-cloud` vs self-hosted).
   - Brotli no nginx.

**Regras que não relaxar:**
- Não commitar em `main`/`develop`.
- Não alterar `.env*` reais, `yarn.lock`, migrations existentes.
- Não desabilitar rate limit, CSP, HSTS ou `TRUST_PROXY_HOPS` para fazer teste passar.
- Não publicar porta 3001 ao público.
- Não logar PII sem hash.
- Não copiar configuração de concorrente sem spec.

**Comece pela Fase 1 (auditoria). Entregue os quatro `audit/*.md` + `remediation.md` antes de qualquer código. Reporte por fase.**

---

## Como usar

1. **Cole este prompt no Claude Code** na raiz do repo. Ele começa pela Fase 1 (auditoria).
2. **Valide a Fase 1 antes de qualquer mudança.** Se `audit/docker.md` não apontar a porta 3001 publicada em prod e a ausência de non-root, o agente não fez a lição de casa.
3. **Priorize `TRUST_PROXY_HOPS` + portas fechadas.** Sem isso, rate limit e log de IP ficam inúteis atrás do nginx.
4. **Não deixe o agente implementar métricas/OTel completo** sem decisão do dono.
5. **Rode `scripts/smoke-prod.sh` no fim** — é o gate real de DoD. Se a porta 3001 responder de fora, `BR-AUTH-016` continua aberta.

## Cobertura

| Frente | O que o prompt cobre |
|---|---|
| **Monitoramento de ID** | `X-Request-ID` (nginx + backend + frontend), `correlation_id` em logs, `AuditLog`, BullMQ, IP hasheado com retenção, logging JSON, `/metrics` opcional |
| **Docker** | Multi-stage non-root com health check, compose dev e prod com isolamento de rede, `read_only`, `cap_drop`, resource limits, `.dockerignore`, migrations fora do `CMD` |
| **Nginx** | Reverse proxy, security headers, rate limit por IP, real IP (`TRUST_PROXY_HOPS`), TLS 1.2+, redirect 80→443, cache estático, gzip, health próprio, `X-Request-ID` |
| **Nx** | `nx.json` com `targetDefaults`/`namedInputs`, `affected` em CI, project graph, cache frio vs quente, `make nx-reset` |
