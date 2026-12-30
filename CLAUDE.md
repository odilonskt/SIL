# CLAUDE.md

@AGENTS.md

## What this is

**SIL**: affiliate marketing automation SaaS (not a feedback app, despite the repo name). It never promises sales or
commissions. Rules and v1 scope: `docs/BUSINESS_RULES.md`; backlog: `docs/MVP_BACKLOG.md` (`mvp` first).
Never build spam, fake accounts, CAPTCHA/rate-limit bypass, click fraud or fake reviews. Owner-approved unofficial
paths: WhatsApp groups via Baileys, group monitoring and offer page scanning, each with declared risk, per-user opt-in
and rate limits (BR-MON-006); otherwise official APIs. Never copy a competitor's text, brand, images, prices or
testimonials; every claim on our pages is true or labeled "Exemplo".

## Rules that always apply

- Every route is authenticated and throttled; opting out skips **both** throttler names.
- `where: { userId }` on owned data; never trust an ID or role from the client.
- Secrets are hashed or encrypted; compare with `shared/crypto/timing-safe-equal.ts`.
- Env vars go in `packages/backend/src/config/env.schema.ts`; plan limits go through `PlanAccessService`.
- Product behavior changes: check the `BR-` rule in `docs/business-rules/` first; never change commercial values or
  settle an open question without the owner.

## Commands

- Node 24.x, or every root `yarn` script and the pre-push hook fail.
- `yarn lint` **rewrites** backend files; to check only: `yarn --cwd packages/backend lint:check`. Lint inside each
  package (ESLint 8 backend, 9 frontend). Never `yarn format` at the root (rewrites the frontend).
- One spec: `yarn --cwd packages/<pkg> test --testPathPatterns=<regex>`; a `-t` matching nothing exits 0.

## Working here

- `graphify explain|query|path` if installed, else grep. Docs index `docs/README.md` (skip `docs/archive/`). Specs are
  OpenSpec; never `specify init`.
- Non-trivial change (>3 files, auth, payments, AI, schema, deploy): `tech-lead` first. `security` never fixes its own
  audit. `ui-auditor` before a frontend PR. At ~40% context: skill `limpar-contexto` (and read `.claude/checkpoint.md`).
- Hooks block real `.env*`, `yarn.lock`, existing migrations, force push and commits on `main`/`develop`: change the
  approach, don't work around. Conventional Commits; PR body uses `Refs #N`, "Verificado" / "Não verificado".
