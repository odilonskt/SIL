# Backend (NestJS + Prisma + PostgreSQL)

Loaded when working in `packages/backend`. Repo-wide rules are in the root `CLAUDE.md`.

## Commands (`cd packages/backend`)

```bash
yarn dev                                   # nest start --watch (:3001)
yarn type-check                            # tsc --noEmit
yarn test                                  # unit tests (Jest, rootDir = src)
yarn test --testPathPattern=<name>         # one spec file (Jest 29: singular flag; the plural one is ignored and runs everything)
yarn test --testPathPattern=<name> -t "<title>"  # one describe/it by title (no match = exit 0, all skipped)
yarn test:e2e                              # jest --config ./test/jest-e2e.json (test/ is E2E only)
yarn prisma:generate                       # re-run after every schema.prisma change
```

Use `yarn lint:check` (never `yarn lint`: it runs `--fix`, see the root `CLAUDE.md`).
Specs (`*.spec.ts`) live next to the code they test, not in `test/`.

## Modules (`src/modules/`)

One directory per bounded concern: `auth`, `users`, `products`, `categories`, `marketplace`, `affiliate-links`,
`campaigns`, `content`, `composer`, `channel-lists`, `coupons`, `referrals`, `automation`, `api-keys`, `analytics`,
`payments`, plan logic, `support`, `legal`, `data-retention`, `notifications`, `telegram-bot`, `discord-bot`,
`social-connections`, `feedback`, `activity`, `health`, and `shared`
(cross-cutting: `prisma`, `mail`, `crypto`, `plan-access`). Feature modules follow `*.module.ts`, `*.controller.ts`,
`*.service.ts`, `dto/`, sometimes `guards/`, `interfaces/`, `entities/`. Don't leak business logic across modules:
extend an existing service instead of reimplementing its rules.

## Global setup (`app.module.ts`)

- `JwtAuthGuard` and `ThrottlerGuard` are global `APP_GUARD`s: every route is authenticated and rate-limited. Opt out
  with `@Public()` (`auth/decorators/public.decorator.ts`) and `@SkipThrottle({ default: true, 'api-key': true })`
  (both throttler names; skipping one still leaves the route limited by the other, see comments in `app.module.ts`).
- `GlobalExceptionFilter` (`shared/filters/global-exception.filter.ts`, `APP_FILTER`) is the only place that turns
  Prisma errors into HTTP: `P2002` -> 409, `P2003` -> 400, `P2025` -> 404 (fixed pt-BR message), any `HttpException`
  untouched, everything else -> 500 generic. Services don't need `try/catch` for these; to give a domain-specific
  message, throw the `HttpException` yourself. The error detail goes to the server log (with a request id) only.
- Throttlers: `default` (120/min per IP, global) and `api-key` (60/min, public API-key surface). Effective ceiling is
  the lower of the two. Storage is Redis (`ThrottlerStorageRedisService`), shared across instances.
- Public API-key surface: `api-keys/guards/api-key.guard.ts` (`X-API-Key` header only, sets `request.apiKeyUserId`),
  `ApiKeyThrottlerGuard`, `ApiKeyAuditInterceptor`; example controller `products/public-products.controller.ts`.

## Domain notes

- **Auth**: JWT, Google-only OAuth strategy, local email/password, TOTP 2FA (`two-factor.service.ts`).
  RBAC via `RolesGuard` + `@Roles()`; roles are always checked server-side.
- **Marketplace**: `MarketplaceProvider` interface (`generateAffiliateLink`, `validateProductUrl`), one adapter per
  marketplace in `providers/`, resolved by `marketplace-provider.registry.ts`; many Awin retailers go through
  `awin-generic.provider.ts`. To add one, implement the interface and register it; never special-case a marketplace
  in `AffiliateLinksModule` or `ProductsModule`.
- **Automation**: `automation-pipeline.service.ts` orchestrates; one publisher per channel in `publishers/` behind
  `social-publisher.interface.ts` and `publisher-registry.service.ts`; BullMQ dispatch in `queue/`. Jobs must be
  idempotent (BullMQ retries). `guards/plan-feature.guard.ts` gates by plan.
- **WhatsApp**: no unofficial automation (whatsapp-web.js, venom, WPPConnect, WAHA, Whapi): official Cloud API
  or the assisted mode only (`WHATSAPP_ASSISTED`, `wa.me` deep link); limits in `docs/WHATSAPP_LIMITES.md`. **The only
  owner-approved exception is module `modules/zapi/`:** Baileys (QR Code) for groups (`WHATSAPP_ZAPI`), one session per
  user, encrypted in Redis (DDD layers: `domain`,
  `application`, `infrastructure`, `presentation`), routes only under `/zapi`, opt-in risk term, bot admin + admins-only
  group verified from the Baileys group metadata (never declared by the client), anti-ban limits; see `docs/ZAPI_WHATSAPP_GRUPOS.md`. Owner-approved since 2026-11-18: monitoring WhatsApp groups
  and page scanning for offers (`modules/offer-monitor/`, change `add-offer-monitor`), always behind the same anti-ban limits; the
  monitor never fetches store product pages (BR-MON-006; its data comes from the official provider APIs) and stops at the first CAPTCHA or block.
  Only the preview of a link the user pasted reads the product page (`marketplace/product-page-scanner.service.ts`): allowed store domains only,
  after the official API, via the shared polite fetch `shared/http/polite-fetch.ts`.
- **Shared**: `shared/prisma/prisma.service.ts` is the only Prisma client. `shared/plan-access/plan-access.service.ts`
  centralizes plan limits (`assertUserActive`, `hasApiAccess`): route plan-gated logic through it.
  `shared/crypto/credential-crypto.service.ts` encrypts stored third-party credentials;
  `shared/crypto/timing-safe-equal.ts` for constant-time secret comparison.
- **Database**: `prisma/schema.prisma`; migrations in `prisma/migrations/` (`yarn db:migrate` from the repo root).
- **Config**: every env var must be declared in the Zod schema `src/config/env.schema.ts` (validated at startup);
  see `docs/ENVIRONMENT_VARIABLES.md` and `.env.example`.
