---
name: backend-scalability
description: Lean checklist for backend code that must scale - pagination, queries, indexes, multi-instance safety, queues, outbound calls, cache. Used when writing or reviewing NestJS/Prisma code.
---

Measure before optimizing (`docs/PERFORMANCE.md`); these are the defaults to avoid the known traps.

## Queries
- Every list is paginated; page size capped on the server; stable order with an id tiebreak. Cursor for tables that grow.
- `select` only what the response needs; no N+1 (one `findMany` with `in`, or `include`); no unbounded `findMany`.
- Each `where`/`orderBy` used by a list has an index, composite starting with `userId` for user data. A new filter is
  a new index decision, in the same migration.
- Bulk writes: `createMany`/`updateMany` in chunks, short transactions, no network call inside a transaction.

## Many instances
- No state in memory and no per-instance cron: shared state in Redis/DB; scheduled work through BullMQ with a unique
  `jobId` (the throttler already uses Redis).
- Anything that must run once uses a DB constraint or lock, not an `if` read-then-write.

## Queues (BullMQ)
- Idempotent jobs with an idempotency key; revalidate permission, plan and state when the job runs.
- Bounded concurrency; `attempts` with exponential backoff; failed jobs keep a reason that is visible to the user.
- Rate-limit per channel so one channel's 429 does not stall the others.

## Outbound calls (marketplaces, channels)
- Always a timeout (`AbortSignal.timeout`) and a response size cap. Retry only safe/idempotent calls, with backoff
  and jitter, honoring `Retry-After` on 429.

## Cache (Redis, `docs/REDIS_MODELING.md`)
Key `domain:entity:id`, always a TTL, invalidate on write, never user data under a shared key.

Deeper: `.claude/skills/nestjs-seguranca-solid/references/filas-jobs.md` and `dados-prisma.md`.
