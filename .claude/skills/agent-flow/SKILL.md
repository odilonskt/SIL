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

## Before the spec (only when the trigger is true)

Each extra agent costs tokens: skip every one whose trigger is false. Run the independent ones in parallel.

| Trigger | Agent | Block |
|---|---|---|
| Work spans several issues, both packages or more than one specialist | `planner` | `PLAN READY` (order, parallel, specialists, human decisions) |
| New or changed domain rule, plan limit, compliance question | `business-rules` | `RULES VERDICT` (owns `docs/BUSINESS_RULES.md`) |
| New module, new channel/marketplace adapter, cross-package seam | `architect` | `ARCH VERDICT` |
| Feature emits events, clicks, conversions or reports (Google/GA4/Search Console) | `metrics` | `METRICS VERDICT` |
| Post copy, locales, campaign or automation flow | `creative` | `CREATIVE READY` |
| Images/video in posts, per-channel media limits, media performance analysis | `media` | `MEDIA VERDICT` |

`GAPS`, `CONFLICT`, `CHANGES` or `BLOCKED` go to `spec-writer` (or the user) before any code. Pass their blocks to
`spec-writer` so the spec carries the rules, the module layout, the tracking plan and the flow. Agents also see each
other's blocks on their own: `.claude/hooks/handoff.js` keeps a per-branch board (`.claude/board/`, local) and gives
every starting agent the last entries, so you relay the block once, not the whole reply.

## Steps

0. **Spec.** Work is built from a spec. If `openspec/changes/<name>/` does not exist yet, delegate to `spec-writer` with
   the issue or the user's words and wait for `SPEC READY` with `validate: ok`. A trivial, obvious change skips this.
1. **Scope.** Read the spec (or the task) and pick the dev agents:
   backend only, frontend only, or both. Work confined to the Telegram/Discord bots or the Telegram, Discord and
   WhatsApp publishers goes to `bots` (same `READY FOR QA` block as `backend`; it counts as the backend side). Both: run `backend` first (route and DTO), then `frontend`, each followed by
   its own QA pass; a cross-package criterion is tested once more at the end, with the real backend running.
2. **Develop.** Delegate to the dev agent with the change name, its tasks and the rules it must keep; it ticks the
   tasks in `tasks.md` as it goes. The spec scenarios are the acceptance criteria. Wait for
   its `READY FOR QA` block. No block means it is not done: send it back. If the change touches `schema.prisma`,
   run `migrations` first (`MIGRATION VERDICT: SAFE`) and give its migration names and deploy order to `backend`.
3. **QA.** Delegate to `qa` with the criteria and the dev block. Read `QA VERDICT`.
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
