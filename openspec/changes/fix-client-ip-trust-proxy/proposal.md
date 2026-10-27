## Why

Atrás do nginx, o backend enxerga todo cliente como o IP do próprio proxy. `packages/backend/src/main.ts` não chama
`app.set('trust proxy', ...)` (o arquivo não tem nenhum `app.set`), então o Express devolve em `req.ip` (e o decorator
`@Ip()` do Nest, que lê o mesmo valor) o endereço do container do nginx. O `nginx.conf` já repassa o IP real
(`X-Real-IP` e `X-Forwarded-For`, linhas 94-95 do bloco do frontend e 109-110 do bloco `/api/`), mas o backend
ignora esses cabeçalhos.

Consequências concretas, todas observáveis hoje em produção com nginx:

- **Rate limit por IP vira um balde global.** O `ThrottlerGuard` (global, `app.module.ts`) usa o IP como chave. O login
  tem limite de 5/min (`auth/auth.controller.ts`, `@Throttle` nas linhas 80-81; o registro, o mesmo limite, nas
  linhas 59-60). Um atacante com 5 POSTs por minuto em `/auth/login` bloqueia o login de **todos** os usuários. O
  mesmo vale para o teto geral (120/min e 60/min do throttler `api-key`) e para `POST /status/subscribe`,
  `GET /r/:id` e `GET /products/:id`.
- **Auditoria e detecção perdem o sinal.** `AuditLog.ip` (gravado em `auth.service.ts`), a heurística de "novo
  dispositivo" (`isNewDeviceOrIp`, compara com `AuditLog.ip`), `AffiliateLinkClick.ip`, `ProductViewLog.ip` e
  `ApiKeyRequestLog.ip` passam a guardar o IP do nginx para todo mundo.
- **O contrário também é perigoso.** Ligar `trust proxy` sem garantir que só o nginx alcança a porta 3001 deixa o
  cliente forjar `X-Forwarded-For` e ganhar um balde de rate limit novo a cada requisição. Hoje o
  `docker-compose.prod.yml` publica `3001` no host (`ports: '${APP_PORT:-3001}:3001'`) e o serviço `nginx` fica no
  profile opcional `nginx-optional`.

Quem sente: todo usuário (login bloqueado por terceiros) e quem investiga incidente (IPs sem valor).

## What Changes

- `main.ts` passa a chamar `app.set('trust proxy', <hops>)`, com o número de proxies de confiança vindo de uma env
  nova `TRUST_PROXY_HOPS`, declarada no Zod em `config/env.schema.ts`. Padrão `0` (nenhum proxy confiável: o
  `X-Forwarded-For` do cliente é ignorado, comportamento de hoje e correto para dev e para exposição direta).
- Helper `applyTrustProxy(app, hops)` em `src/config/trust-proxy.ts`, usado por `main.ts` e pelos testes (o `main.ts`
  em si não é testável por unidade).
- `docker-compose.prod.yml` repassa `TRUST_PROXY_HOPS` ao backend (padrão `0`; `1` quando o nginx é o único caminho).
  `.env.example`, `.env.docker.example` e `docs/ENVIRONMENT_VARIABLES.md` documentam a variável.
- Testes com `supertest` provam: IP real do cliente com `hops=1`, `X-Forwarded-For` forjado ignorado com `hops=0`,
  baldes de rate limit separados por cliente, e o `AuditLog.ip` correto no login.
- **Ordem obrigatória de implantação** (ver `design.md`): a porta 3001 só pode ser alcançada pelo nginx
  **antes** de `TRUST_PROXY_HOPS=1` ser ligado em produção. O código desta change é seguro por padrão e pode entrar
  antes; o valor `1` em produção é o último passo.
- Fora de escopo: fechar a porta 3001 e demais exposições de rede (changes `harden-compose-network-exposure` e
  `harden-containers-and-nginx`); proxies encadeados (CDN na frente do nginx) além de documentar que se usa
  `hops=2`; migrar os registros antigos de IP (ficam como estão); lista de CIDRs confiáveis (alternativa rejeitada no
  design).

## Capabilities

### New Capabilities
- `client-ip-resolution`: como o backend determina o IP do cliente atrás de proxy reverso e onde esse IP é usado.

### Modified Capabilities
<!-- nenhuma: `openspec/specs/` não tem capability de IP/proxy -->

## Impact

- **Backend**: `packages/backend/src/main.ts`, `packages/backend/src/config/env.schema.ts`, novo
  `packages/backend/src/config/trust-proxy.ts` (+ `.spec.ts`).
- **DevOps**: `docker-compose.prod.yml` (`backend.environment`), `packages/backend/.env.example`,
  `packages/backend/.env.docker.example`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/DEPLOY.md` (nota de ordem).
  `nginx.conf` não muda (já repassa os cabeçalhos; `$proxy_add_x_forwarded_for` acrescenta o IP de quem conectou ao
  final da lista, que é o que `hops=1` lê).
- **Coordenação com changes abertas** (lidas): `fix-prod-compose-runtime` (edita o mesmo bloco `backend.environment`
  do `docker-compose.prod.yml`: aplicar em sequência), `harden-compose-network-exposure` (o grupo 4 dela remove as
  `ports` do backend e faz do nginx o único ponto de entrada: **precondição** de `TRUST_PROXY_HOPS=1`) e
  `harden-containers-and-nginx` (TLS no nginx, vem antes do grupo 4). Ordem completa em `design.md`.
- Sem migração de banco. Env nova: `TRUST_PROXY_HOPS` (opcional, inteiro 0 a 10, padrão 0).
- Esta change é pré-requisito de eficácia de `harden-public-endpoint-abuse` (limites e dedupe por IP).
