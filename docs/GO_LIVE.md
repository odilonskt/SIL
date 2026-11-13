# Go-live: tarefas para colocar o SIL no ar

Checklist único, na ordem em que deve ser executado. Reúne o que já está registrado em outros docs e changes do
OpenSpec; os detalhes ficam nas fontes linkadas. **[HUMANO]** = só o dono executa (credenciais, painéis, DNS, merge).
Nenhum passo pede para colar ou commitar valor de segredo.

> Foto de 2026-11-07. Confira o estado atual de PRs e issues antes de seguir (`gh pr list`, `gh issue list`).

## 0. Código na `main`

- [ ] **[HUMANO]** Mergear os PRs pendentes de `develop` (fluxo manual, `docs/GIT_FLOW.md`). Ao 2026-11-07 estavam
      abertos, entre outros: #406 (sincroniza `main` na `develop`: hotfixes #356, #358, #359), #407 (performance
      M1-M4) e os de segurança/hardening (#371 deploy, #372 chave de API, #373 filtro de exceções, #379 webhook de
      pagamento, #382 forgot-password, #383 health).
- [ ] **[HUMANO]** Abrir `release/*` a partir de `develop` e mergear em `main` depois do staging validado.
- [ ] Rodar na `develop`: `yarn type-check`, `yarn test`, `yarn --cwd packages/backend lint:check`.

## 1. Segredos (antes de tudo em produção)

Fonte: `openspec/changes/rotate-leaked-env-secrets/` (tasks 1.x a 4.x).

- [ ] **[HUMANO]** Rotacionar `JWT_SECRET` e a senha do banco (o histórico do git contém um `.env.local` antigo) e
      todo item sensível que o arquivo listava.
- [ ] **[HUMANO]** Esvaziar `Session` nos ambientes reais após a rotação e reiniciar o backend.
- [ ] **[HUMANO]** Registrar a decisão sobre o histórico (rotacionar e aceitar, purgar ou repositório novo).
- [ ] Definir `TELEGRAM_WEBHOOK_SECRET` (32+ caracteres, obrigatório em produção quando há bot).
- [ ] `CREDENTIAL_ENCRYPTION_KEY` (criptografa as credenciais dos canais; sem ela o backend recusa gravar) e as chaves de
      pagamento (Mercado Pago, Stripe) só nos secrets do ambiente, nunca no repositório.

## 2. Repositório e CI

Fonte: vereditos do devops em `.claude/board/ci-mcp-workflow.md`, `openspec/changes/enable-github-repo-protections/`.

- [ ] **[HUMANO] Cobrança do GitHub Actions (bloqueia todo o CI/CD).** Em 2026-11-07 todos os jobs de todos os PRs
      falharam sem iniciar (0 passos, sem runner), com a mensagem abaixo. Sem isso nenhum check roda (type-check,
      testes, build, commits semânticos, fluxo de branches) e o deploy automático de staging também não. Resolver em
      Settings, Billing & plans, e re-executar os checks dos PRs abertos. Até lá, a única validação é a feita localmente.
      `The job was not started because recent account payments have failed or your spending limit needs to be increased`
- [ ] **[HUMANO]** Deploy contínuo do frontend: reconectar o Workers Builds ao Worker `sil-frontend` (hoje o check
      `Workers Builds: sil` falha porque a integração aponta para um Worker `sil` que não existe) com os comandos e
      variáveis de `docs/DEPLOY_CLOUDFLARE.md` ("Deploy contínuo"). Não depende da cobrança do GitHub Actions.
- [ ] **[HUMANO]** Mergear `dependabot.yml` na `main`.
- [ ] **[HUMANO]** Em Settings do GitHub: proteção de branch, secret scanning, push protection, code scanning e
      private vulnerability reporting (se o plano permitir).
- [ ] **[HUMANO]** Decidir `X-Request-Id` em `exposedHeaders` e `$request_id` no nginx.

## 3. Staging

Fonte: `docs/STAGING.md`, `openspec/changes/add-staging-homologation-environment/` (grupo 6) e issue #362.

- [ ] **[HUMANO]** Provisionar o host (Docker + Compose), usuário SSH e clonar o repositório.
- [ ] **[HUMANO]** Secrets do GitHub: `STAGING_HOST`, `STAGING_SSH_KEY` e os opcionais.
- [ ] **[HUMANO]** Push de teste em `develop` e conferir o run completo (build, validação, deploy).
- [ ] Rodar o fluxo de teste no staging (cadastro, login, link de afiliado, campanha, publicação).

## 4. Configuração de produção

Fontes: `docs/DEPLOY.md` ("Checklist Pré-Deploy"), `docs/PRODUCTION_SETUP.md`, `docs/ENVIRONMENT_VARIABLES.md`,
`docs/EMAIL_DNS.md`.

- [ ] Criar `.env.production` a partir do `.env.production.example`; todas as variáveis declaradas em
      `packages/backend/src/config/env.schema.ts` (o boot falha se faltar alguma obrigatória).
- [ ] `JWT_SECRET` forte (32+ caracteres), `DATABASE_URL` testado, `FRONTEND_URL`/`API_BASE_URL` e CORS corretos.
- [ ] Banco: `DATABASE_POOL_MAX` x instâncias abaixo do `max_connections` do Postgres.
- [ ] Redis das filas e do throttler com `noeviction`, AOF e `maxmemory` explícitos: a política (#378) foi aplicada em dev
      e staging; **conferir/replicar em `docker-compose.prod.yml`** (o serviço `redis` de produção veio no hotfix #356).
- [ ] **[HUMANO]** E-mail: SPF, DKIM e DMARC no DNS; conferir porta e `SMTP_SECURE` do provedor; enviar um e-mail
      real de teste (`openspec/changes/add-billing-transactional-emails` e `unify-email-sending-layer`).
- [ ] **[HUMANO]** TLS/HTTPS no nginx, domínio apontado.
- [ ] Fuso: containers sem `TZ` fixo (issue #279; `startOfCurrentMonth()` usa fuso local).
- [ ] Webhooks de pagamento: URL pública configurada no provedor e `*_WEBHOOK_SECRET` definido (issue #284 trata
      duplicidade de notificação).

## 5. Deploy

- [ ] Backup do banco antes de migrar.
- [ ] `docker compose -f docker-compose.prod.yml up -d --build`
- [ ] `docker compose -f docker-compose.prod.yml exec backend npx prisma migrate deploy`
- [ ] Health: `make health` e `GET /api/v1/status` respondendo.
- [ ] Frontend: push na `main` publica pelo Workers Builds com `NEXT_PUBLIC_API_URL` real; conferir o build no painel e
      a fumaça de `docs/DEPLOY_CLOUDFLARE.md` ("Conferir depois de publicar").
- [ ] Fumaça em produção: login, `GET /api/v1/auth/me`, uma listagem e uma publicação de teste em canal próprio.

## 6. Pós-lançamento

- [ ] Monitoramento e alertas ativos (`/status`, logs centralizados, falhas de fila BullMQ).
- [ ] Backup automático configurado e restauração testada.
- [ ] Rodar `/perf-qa all` e registrar o resultado (`docs/PERFORMANCE_CHECKLIST.md`); Lighthouse mobile (M14).
- [ ] Plano de rollback anotado (`docs/DEPLOY.md`, "Atualizar Produção").
