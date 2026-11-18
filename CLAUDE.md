# CLAUDE.md

## What this is

SaaS for **affiliate marketing automation** (not a feedback app: the repo name and some old docs are stale). Users
register products from marketplaces, generate affiliate links through official integrations, run campaigns and
content, schedule automated posts to channels, and track clicks and metrics.

Never build spam or mass unsolicited sending, fake accounts, CAPTCHA/rate-limit bypass, click fraud or fake reviews.

Owner-approved unofficial paths (2026-11-18): publishing to WhatsApp **groups** through Omni Z-API (unofficial QR-code
channel; opt-in with a risk term, own instance only, bot must be group admin and the group admins-only, declared by the
client because Omni cannot verify; anti-ban limits in `docs/ZAPI_WHATSAPP_GROUPS.md`), **monitoring WhatsApp groups**
and **page scanning/scraping for offers**. Each needs, in its spec and in the product, the declared risk (number ban,
store/WhatsApp terms, LGPD for third-party messages), a per-user opt-in, and rate limits that keep the user's number and
our infra safe (change `add-offer-monitor`). Prefer an official API where one exists.

Competitor references (e.g. DivulgaNinja) inspire features and UX only: never copy their text, brand, images,
pricing, metrics claims or testimonials. Every claim on our pages must be true for our product or labeled "Exemplo".

Other AI tools: see `AGENTS.md` (same rules, plus the token-saving modes econômico/padrão/profundo).

## Find things cheaply (read this before opening files)

1. **Code map first:** `graphify explain "<Symbol>"`, `graphify query "<question>"`, `graphify path "A" "B"`
   (graph lives in `graphify-out/`, refresh with `graphify update .`). Don't read `graphify-out/graph.json`.
2. **Docs:** `docs/README.md` is a one-line-per-doc index. Skip `docs/archive/`.
3. **Per-area detail** loads on its own: `packages/backend/CLAUDE.md`, `packages/frontend/CLAUDE.md`.
4. **Specs:** OpenSpec (`openspec/`). Spec Kit is installed on this machine but is not used in this repo; don't run
   `specify init`.

## Delegation (keep the main context for coordination)

- Work confined to one package that touches more than ~3 files: delegate to the `backend` or `frontend` subagent
  (`.claude/agents/`); they preload the package's skill and report back in a few lines.
- CI workflows, Dockerfiles, compose, nginx, Makefile, `scripts/`, `.env*.example`: delegate to `devops`
  (never pushes, deploys or touches real secrets).
- Writing the spec (OpenSpec change: proposal, scenarios, tasks) and its issue before building: delegate to
  `spec-writer`; dev agents execute from the spec.
- Acceptance testing of a finished change (opens `[qa]` issues, never fixes product code): delegate to `qa`. The
  dev -> qa -> devops routing is the `agent-flow` skill; agents cannot call each other, the main session routes.
- Builds, test suites, Compose/health checks, API or browser E2E runs: delegate to `verifier` (read-only).
- The main session plans, decides, and makes cross-package or small edits itself.
- Full lifecycle (spec → implement → verify → review → PR → CI → deploy): `docs/WORKFLOW.md`.
- Anything Stripe (provider, checkout, webhook, refunds, Stripe MCP): delegate to `stripe` (test mode only; payment
  security and LGPD rules live in the agent). Then `qa` + `security`, as for any payment change.

## Token budget (all sessions and agents)

- **Before starting or delegating:** classify with the `triagem-tarefa` skill (level -> model + effort). Each agent's
  frontmatter holds its default; override per call, never by editing the agent.
- **At ~40% context:** follow the `limpar-contexto` skill: checkpoint to `.claude/checkpoint.md`, then the user runs
  `/clear`. After `/clear` (or at session start), if `.claude/checkpoint.md` exists, read it first. Subagents get this
  rule from the `SubagentStart` hook and hand back a `CONTEXTO CHEIO` block; restart them fresh, not via `SendMessage`.

## Monorepo

Yarn 1 workspaces + **Nx** (`nx.json`; no Turborepo). `packages/backend` (NestJS, Prisma, PostgreSQL) and
`packages/frontend` (Next.js, React, Tailwind). Root scripts fan out with `nx run-many`.

## Commands (repo root)

```bash
yarn install
yarn dev | dev:backend | dev:frontend       # backend :3001, frontend :3000
yarn build | type-check | test | test:cov
yarn lint:fix | format                       # see the lint warning below
yarn db:migrate | db:push | db:studio | db:seed
yarn --cwd packages/backend prisma:generate  # after every schema.prisma change
yarn ci:agent <stage>                        # local validation (GitHub Actions may be down): docs/CI_AGENTS.md
```

- **Node must be 22.x** (`engines.node` in the root `package.json`, `.nvmrc`): run `nvm use` first, or root `yarn <script>`
  commands and the `pre-push` hook fail on another major.
- **`yarn lint` rewrites files**: the backend lint script runs eslint with `--fix`. To only check, use
  `yarn --cwd packages/backend lint:check`.
- How to run (host vs Docker, env files): `docs/DEVELOPMENT.md`. Docker/deploy wrappers live in `scripts/`
  (`dev.sh`, `prod.sh`) and the `Makefile`; see `docs/DOCKER.md` and `docs/DEPLOY.md`.

## Guardrails (enforced by `.claude/hooks/guard.js` and `.claude/settings.json`, not by trust)

- Blocked: real `.env*` (read or edit), `yarn.lock`, existing migrations, force push, `specify init`, commit on
  `main`/`develop`, destructive Prisma/Docker resets and prunes, the `ai-task` label. If one is really needed, ask the
  user to run it with `! <command>`. A blocked call is a rule, not an obstacle: change the approach.
- The other hooks (edit reminders, subagent handoff and verdict blocks, the issue queue at session start, capped at 10
  lines) are described in `docs/WORKFLOW.md` and the headers of `.claude/hooks/*.js`.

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
