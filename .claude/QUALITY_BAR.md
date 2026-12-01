# Quality bar (agents read the sections they need, on demand)

One bar for backend, frontend, devops, qa and review. A change that lowers it (new `any`, `@ts-ignore`, skipped test,
weaker limit, business rule moved to the client) is a finding, not a shortcut. Root and package `CLAUDE.md` win on conflict.

## Where the rules live
- **All business rules are in the backend** (owning module's service). The frontend only shows state and sends intent:
  no price, limit, plan, role or eligibility is computed or trusted there. Plan limits go through `PlanAccessService`.
- **Types at every boundary.** TypeScript strict, no `any` (use `unknown` + a guard). Backend input = DTO with
  class-validator, unknown fields rejected; config = Zod in `env.schema.ts`; responses = explicit types. Frontend: types
  of API data come from one place (`lib/api.ts`), parsed not cast. Enums and tiers are closed unions, handled
  exhaustively (`never` check).

## Security, tokens and rate limit
- Short-lived access token; anything longer-lived is rotating and revocable (reuse detection). Session cookie `httpOnly`,
  `secure`, `sameSite`. API keys and one-time tokens: random, hashed at rest, compared with `timing-safe-equal`, scoped,
  expiring, revocable, never logged. Secrets only in the secret store, never in repo, image, URL or log.
- Rate limit by the right key: IP for anonymous, user or API key for authenticated, plus a tighter `@Throttle` on login,
  password reset, 2FA, checkout, AI and anything that sends messages. Redis-backed so it holds across instances, fail
  closed on sending paths. Lockout and backoff on repeated failures. Cap cost-bearing work per user and per plan
  (AI, sends, previews) and keep a global ceiling.
- Idempotency for anything that charges, sends or retries (idempotency key, dedupe by job id). Webhooks: verify the
  signature, replay window, process once.
- Ownership on every query (`where: { userId }`), never trust an id, role or price from the client. Validate and
  allow-list user-supplied URLs (SSRF), sanitize output, no PII or secrets in logs. Least privilege everywhere.

## Validation and scope (validate at every boundary, then check the scope)
- **Shape:** type, format, size, range and allowed values for every field; unknown fields rejected; arrays and strings
  with a max length; the same rule on the client (for fast feedback) and on the server (the one that counts).
- **Who:** the caller is authenticated, the resource belongs to them (`where: { userId }`), the role allows the action;
  an id from the client is a hint, never proof. Tokens and API keys carry the narrowest scope that does the job.
- **What:** allow-list the fields a caller may set (no mass assignment of `role`, `planId`, `userId`, price or status);
  allowed state transitions only; derived values (price, discount, limits) are computed on the server.
- **How much:** limits per plan and per user (items, groups, sends, AI calls, file size), checked before the work starts.
- **Where:** user-supplied URLs and redirects checked against an allow-list (no private ranges, no metadata IPs).
- **How long:** expiry on tokens, links, drafts and uploads; revoke on logout, password change and plan downgrade.
- A rejected input returns a stable code and a safe pt-BR message that says how to fix it, and is covered by a test.
- Scope of the **change** itself: do exactly what the task and its criteria say; extra ideas become a note for a new issue.

## Scalability and performance
- No N+1, no unbounded list: paginate with a max page size, index what you filter or sort by, select only needed fields.
- Slow or external work goes to a queue (idempotent jobs, retry with backoff, dead-letter), never inside the request.
- Cache with an explicit key and expiry; invalidate on write. Stateless services (the second instance must work).
- Frontend: server components by default, small client bundles, lazy-load heavy parts, images sized and lazy, no
  waterfall of requests. Budget: LCP < 2.5 s, INP < 200 ms, CLS < 0.1 on slow mobile.

## User experience (the user must understand the product and have an easier life)
- Every screen answers: what is this, what do I do next, what happened. First use guides (short steps, empty states with
  a clear next action, examples), jargon-free pt-BR (and the other 6 languages), the main action is obvious.
- Explain the why at the moment of need: inline help, tooltips, "what happens if I click", cost and limit shown before
  hitting them, plan limits with an upgrade path instead of a dead end.
- Feedback for every action: loading (skeleton shaped like the content), success, and an error that says what to do.
  Confirm destructive actions and offer undo; keep drafts; never lose typed data.
- Fluidity: no layout jump, optimistic updates where safe, no blocking spinners for background work, instant response
  to input, smooth transitions that respect `prefers-reduced-motion`.

## AI cost (every call to a model is money; applies to the product, #275 and #686)
- Use the smallest model that does the job (classify, extract, rewrite: small; long reasoning: large); one fixed model for
  everything is a finding. Set `max_tokens` per feature and trim the input to what the answer needs.
- Cache before calling: identical request (same product, template and language) returns the stored result; use the provider
  prompt caching for the long fixed prefix (instructions, catalog of facts) and keep the variable part last.
- Count and cap: usage recorded per user and feature, a monthly quota per plan (`PlanAccessService`), a global ceiling
  (`AI_COST_CEILING_CENTS`), and a clear message with the upgrade path when the quota ends. Fail closed on the cost ceiling.
- Run slow or bulk generation in a queue with a retry limit; never loop on a failed or empty answer. Stream long answers so
  the user can stop early.

## Accessibility (WCAG 2.2 AA)
- Real elements (button, a, label, h1-h6, landmarks), full keyboard use with visible focus and logical order, no keyboard
  trap, accessible names, form errors tied to fields and announced (`aria-live`), contrast 4.5:1, never color alone,
  alt text, captions, targets >= 24 px, reduced motion, text resizes to 200%, RTL works.

## Clean code, organization, explanation
- Small functions with one reason to change; names say intent; no dead code, copy-paste or magic numbers (named constants,
  config). Extend the existing module before creating one; follow the surrounding layers (controller, service, DTO,
  Prisma). Prefer deleting code to adding it.
- Comments explain the **why** the code cannot show (a rule, a limit, a trade-off); public behavior lives in docs
  (`docs/`, business rule `BR-` id, Swagger), updated in the same change. A shortcut gets `shortcut: <limit, when to upgrade>`.
- Errors are handled where they can be acted on; no swallowed exceptions; messages for users are pt-BR and safe.
- Tests prove behavior: the rule, the edge, the failure path, the permission denied. A bug fix starts with a failing test.

## Delivery (devops)
- Reproducible and reversible: pinned versions, immutable image tags, migrations before the app, rollback path written
  and tried. CI = local commands; check-only lint. Least-privilege roles (OIDC, no static keys). Observability: health
  checks, structured logs with request id, alarms on errors and saturation. No real secret or production data in CI.
