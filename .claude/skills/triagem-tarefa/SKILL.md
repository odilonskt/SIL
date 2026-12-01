---
name: triagem-tarefa
disable-model-invocation: true
description: Classify a task by level (econômico, padrão, profundo) and pick the model and effort before starting or delegating, to save tokens without lowering quality where it matters. Use at the start of any task, before spawning a subagent, when a task failed twice, or when the user says "nível da tarefa", "qual modelo", "qual effort", "triagem".
---

Same three modes as `AGENTS.md`; this adds the model and effort to each. Pick the lowest level that is still safe,
state it in one line, and go.

| Nível | When | Model | Effort | Agents |
| --- | --- | --- | --- | --- |
| **econômico** | Typo, text, doc, 1-2 files, read-only runs, checks | `haiku` | `low` | `verifier`, `revisor`, `ambiente` |
| **padrão** | Feature or bug in one package, spec writing, QA, CI/compose | `sonnet` | `medium` | `backend`, `frontend`, `devops`, `qa`, `spec-writer`, `reviewer`, `pr-writer`, `filas`, `nextjs`, `automacoes`, `seo`, `seguranca`, `ia`, `email`, `ux`, `ui` |
| **profundo** | Auth/session, payments, keys/secrets, personal data (LGPD), migrations, channels, multi-package | `sonnet` | `high` | `stripe`, `security`, `seguranca`, `privacidade`, `ia`, `migrations`, `canais`, `reviewer` + `security` |

Output, one line before the work: `nível: padrão | modelo: sonnet | effort: medium | porque: <5 palavras>`.

## Rules
- **Risk wins over size.** One-line change in payments, auth or personal data is `profundo`. Never lower the level
  of those areas to save tokens.
- **Escalate on failure.** Same step failed twice: go up one level (econômico -> padrão -> profundo), or `opus` at
  `high` for `profundo`. Never retry the same level a third time.
- **`xhigh`/`max` and `opus` only when the user asks** or after a `profundo` failure; they are the costliest.
- **Planning vs doing:** decide and plan at the level of the task's risk; delegate the mechanical part (greps,
  runs, renames) down to `econômico`.
- **Apply it:** each agent's frontmatter in `.claude/agents/` holds the default `model` and `effort` for its usual
  level. When the task's level differs, override per call (`model` on the Agent tool; ask for the `effort`), don't
  edit the agent file.
- Unsure between two levels: take the lower one and escalate on the first failure; don't ask the user.
- Task grows (new package, new risk area): re-triage, tell the user in one line.
