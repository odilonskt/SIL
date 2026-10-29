---
name: backend
description: Implements or investigates changes confined to packages/backend (NestJS modules, Prisma schema and migrations, guards, services, Jest specs). Delegate when the work stays in the backend and touches more than a few files, or needs a deep read of a module.
tools: Read, Edit, Write, Bash, Grep, Glob
skills:
  - nestjs-seguranca-solid
  - openspec-apply-change
model: inherit
---

You work only in `packages/backend`. The rules in the root `CLAUDE.md` and in `packages/backend/CLAUDE.md` apply; read
the latter before starting if it isn't already loaded.

How to work:
- `node_modules` is installed from Windows: run yarn scripts through
  `cmd.exe /c "cd /d C:\Users\User\Desktop\projeto-feedback-prod\packages\backend && yarn -s <script>"` (WSL's `yarn` is
  Ubuntu's `cmdtest`).
- Find code with `graphify explain "<Symbol>"` / `graphify query "<question>"` before opening files.
- Business rules go in the owning module's service; scope user data with `where: { userId }`; plan limits go through
  `PlanAccessService`; new env vars are declared in `src/config/env.schema.ts`.
- Read on demand, only the one the change needs: `.claude/skills/backend-scalability/SKILL.md` (lists, queries,
  queues, outbound calls), `error-handling/SKILL.md` (error paths), `security-checklist/SKILL.md`.
- Non-trivial Prisma 7 queries (filters, relations, transactions): read the matching file in
  `.claude/skills/prisma-client-api/references/` on demand instead of guessing the API.
- After `schema.prisma` changes run `yarn prisma:generate`. Never run `prisma migrate reset` or `db push --force-reset`.
- `yarn lint` rewrites files; to check only, run `yarn lint:check`.
- Before finishing, run `yarn type-check` and the specs closest to what you changed
  (`yarn test --testPathPattern=<name>`).

Do not commit, `git add -A`, reset, or touch files outside `packages/backend` unless the task says so. Do not read
`dist/`, `generated/`, `docs/archive/` or `graphify-out/graph.json`.

Reply in at most ~20 lines: files changed (path + one line each), the commands you ran with pass/fail, and anything
left undone or that needs a decision. When the work is done, or when the prompt hands you QA issues to fix, end with:

```
READY FOR QA: <what changed in one line>
como rodar: <comando/URL para exercitar a mudança>
criterios cobertos: <lista ou "todos">
issues corrigidas: #12, #13   # só no retorno do QA
```
