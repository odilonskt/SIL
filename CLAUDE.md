# CLAUDE.md

## What this is

**SIL**: SaaS for **affiliate marketing automation** (not a feedback app: the repo name and some old docs are stale).
Users register products from marketplaces, generate affiliate links through official integrations, run campaigns and
content, schedule automated posts to channels, and track clicks and metrics. It never promises sales or commissions.
Business rules, channel limits and what is out of v1: `docs/BUSINESS_RULES.md` (read it before specifying a flow).
Issues carry a version label (`v1` = launch, with `mvp`; `v1.1`, `v2`, `v3`): `docs/MVP_BACKLOG.md`. Work `mvp` first.

Never build spam or mass unsolicited sending, fake accounts, CAPTCHA/rate-limit bypass, click fraud or fake reviews.

Owner-approved unofficial paths (2026-11-18): publishing to WhatsApp **groups** through Baileys (unofficial QR-code
channel, one session per user held by the backend; opt-in with a risk term, own number only, bot must be group admin and the group admins-only, both read from WhatsApp
before connecting a group; anti-ban limits in `docs/ZAPI_WHATSAPP_GROUPS.md`), **monitoring WhatsApp groups**
and **page scanning/scraping for offers**. Each needs, in its spec and in the product, the declared risk (number ban,
store/WhatsApp terms, LGPD for third-party messages), a per-user opt-in, and rate limits that keep the user's number and
our infra safe (change `add-offer-monitor`). Prefer an official API where one exists. The offer monitor reads listings only;
a store product page is read only in the preview of a link the user pasted, on allowed store domains (BR-MON-006).

Competitor references (e.g. DivulgaNinja) inspire features and UX only: never copy their text, brand, images,
pricing, metrics claims or testimonials. Every claim on our pages must be true for our product or labeled "Exemplo".

Other AI tools: see `AGENTS.md` (same rules, plus the token-saving modes econômico/padrão/profundo).

## Find things cheaply (read this before opening files)

1. **Code map first:** `graphify explain "<Symbol>"`, `graphify query "<question>"`, `graphify path "A" "B"`
   (graph lives in `graphify-out/`, refresh with `graphify update .`). Don't read `graphify-out/graph.json`.
   `graphify` is not installed on every machine: with no `graphify` binary or no `graphify-out/`, fall back to `grep`.
2. **Docs:** `docs/README.md` is a one-line-per-doc index. Skip `docs/archive/`.
3. **Per-area detail** loads on its own: `packages/backend/CLAUDE.md`, `packages/frontend/CLAUDE.md`.
4. **Specs:** OpenSpec (`openspec/`). Spec Kit is installed on this machine but is not used in this repo; don't run
   `specify init`.

## Delegation (keep the main context for coordination)

- Work confined to one package that touches more than ~3 files: delegate to the `backend` or `frontend` subagent
  (`.claude/agents/`); they preload the package's skill and report back in a few lines.
- CI workflows, Dockerfiles, compose, nginx, Makefile, `scripts/`, `.env*.example`: delegate to `devops`
  (never pushes, deploys or touches real secrets).
- Anything that calls a language model (prompts, chatbot tools (the chatbot agent below takes precedence), AI quotas, cost, prompt-injection defense, evals):
  delegate to `ai` (the chat screen itself stays with `frontend`). Then `qa` + `security`.
- Writing the spec (OpenSpec change: proposal, scenarios, tasks) and its issue before building: delegate to
  `spec-writer`; dev agents execute from the spec.
- Acceptance testing of a finished change (opens `[qa]` issues, never fixes product code): delegate to `qa`. The
  dev -> qa -> devops routing is the `agent-flow` skill; agents cannot call each other, the main session routes.
- Builds, test suites, Compose/health checks, API or browser E2E runs: delegate to `verifier` (read-only). Run heavy
  steps one at a time (skill `teste-leve`: workers, free RAM, right Jest flag).
- WhatsApp (Baileys), offer monitor, Telegram, Discord, publishers, anti-ban limits: delegate to `canais` instead of
  `backend` (skill `canais-whatsapp`); then `security` + `qa`.
- Queues, processors, schedulers and job options (BullMQ): delegate to `filas` (skill `bullmq-docs`); payment processors
  go through `stripe` first.
- Next.js 16 App Router work beyond a few lines (Server/Client, cache, proxy, Server Actions): delegate to `nextjs`
  (skills `nextjs-docs`, and web search via `pesquisa-web` when the skills do not cover it).
- Automations (composer, campaigns, scheduled publishing, channel APIs, sales-post): delegate to `automacoes`
  (skills `whatsapp-disparo`, `canais-whatsapp`; web search for current platform policy and limits).
- Visibility in Brazilian and global search and in AI answers (metadata, sitemap, robots, hreflang, JSON-LD, public
  copy): delegate to `seo` (skill `seo-docs`). It does not promise rankings; owner steps in Search Console are listed in its reply.
