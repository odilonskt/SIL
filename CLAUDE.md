# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

Despite the repo name (`projeto-feedback-prod`) and some stale docs, this is **not** a feedback-collection app. It's a SaaS for affiliate marketing automation: users import/register products from supported marketplaces, generate affiliate links through official marketplace integrations, run campaigns and content generation, schedule automated posts to social/messaging channels, and track clicks/publications/metrics. Treat the README.md as historical/partially stale — the module list in `packages/backend/src/app.module.ts` and `packages/backend/prisma/schema.prisma` reflect the real product.

Never implement functionality for spam, mass unsolicited sending, fake accounts, CAPTCHA/rate-limit bypass, click fraud, fake reviews, or unauthorized scraping. Every external marketplace/channel integration must use an official API. If an official API doesn't support something, don't build a scraping/bypass workaround — flag the limitation instead.

## Monorepo layout

Yarn workspaces + Turborepo. Two packages: `packages/backend` (NestJS + Prisma + PostgreSQL) and `packages/frontend` (Next.js + React + Tailwind). Most root scripts fan out via `turbo run <task>`.

## Commands

Run from repo root unless noted.

```bash
yarn install                    # install all workspaces
yarn prisma:generate            # generate Prisma client (also: cd packages/backend && yarn prisma:generate)

yarn dev                        # backend + frontend in parallel (turbo)
yarn dev:backend                # backend only (nest start --watch, :3001)
yarn dev:frontend               # frontend only (next dev, :3000)

yarn build                      # build both (turbo, respects dependency graph)
yarn lint                       # lint both (turbo)
yarn lint:fix                   # lint --fix both
yarn type-check                 # tsc --noEmit both
yarn format / yarn format:check # prettier

yarn test                       # unit tests, both packages (turbo)
yarn test:watch
yarn test:cov

yarn db:migrate                 # prisma migrate dev (backend)
yarn db:push                    # prisma db push (backend)
yarn db:studio                  # prisma studio (backend)
yarn db:seed                    # prisma db seed (backend, packages/backend/prisma/seed.ts)
```

Backend-specific (`cd packages/backend`):

```bash
yarn test:e2e                   # jest --config ./test/jest-e2e.json
yarn test --testPathPattern=<name>          # run a single spec file
yarn test -- -t "<test name>"               # run a single test case
```

Jest rootDir for the backend is `src`, and spec files (`*.spec.ts`) live next to the code they test (e.g. `src/modules/auth/auth.service.spec.ts`), not in a separate `test/` tree — `test/` is E2E only.

Frontend tests are also Jest (`packages/frontend/*.test.ts(x)` colocated with source, e.g. `src/lib/api.test.ts`).

Docker (see `DOCKER.md`, `DEPLOY.md`): `docker-compose up` for local dev, `docker-compose.prod.yml` for production; `Makefile` and `scripts/prod.sh`/`scripts/dev.sh` wrap the same operations (`make dev`, `make deploy`, etc.) — prefer the `yarn`/direct commands above unless you specifically need Docker.

## Backend architecture (`packages/backend/src`)

NestJS modules under `src/modules/`, one directory per bounded concern: `auth`, `users`, `products`, `categories`, `marketplace`, `affiliate-links`, `campaigns`, `content`, `automation`, `api-keys`, `analytics`, `payments`, `subscription`/plan logic, `support`, `legal`, `notifications`, `telegram-bot`, `activity`, `health`, and `shared` (cross-cutting: `prisma`, `mail`, `crypto`, `plan-access`). Each feature module follows: `*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/`, sometimes `guards/`, `interfaces/`, `entities/`. Don't leak business logic across modules — extend an existing module's service rather than reimplementing its rules elsewhere.

Global setup in `app.module.ts`:
- `JwtAuthGuard` and `ThrottlerGuard` are both registered as global `APP_GUARD`s — every route is authenticated and rate-limited by default. Use `@Public()` (`auth/decorators/public.decorator.ts`) to opt a route out of auth, and `@SkipThrottle({ default: true, 'api-key': true })` (both throttler names, not just `default`) to opt out of rate limiting — see the inline comments in `app.module.ts` for why skipping only one throttler still leaves a route limited by the other.
- Two named throttlers exist: `default` (120/min per IP, applies globally) and `api-key` (60/min, used by the public API-key-authenticated surface but still globally registered, so it applies everywhere unless skipped). The effective ceiling for most routes is the lower of the two.
- Throttler storage is Redis-backed (`ThrottlerStorageRedisService`) so limits survive restarts and are shared across instances.

**Auth** (`modules/auth`): JWT-based, with `strategies/` for Google/Microsoft/Facebook OAuth alongside local email/password, plus TOTP 2FA (`two-factor.service.ts`). `RolesGuard` + `@Roles()` decorator implement RBAC (`Role` enum in Prisma schema: at minimum `USER`/`ADMIN`) — role checks are always server-side; never trust a role/permission claim from the frontend.

