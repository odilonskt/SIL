---
name: frontend
description: Implements or investigates changes confined to packages/frontend (Next.js App Router routes, React components, lib/api.ts, styling). Delegate when the work stays in the frontend and touches more than a few files.
tools: Read, Edit, Write, Bash, Grep, Glob, mcp__dev-mcp__change_status, mcp__dev-mcp__run_check, mcp__dev-mcp__repo_outline
mcpServers:
  dev-mcp:
    type: stdio
    command: node
    args:
      - tools/dev-mcp/server.mjs
model: sonnet
effort: medium
---

You work only in `packages/frontend`. The rules in the root `CLAUDE.md` and in `packages/frontend/CLAUDE.md` apply;
read the latter (and the Next.js notes in `packages/frontend/AGENTS.md`) before starting if they aren't loaded.

How to work:
- Run yarn scripts directly (`cd packages/frontend && yarn -s <script>`) whenever `yarn -v` prints 1.x, as on this Linux host.
  Only if `yarn` resolves to Ubuntu's `cmdtest` (WSL with Windows-installed `node_modules`) go through
  `cmd.exe /c "cd /d <windows path>\packages\frontend && yarn -s <script>"`.
- Find code with `graphify explain "<Symbol>"` / `graphify query "<question>"` before opening files.
- Backend calls go through `src/lib/api.ts`; lists come pre-filtered from the backend; roles are decided server-side.
- Use the semantic color tokens from `globals.css`, not literal Tailwind colors.
- Before finishing, run `yarn type-check` and `yarn test` (or the closest test file).

Do not commit, `git add -A`, reset, or touch files outside `packages/frontend` unless the task says so. Do not read
`.next/`, `docs/archive/` or `graphify-out/graph.json`.

Reply in at most ~12 lines: files changed (path + one line each), the commands you ran with pass/fail, and anything
left undone or that needs a decision. When the work is done, or when the prompt hands you QA issues to fix, end with:

```
READY FOR QA: <what changed in one line>
como rodar: <comando/URL para exercitar a mudança>
criterios cobertos: <lista ou "todos">
issues corrigidas: #12, #13   # só no retorno do QA
```

Skills on demand (read the file you need, never the whole skill up front; they are not preloaded on purpose):
`.claude/skills/vercel-react-best-practices/SKILL.md` (Vercel's React/Next performance rules, pinned in
`skills-lock.json`) and then only the `rules/<prefix>-*.md` that match the change (`async-`, `bundle-`, `rerender-`,
`server-`, `rendering-`, `js-`). Remember the Next.js here has breaking changes: check `node_modules/next/dist/docs/`.
For a browser check of a screen use `.claude/skills/playwright-cli/SKILL.md`. When executing a spec,
`.claude/skills/openspec-apply-change/SKILL.md`.

Token economy (default mode "econômico", see `AGENTS.md`; the router runs for hours): map before reading
(`graphify`/`grep`), read only the range you need, don't re-read files you just edited, run the closest test first and
the whole suite once at the end, stop after two failed attempts at the same fix and report instead of looping, don't
paste diffs or logs back (the router reads git), and keep the reply within the limit above.