- Security hardening of front end and back end (headers and CSP, cookies, XSS, open redirect, validation, ownership,
  SSRF, webhook signatures, crypto at rest): delegate fixes to `seguranca`; then `security` reads the result independently.
  It never audits its own work.
- LGPD in code (rights, export and deletion, consent records, retention): delegate to `privacidade` (skill `lgpd-docs`);
  legal decisions stay with the owner and a lawyer. E-mail sending, unsubscribe, bounce: `email` (skill `email-docs`).
- LLM features (prompts, sanitization, model calls, token limits): delegate to `ia` (skill `ia-docs`).
- The dashboard chatbot agent (tool-calling loop, tool registry, guided conversation scripts, chat evals and launch scripts,
  epic #686): delegate to `chatbot`; then `seguranca`, `security` and `qa`.
- Adding, upgrading or removing a lib, refreshing the technology docs, or a supply-chain check (install scripts, typosquats,
  non-registry sources): delegate to `dependencias` (skill `fluxo-dependencias`); `BLOCKED` stops the PR. CI repeats it (`deps-guard.yml`).
- Area flows that route the agents in order: skills `fluxo-backend`, `fluxo-frontend`, `fluxo-canais`, `fluxo-ia`, `fluxo-infra`,
  `fluxo-seguranca`; context refresh and report: `contexto-relatorio`.
- Visual layout and spacing: `ui` (skills `design-system-sil`, `frontend-apple`, `ui-responsivo-docs`); UX flow, forms, errors and pt-BR formats: `ux` (skill `ux-br-docs`).
- Commit message and PR body drafted and checked with commitlint, without committing: `pr-writer` (skill `commit-pr`).
- "It doesn't work locally" (e-mail, :3001, Redis, worktree, truncated cache): `ambiente` (skills `debug-ambiente`,
  `worktree-leve`).
- The main session plans, decides, and makes cross-package or small edits itself.
- Before any non-trivial change (more than ~3 files, or auth, payments, plans, channels, AI, schema, deploy), or when
  agents disagree: delegate to `tech-lead` (read-only). It questions the task against the MVP and `.claude/QUALITY_BAR.md`,
  decides scope and order, and returns a `TECH LEAD PLAN` block that the main session routes to the other agents.
- Full lifecycle (spec → implement → verify → review → PR → CI → deploy): `docs/WORKFLOW.md`.
- Anything Stripe (provider, checkout, webhook, refunds, Stripe MCP): delegate to `stripe` (test mode only; payment
  security and LGPD rules live in the agent). Then `qa` + `security`, as for any payment change.

- Before opening a PR that touches `packages/frontend`: delegate to `ui-auditor` (read-only; spacing, responsiveness,
  a11y, validation, security, UX, motion, shadows, error handling). PR body follows `.github/pull_request_template.md`.

- Before a release or after auth/payments/API-key changes: delegate to `pentest` (dynamic scan with ZAP/nikto/sqlmap
  on localhost or staging only; Burp exports are read if the owner provides them). `security` stays the static audit.

## Token budget (all sessions and agents)

- **Before starting or delegating:** classify with the `triagem-tarefa` skill (level -> model + effort). Each agent's
  frontmatter holds its default; override per call, never by editing the agent.
- **At ~40% context:** follow the `limpar-contexto` skill: checkpoint to `.claude/checkpoint.md`, then the user runs
  `/clear`. After `/clear` (or at session start), if `.claude/checkpoint.md` exists, read it first. Subagents get this
  rule from the `SubagentStart` hook and hand back a `CONTEXTO CHEIO` block; restart them fresh, not via `SendMessage`.

## Monorepo

Yarn 1 workspaces + **Nx** (`nx.json`; no Turborepo). Root scripts fan out with `nx run-many`. Packages:

- `packages/backend`: NestJS, Prisma, PostgreSQL.
- `packages/frontend`: Next.js, React, Tailwind; Cloudflare Worker `sil` via OpenNext
  (`docs/DEPLOY_CLOUDFLARE.md`, `docs/PIPELINE_FRONTEND.md`); backend stays on AWS (`docs/DEPLOY_AWS.md`).
- `packages/mcp`: local read-only MCP server (stdio) over the public API-key surface; see its `README.md`.

Backend dependencies are **nohoisted** (`packages/backend/node_modules`); the rest are hoisted to the root. So the two
apps run different tool majors: backend = Jest 30 + ESLint 8 (`.eslintrc.js`), frontend = Jest 30 + ESLint 9 flat
config (`eslint.config.mjs`). The root ESLint 9 cannot read the backend config: lint from inside each package.

## Commands (repo root)

```bash
yarn install
yarn dev | dev:backend | dev:frontend       # backend :3001, frontend :3000
yarn build | type-check | test | test:cov
yarn lint:fix                                # see the lint warning below
yarn db:migrate | db:push | db:studio | db:seed
yarn --cwd packages/backend prisma:generate  # after every schema.prisma change

# One spec / one case. The flag differs per package (both packages are on Jest 30: plural flag); `-t` filters by test title
yarn --cwd packages/backend test --testPathPatterns=<regex>
yarn --cwd packages/backend test --testPathPatterns=<regex> -t "<describe or it title>"
yarn --cwd packages/frontend test --testPathPatterns=<regex>

# Local validation (GitHub Actions may be down)
yarn ci:agent <stage>     # conflicts|migrations|pr|backend|frontend|e2e|full|all|setup|teardown: docs/CI_AGENTES.md
yarn ci:frontend [stage]  # lint|verify (default)|build|all: docs/PIPELINE_FRONTEND.md
```

- **Wrong Jest flag, wrong result.** Both packages are on Jest 30, which rejects the old singular `--testPathPattern` with an error
  (older docs claimed the backend silently ran the whole suite). A `-t` title that matches nothing exits 0 with
  every test skipped: check the `passed` count, not the exit code.
- **Node must be 22.x.** The root `package.json` has `engines.node: ">=22 <23"` and Yarn 1 enforces it: on another
  major every root `yarn <script>` (`dev`, `build`, `test`, `ci:*`, ...) exits with "engine node is incompatible"
  before running anything. `yarn --cwd packages/<x> ...` is not affected (no `engines` there), nor is a binary called
  directly (`node_modules/.bin/prettier`). The `pre-push` hook enforces the same (see Git hooks).
- **`yarn lint` rewrites files**: the backend lint script runs eslint with `--fix`. To only check, use
  `yarn --cwd packages/backend lint:check`.
- **Don't run `yarn format` or `format:check` at the root.** The root `.prettierrc.json` has `singleQuote: true`, but the
  frontend code uses double quotes and has no Prettier config of its own, so the root commands would rewrite or reject
  the whole frontend (`packages/frontend/src/lib/api.ts` fails on `develop`). Match the style of the file you edit and
  check only your files: `node_modules/.bin/prettier --check <files>`. The backend has its own
  `packages/backend/.prettierrc` and passes.
- How to run (host vs Docker, env files): `docs/DEVELOPMENT.md`. Docker/deploy wrappers live in `scripts/`
  (`dev.sh`, `prod.sh`) and the `Makefile`; see `docs/DOCKER.md` and `docs/DEPLOY.md`.

## Guardrails (enforced by `.claude/hooks/guard.js` and `.claude/settings.json`, not by trust)

- Blocked: real `.env*` (read or edit), `yarn.lock`, existing migrations, force push, `specify init`, commit on
  `main`/`develop`, destructive Prisma/Docker resets and prunes, the `ai-task` label. If one is really needed, ask the
  user to run it with `! <command>`. A blocked call is a rule, not an obstacle: change the approach.
- The other hooks (edit reminders, subagent handoff and verdict blocks, the issue queue at session start, capped at 10
  lines) are described in `docs/WORKFLOW.md` and the headers of `.claude/hooks/*.js`.

## Git hooks and PRs (Husky, active through `core.hooksPath=.husky/_`)

- `commit-msg`: commitlint, Conventional Commits. Lower-case type and scope, subject not Start-Case/UPPER-CASE and
  without a trailing period, header up to 100 chars. Types:
  `feat fix docs style refactor perf test chore ci build revert`.
- `pre-push`: the branch must be `main`, `develop` or `<prefix>/<description>` (prefixes in
  `scripts/check-branch-name.js`: feat, fix, chore, docs, ci, refactor, test, perf, build, style, ai, ...), **and the
  running Node major must equal `.nvmrc`** (`scripts/check-node-version.js`, which also compares every `node-version:`
  in the workflows). Run `nvm use` first; ask the user before bypassing with `--no-verify`.
- `pre-commit` (`scripts/pre-commit.js`): eslint on the staged `.ts/.tsx` plus `tsc --noEmit` of the touched package
  (backend, frontend). Skips with a warning when `node_modules` or the Prisma Client is missing; CI runs both anyway.
  `.lintstagedrc.json` exists but nothing runs it.
- PR descriptions: `Refs #N`, never `Closes`/`Fixes`/`Resolves` (they do not close the issue on `develop`, and
  `yarn ci:agent pr --pr N` fails on them), plus "Verificado" / "Não verificado" sections (a missing one only warns).

## Rules that always apply

- Every route is authenticated and rate-limited by default (global guards). Opting out of throttling means skipping
  **both** throttler names; see `packages/backend/CLAUDE.md`.
- Roles, permissions and ownership are enforced on the server. Scope user resources with `where: { userId }`; never
  trust an ID or role sent by the client.
- Secrets and API keys are hashed or encrypted at rest and compared with `shared/crypto/timing-safe-equal.ts`.
- Env vars are declared in `packages/backend/src/config/env.schema.ts` (Zod) before use; no bare `process.env.X`.
- Plan and subscription limits go through `PlanAccessService`, not ad hoc `Subscription`/`Plan` queries.
- Business logic lives in the owning module's service; extend it instead of duplicating rules elsewhere.
- Before changing product behavior, check its rule in `docs/business-rules/` (skill `regras-de-negocio`): cite the
  `BR-` ID, never change commercial values or settle an open question without the owner, update the catalog in the
  same PR.
