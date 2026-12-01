---
name: agent-flow
disable-model-invocation: true
description: Run a change through the agent pipeline - spec-writer -> dev agent (backend and/or frontend) -> qa -> back to the dev agent on FAIL, or on to devops on PASS. Use when the user asks to run the flow, hand a task through the agents, or says "agent-flow" / "fluxo de agentes".
---

You (main session) are the router: subagents can't call each other. Each agent owns its verdict block (`SPEC READY`,
`READY FOR QA`, `QA VERDICT`, `DEVOPS VERDICT`, `REVIEW VERDICT`, `TECH LEAD PLAN`, `SECURITY VERDICT`, `MIGRATION VERDICT`, defined in
`.claude/agents/`); this skill owns only routing.

task -> tech-lead -> spec-writer -> backend/frontend -> qa -(PASS)-> devops env analysis -> reviewer. QA FAIL goes back to the dev agent.

0. **Plan.** Non-trivial task: delegate to `tech-lead` first. It returns `TECH LEAD PLAN` (decision, questions for the owner,
   steps per agent with checkable criteria, gates, risks). `PARAR` or open questions: ask the user before anything else;
   `ADIAR`: tell the user it is post-MVP. Use its steps as the routing below. Conflicting verdicts go back to it.
1. **Spec.** No `openspec/changes/<name>/` yet: delegate to `spec-writer`, wait for `validate: ok`. Trivial change: skip.
2. **Develop.** Pick backend, frontend, `ai` (model calls, prompts, AI quotas) or a mix (`canais` instead of `backend` for WhatsApp/Telegram/Discord/monitor code, and always `security` after it) (backend first, each with its own QA; test cross-package criteria once at
   the end with the real backend). Give the agent the change name and rules; scenarios are the acceptance criteria. No
   `READY FOR QA` block = not done. `schema.prisma` change: run `migrations` first and pass its names/order to `backend`.
3. **QA.** Give `qa` the criteria and the dev block. Mandatory for auth/session, user-scoped data, credentials/keys,
   public API, migrations/enums, payments; text/style/test-only changes go to `verifier`. Retest by `SendMessage` to the
   same agent.
4. **Route.** `FAIL` -> the `destino` agent (dev or devops) with issue numbers and bodies, then QA again. `PASS` -> `devops`.
5. **Cap.** Max 2 dev-QA rounds per package; a third FAIL: stop, summarize open issues, ask the user.
6. **Review.** On `DEVOPS VERDICT: READY` run `reviewer` (change name + base branch); `CHANGES` goes to each finding's
   `destino` (counts toward the cap), then `reviewer` again. Auth, payments, API keys, credentials, secrets: also `security`.
7. **Close.** `APPROVE` (and `SECURITY PASS` if run): report what changed, QA coverage, issues, what needs a human.
   `BLOCKED`: devops' issues are the report; no PR.
8. **Track.** If an issue exists, `gh issue comment <n>` each verdict block. Never close issues (the PR does, `Closes #n`).
9. **Next.** When running the version queue (v1, v1.1, v1.2, v1.3, v2...), the task is done at step 7: ask the queue for the
   next one (`node .claude/hooks/triage-issues.js --next 1`) and start again at step 1. The loop, its stop conditions and the
   token-economy rules are the `mvp-queue` skill.

## Router rules
- Pass context, not conclusions: criteria and the previous block, not your opinion.
- Parallelize independent work; dev -> QA -> devops stays sequential.
- Never commit, push, open a PR, deploy or apply `ai-task`; those are the user's call.
- QA-found defects are fixed by the dev agent, not by you or QA (small cross-package seams: yours, see `docs/WORKFLOW.md`).
- Relay only verdict blocks and issue numbers.
