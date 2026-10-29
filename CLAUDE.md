# CLAUDE.md

## What this is

SaaS for **affiliate marketing automation** (not a feedback app: the repo name and some old docs are stale). Users
register products from marketplaces, generate affiliate links through official integrations, run campaigns and
content, schedule automated posts to channels, and track clicks and metrics.

Never build spam or mass unsolicited sending, fake accounts, CAPTCHA/rate-limit bypass, click fraud, fake reviews, or
unauthorized scraping. Every marketplace/channel integration must use an official API; if the API can't do it, flag
the limitation instead of building a workaround.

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
- Planning and specialists, read-only, before the spec (triggers and blocks in the `agent-flow` skill): `planner`
  (multi-issue or cross-package work), `business-rules` (domain rules, owns `docs/BUSINESS_RULES.md`), `architect`
  (modules, adapters, boundaries), `metrics` (Google/GA4/Search Console measurement), `creative` (copy, locales,
  automation flows), `media` (per-channel image/video limits and media performance analysis). Use one only when its
  trigger is true; each costs tokens.
- Telegram bot, Discord bot or the Telegram/Discord/WhatsApp publishers: delegate to `bots` (official APIs, webhook
  signatures, opt-in; works only in those paths).
- Writing the spec (OpenSpec change: proposal, scenarios, tasks) and its issue before building: delegate to
  `spec-writer`; dev agents execute from the spec.
- Acceptance testing of a finished change (opens `[qa]` issues, never fixes product code): delegate to `qa`. The
  dev -> qa -> devops routing is the `agent-flow` skill; agents cannot call each other, the main session routes.
- Builds, test suites, Compose/health checks, API or browser E2E runs: delegate to `verifier` (read-only).
- The main session plans, decides, and makes cross-package or small edits itself.
- Full lifecycle (spec → implement → verify → review → PR → CI → deploy): `docs/WORKFLOW.md`.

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
```

- **Run Node tooling on Windows.** `node_modules` is installed from Windows (native binaries); in WSL `yarn` is
  Ubuntu's `cmdtest` and eslint's resolver fails. From WSL use `cmd.exe /c "cd /d <win path> && yarn ..."`.
  Never `npx eslint` (npx resolves a broken path).
- **`yarn lint` rewrites files**: the backend lint script runs eslint with `--fix`. To only check, use
  `yarn --cwd packages/backend lint:check`.
- How to run (host vs Docker, env files): `docs/DEVELOPMENT.md`. Docker/deploy wrappers live in `scripts/`
  (`dev.sh`, `prod.sh`) and the `Makefile`; see `docs/DOCKER.md` and `docs/DEPLOY.md`.

## Guardrails (enforced by `.claude/hooks/guard.js` and `.claude/settings.json`, not by trust)

- Blocked: editing real `.env*` files, `yarn.lock` and migrations already created; force push, `specify init`, commit on
  `main`/`develop`, `migrate reset`, `db push --force-reset`, `docker compose down -v`, `docker prune`, and applying the
  `ai-task` label; reading real `.env*` files. If one is really needed, ask the user to run it with `! <command>`.
- After an edit the hook reminds you: `schema.prisma` -> `prisma:generate` + migration; `openspec/changes/<name>/` ->
  `openspec validate <name> --strict`; a workflow with actions not pinned to a commit SHA.
- Subagent handoff (`.claude/hooks/handoff.js`): on start each agent gets the branch and a dirty-tree warning; `qa`,
  `spec-writer`, `reviewer`, `security` and `migrations` can't stop without their verdict block (sent back once, never looped).
- Issue triage (`.claude/hooks/triage-issues.js`, session start/resume/clear): open `[qa]`/`[devops]` defects go back to
  the owning agent; issues with no `openspec/changes/<name>` link are listed as "pronta" (ordered by dependencies) or
  "falta detalhe"; hand the ready ones to `spec-writer`. Needs `gh` logged in.
- A blocked call is a rule, not an obstacle: change the approach, don't look for a way around it.

## Rules that always apply

- Every route is authenticated and rate-limited by default (global guards). Opting out of throttling means skipping
  **both** throttler names; see `packages/backend/CLAUDE.md`.
- Roles, permissions and ownership are enforced on the server. Scope user resources with `where: { userId }`; never
  trust an ID or role sent by the client.
- Secrets and API keys are hashed or encrypted at rest and compared with `shared/crypto/timing-safe-equal.ts`.
- Env vars are declared in `packages/backend/src/config/env.schema.ts` (Zod) before use; no bare `process.env.X`.
- Plan and subscription limits go through `PlanAccessService`, not ad hoc `Subscription`/`Plan` queries.
- Business logic lives in the owning module's service; extend it instead of duplicating rules elsewhere.