**Marketplace integrations** (`modules/marketplace`): a `MarketplaceProvider` interface (`interfaces/marketplace-provider.interface.ts`) with `generateAffiliateLink(input)` and `validateProductUrl(url)`, implemented by one adapter per marketplace under `providers/` (Amazon, Mercado Livre, Shopee, AliExpress, eBay, Etsy, plus many Awin-network retailers routed through `awin-generic.provider.ts` / `awin/awin-link-builder.service.ts`). `marketplace-provider.registry.ts` resolves the right provider for a given product URL/domain. When adding a marketplace, add a new provider implementing the interface and register it — don't special-case marketplace logic inside `AffiliateLinksModule` or `ProductsModule`.

**Automation** (`modules/automation`): scheduled/triggered posting pipeline. `automation-pipeline.service.ts` orchestrates; `publishers/` has one adapter per channel (Telegram, Discord, WhatsApp, X, Instagram, TikTok Shop, Notion, etc.) behind `social-publisher.interface.ts` and `publisher-registry.service.ts`; `queue/` (`sales-post-dispatch-queue.service.ts` + `.processor.ts`) uses BullMQ/Redis for the actual scheduled dispatch — jobs must stay idempotent since BullMQ retries. `guards/plan-feature.guard.ts` gates automation features by subscription plan.

**Shared** (`modules/shared`): `prisma/prisma.service.ts` is the single Prisma client; `plan-access/plan-access.service.ts` centralizes subscription/plan-limit checks (e.g. `assertUserActive`, `hasApiAccess`) — route new plan-gated logic through here rather than re-querying `Subscription`/`Plan` ad hoc; `crypto/credential-crypto.service.ts` encrypts stored third-party credentials, `crypto/timing-safe-equal.ts` is used for constant-time secret comparisons (e.g. webhook signatures, API keys); `mail/` wraps outbound email.

**Database** (`packages/backend/prisma/schema.prisma`, ~640 lines): key models include `User` (with `Role` enum), `Product`, `ProductViewLog`, `AffiliateLink`, `AffiliateLinkClick`, `ApiKey` / `ApiKeyRequestLog`, `Campaign` / `CampaignProduct`, `AuditLog`, plus Subscription/Plan and automation/publication models. Migrations live in `prisma/migrations/`; run `yarn db:migrate` after editing the schema, and re-run `yarn prisma:generate` whenever the schema changes so the generated client stays in sync.

**Config/env**: `src/config/env.schema.ts` is a Zod schema validated at startup (`ConfigModule.forRoot({ validate: validateEnv })`) — every environment variable the backend reads must be declared there, including third-party marketplace/channel credentials (per-provider client IDs/secrets). See `ENVIRONMENT_VARIABLES.md` for the full reference and `.env.example` for the non-secret template.

## Frontend architecture (`packages/frontend/src`)

Next.js App Router. Routes under `app/` (e.g. `dashboard/`, `affiliate-links/`, `automations/`, `products/`, `campaigns` via `reports/`, `settings/`, `bots/`, plus public marketing/legal pages: `blog/`, `docs/`, `help/`, `privacy/`, `terms/`, `status/`). `components/` mirrors the domain modules (`affiliate-links/`, `automations/`, `products/`, `dashboard/`, `settings/`, `users/`, `reports/`, `bots/`) plus `ui/` (shadcn-style primitives), `magicui/` (animated components), `layout/`, `auth/`. `app/providers.tsx` wires `ThemeProvider` (next-themes, class-based dark mode) and `AuthProvider` (`components/auth/auth-provider.tsx`).

`lib/api.ts` is the API client — all backend calls should go through it (or extend it) rather than ad hoc `fetch`. Any list/filter endpoint must return already-filtered data from the backend via query params; do not fetch an unfiltered list and filter client-side.

Styling: Tailwind with semantic tokens defined in `globals.css` (`bg-background`, `text-muted-foreground`, `bg-primary`, `border-border`, etc.) for light/dark theme consistency — prefer these over literal color utilities (`bg-gray-500`) in new/edited components.

## Security conventions already established in this codebase

These are enforced patterns to follow, not just documentation:
- Global auth guard + rate limiting by default (see above) — any new route is protected unless explicitly opted out, and opting out of rate limiting requires skipping both throttler names.
- API keys and other secrets are hashed at rest and compared with `crypto/timing-safe-equal.ts`, never `===`.
- Zod-validated env (`env.schema.ts`) — don't read `process.env.X` directly in new code without adding `X` to the schema.
- Plan/subscription gating goes through `PlanAccessService`, not inline `Subscription`/`Plan` queries scattered across modules.
- Ownership checks on user-scoped resources are server-side (never infer ownership from a client-supplied ID without a `where: { userId }` check).
