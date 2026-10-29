---
name: security-checklist
description: One-page security checklist across backend and frontend - authz, input, secrets, outbound URLs, webhooks, client safety. Used by dev, review and security agents.
---

- **Authz:** routes authenticated by default; `@Public()` is a deliberate exception. Role and ownership are checked on
  the server: `where: { id, userId }`; another user's resource -> 404.
- **Input:** DTO with whitelist; ids validated; never take `userId`, role, plan, price or status from the client.
- **Secrets:** env vars declared in `env.schema.ts`; third-party credentials encrypted at rest; compare secrets with
  `shared/crypto/timing-safe-equal.ts`; never logged, returned or placed in a URL.
- **Outbound URLs from users (SSRF):** https only; resolve DNS and block loopback, private, link-local and cloud
  metadata ranges; do not follow redirects into them; cap size and time.
- **Webhooks:** verify the signature before parsing; idempotent; reject stale timestamps where the platform sends one.
- **Writes:** every update/delete has target and owner in `where`; in Prisma `undefined` in a `where` is dropped,
  so assert the owner is defined.
- **Abuse:** no click fraud: bots are not counted, the redirect route is throttled; no CAPTCHA/rate-limit bypass.
- **Frontend:** no untrusted `dangerouslySetInnerHTML`; no secrets in `NEXT_PUBLIC_*`; no authorization in the UI.
- **Logs and errors:** no personal data, tokens or stacks in responses or logs.
- **Dependencies:** a new package needs a reason; no install scripts from unknown sources.

Deeper: `.claude/skills/nestjs-seguranca-solid/references/hardening.md` and `analise-falhas.md`.
