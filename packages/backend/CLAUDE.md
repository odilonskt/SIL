# Backend (NestJS + Prisma + PostgreSQL)

Loaded when working in `packages/backend`. Repo-wide rules are in the root `CLAUDE.md`. Look symbols up with
`graphify explain "<Symbol>"` before opening files.

## Commands (`cd packages/backend`)

```bash
yarn dev                                   # nest start --watch (:3001)
yarn type-check                            # tsc --noEmit
yarn test                                  # unit tests (Jest, rootDir = src)
yarn test --testPathPattern=<name>         # one spec file
yarn test -- -t "<test name>"              # one test case
yarn test:e2e                              # jest --config ./test/jest-e2e.json (test/ is E2E only)
yarn prisma:generate                       # re-run after every schema.prisma change
```

`yarn lint` here runs eslint with `--fix` and **rewrites files**. To only check: `yarn lint:check`.
Specs (`*.spec.ts`) live next to the code they test, not in `test/`.

## Modules (`src/modules/`)

One directory per bounded concern: `auth`, `users`, `products`, `categories`, `marketplace`, `affiliate-links`,
`campaigns`, `content`, `automation`, `api-keys`, `analytics`, `payments`, plan logic, `support`, `legal`,
`notifications`, `telegram-bot`, `discord-bot`, `social-connections`, `feedback`, `activity`, `health`, and `shared`
(cross-cutting: `prisma`, `mail`, `crypto`, `plan-access`). Feature modules follow `*.module.ts`, `*.controller.ts`,
`*.service.ts`, `dto/`, sometimes `guards/`, `interfaces/`, `entities/`. Don't leak business logic across modules:
extend an existing service instead of reimplementing its rules.

## Global setup (`app.module.ts`)

- `JwtAuthGuard` and `ThrottlerGuard` are global `APP_GUARD`s: every route is authenticated and rate-limited. Opt out
  with `@Public()` (`auth/decorators/public.decorator.ts`) and `@SkipThrottle({ default: true, 'api-key': true })`
  (both throttler names; skipping one still leaves the route limited by the other, see comments in `app.module.ts`).
- `AllExceptionsFilter` (`shared/errors/`) is the single global `APP_FILTER`: `HttpException` untouched, Prisma
  `P2002`/`P2003` -> 409 and `P2025` -> 404, anything else -> generic 500 (detail only in the log, id in `X-Request-Id`).
  Throw `HttpException`s from services; don't add `try/catch` in controllers to translate errors.
- Throttlers: `default` (120/min per IP, global) and `api-key` (60/min, public API-key surface). Effective ceiling is
  the lower of the two. Storage is Redis (`ThrottlerStorageRedisService`), shared across instances.
- Public API-key surface: `api-keys/guards/api-key.guard.ts` (`X-API-Key` header only, sets `request.apiKeyUserId`),
  `ApiKeyThrottlerGuard`, `ApiKeyAuditInterceptor`; example controller `products/public-products.controller.ts`.

## Domain notes

- **Auth**: JWT, Google/Microsoft/Facebook OAuth strategies, local email/password, TOTP 2FA (`two-factor.service.ts`).
  RBAC via `RolesGuard` + `@Roles()`; roles are always checked server-side.
- **Marketplace**: `MarketplaceProvider` interface (`generateAffiliateLink`, `validateProductUrl`), one adapter per
  marketplace in `providers/`, resolved by `marketplace-provider.registry.ts`; many Awin retailers go through
  `awin-generic.provider.ts`. To add one, implement the interface and register it; never special-case a marketplace
  in `AffiliateLinksModule` or `ProductsModule`.
- **Automation**: `automation-pipeline.service.ts` orchestrates; one publisher per channel in `publishers/` behind
  `social-publisher.interface.ts` and `publisher-registry.service.ts`; BullMQ dispatch in `queue/`. Jobs must be
  idempotent (BullMQ retries). `guards/plan-feature.guard.ts` gates by plan.
- **Shared**: `shared/prisma/prisma.service.ts` is the only Prisma client. `shared/plan-access/plan-access.service.ts`
  centralizes plan limits (`assertUserActive`, `hasApiAccess`): route plan-gated logic through it.
  `shared/crypto/credential-crypto.service.ts` encrypts stored third-party credentials;
  `shared/crypto/timing-safe-equal.ts` for constant-time secret comparison.
- **Database**: `prisma/schema.prisma`; migrations in `prisma/migrations/` (`yarn db:migrate` from the repo root).
- **Config**: every env var must be declared in the Zod schema `src/config/env.schema.ts` (validated at startup);
  see `docs/ENVIRONMENT_VARIABLES.md` and `.env.example`.
