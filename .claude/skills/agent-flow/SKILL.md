---
name: agent-flow
description: Run a change through the agent pipeline - spec-writer -> dev agent (backend and/or frontend) -> qa -> back to the dev agent on FAIL, or on to devops on PASS. Use when the user asks to run the flow, hand a task through the agents, or says "agent-flow" / "fluxo de agentes".
---

You (the main session) are the router: subagents cannot call each other, so every handoff passes through you. Each
agent owns its own reply block (`SPEC READY`, `READY FOR QA`, `QA VERDICT`, `DEVOPS VERDICT`, `REVIEW VERDICT`, `SECURITY VERDICT`, `MIGRATION VERDICT`, defined in `.claude/agents/`); this
skill owns only the routing.

```
                    ┌────────── FAIL: issues #N ──────────┐
                    ▼                                     │
 task ──► spec-writer ──► backend / frontend ──► READY FOR QA ──► qa ─────┤
                                                          │ PASS
                                                          ▼
                                       devops (environment analysis) ──► READY | BLOCKED
```

## Steps

0. **Spec.** Work is built from a spec. If `openspec/changes/<name>/` does not exist yet, delegate to `spec-writer` with
   the issue or the user's words and wait for `SPEC READY` with `validate: ok`. A trivial, obvious change skips this.
1. **Scope.** Read the spec (or the task) and pick the dev agents:
   backend only, frontend only, or both. Both: run `backend` first (route and DTO), then `frontend`, each followed by
   its own QA pass; a cross-package criterion is tested once more at the end, with the real backend running.
2. **Develop.** Delegate to the dev agent with the change name, its tasks and the rules it must keep; it ticks the
   tasks in `tasks.md` as it goes. The spec scenarios are the acceptance criteria. Wait for
   its `READY FOR QA` block. No block means it is not done: send it back. If the change touches `schema.prisma`,
   run `migrations` first (`MIGRATION VERDICT: SAFE`) and give its migration names and deploy order to `backend`.
3. **QA.** Delegate to `qa` with the criteria and the dev block. Read `QA VERDICT`. QA is mandatory for auth/session,
   user-scoped data, credentials and keys, public API, migrations/enums and payments; a change that is only text, style or
   tests goes straight to `verifier`. Retest an open defect by continuing the same agent (`SendMessage`), not a new spawn.
4. **Route.**

   | Verdict | Next |
   |---|---|
   | `FAIL`, destino frontend/backend | Back to that dev agent with the issue numbers and bodies; it returns `issues corrigidas`; then QA again |
   | `FAIL`, destino devops | `devops` fixes the plumbing, then QA again |
   | `PASS` | `devops` runs the environment analysis for the change |

5. **Loop cap.** At most 2 dev-QA rounds per package. A third FAIL: stop, summarize the open issues, and ask the user.
6. **Review.** On `DEVOPS VERDICT: READY`, delegate to `reviewer` with the change name and the base branch. `CHANGES`
   goes back to the dev agent of each finding's `destino` (it counts toward the loop cap), then `reviewer` again. Auth, payments, API keys, channel credentials or secrets: also run `security`
   (`FAIL` goes back the same way).
7. **Close.** `REVIEW VERDICT: APPROVE` (and `SECURITY VERDICT: PASS` when it ran) -> report to the user: what changed, QA coverage, issues opened and closed,
   and what needs a human (secrets, deploy). `BLOCKED` -> devops' issues are the report; do not proceed to PR.

8. **Track.** When the work has an issue, comment each verdict block on it as it happens (`gh issue comment <n>`):
   `SPEC READY`, `READY FOR QA`, `QA VERDICT`, `DEVOPS VERDICT`, `REVIEW VERDICT`, `SECURITY VERDICT`, `MIGRATION VERDICT`. The backlog tracker is the issue titled
   `[tracking] ...`; tick nothing by hand there, its task list follows the issues. Never close an issue: it closes
   with the PR (`Closes #n`).

## Rules for the router

- Pass context, not conclusions: give each agent the criteria and the previous block, not your opinion of the result.
- Run independent work in parallel (backend and devops env changes); keep dev -> QA -> devops strictly sequential.
- Never commit, push, open a PR, deploy or apply the `ai-task` label from this flow; those are the user's call.
- A defect QA found is fixed by the dev agent, not by you and not by QA. Small cross-package seams are the exception
  and are yours (see `docs/WORKFLOW.md`).
- Keep the main context small: relay only verdict blocks and issue numbers between agents.
