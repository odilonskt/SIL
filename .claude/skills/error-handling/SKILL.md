---
name: error-handling
description: Lean rules for errors across backend, jobs and frontend - status codes, no leaks, upstream failures, user-facing messages. Used when writing or reviewing error paths.
---

## Backend
- Today `ValidationPipe` is global but there is no global exception filter, so an unmapped error becomes a 500.
  Map errors in one place (a filter or the service's thrown `HttpException`), not with try/catch in each controller.
  Check before adding one; extend an existing mapping if it appears.
- Codes: 400 validation | 401 no/invalid auth | 403 visible but forbidden | 404 missing **or another user's** |
  409 conflict or invalid state transition | 429 throttled | 502/504 upstream failed or slow.
- Prisma: `P2002` -> 409, `P2025` -> 404. Never return the raw Prisma, SQL or upstream message.
- Never leak a stack, token, credential, internal id of another user or an upstream raw body. Log the detail
  server-side with a request id, without secrets or personal data.
- `catch (e: unknown)`: narrow it, never `any`, never an empty catch.

## Upstream (marketplace, channel APIs)
Classify the failure: transient (timeout, 5xx, 429) retries with backoff; permanent (4xx, revoked token) stops.
Store a sanitized `lastError` on the entity and expose a friendly message. Never swallow it silently.

## Jobs
Throw to retry only when transient; on a permanent failure set a failed state with a reason. No partial side effect
without an idempotency key.

## Frontend
`lib/api.ts` turns the status into a typed error; the UI shows a translated message chosen by code, a retry for
network/5xx, and sends to login only on 401. Never print `error.message` from the server raw. Gap today: no
`error.tsx`/`loading.tsx` boundaries; add them per route.

Deeper: `.claude/skills/nestjs-seguranca-solid/references/validacao-erros.md`.
