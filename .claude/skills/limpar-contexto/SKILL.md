---
name: limpar-contexto
disable-model-invocation: true
description: Clear context to save tokens. Use when context reaches ~40% of the window, when output quality drops or answers get slower, when switching to an unrelated task, or when the user says "limpar contexto", "clear", "contexto cheio", "economizar tokens". Writes a short checkpoint, then the context is cleared and work resumes from the checkpoint.
---

Context is paid on every call. At ~40% stop adding to it: hand off, don't push on.

## When it triggers
- **Main session:** `/context` (or the status line) shows >= 40%. Check it after each finished step, not mid-edit.
- **Subagents** have no gauge. Use the proxy: ~25 tool calls, ~12 files read, or 3 large outputs. When in doubt, stop.
- Never trigger mid-edit or with the tree half-changed: finish or revert the current edit first.

## Steps
1. **Checkpoint**, at most 15 lines, in this order: goal; done (paths); next step (the first command to run); open
   decisions; traps found (things that cost time). Facts only, no logs, no code dumps, no secrets or `.env` values.
2. **Persist it** (main session): write `.claude/checkpoint.md` (git-ignored), replacing any older one.
3. **Clear:**
   - *Main session:* tell the user to type `/clear` (`/compact <focus>` if they want to keep a summary). You can't run
     it yourself. After `/clear`, read `.claude/checkpoint.md` first and continue from "next step".
   - *Subagent:* stop and reply with the checkpoint under `CONTEXTO CHEIO`. The router starts a **new** agent with the
     checkpoint as the prompt. Don't continue the same agent with `SendMessage`: that keeps the full context.
4. Don't re-read what the checkpoint already says; read only the files of the next step.

```
CONTEXTO CHEIO
objetivo: <1 linha>
feito: <paths>
proximo: <primeiro passo>
decisoes abertas: <lista ou "nenhuma">
armadilhas: <lista ou "nenhuma">
```

Delete `.claude/checkpoint.md` when the task is finished.
