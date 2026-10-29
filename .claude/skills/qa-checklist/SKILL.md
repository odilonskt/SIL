---
name: qa-checklist
description: Lean test matrix for acceptance testing a change - scenarios, business rules, edges, UI checks, evidence, severity. Used by the qa agent.
---

## Build the matrix
One check per spec scenario (WHEN/THEN) and one per business rule id touched (`docs/BUSINESS_RULES.md`). Then add
the edges below that apply. A check states the exact command or click and the expected result.

## Edges (API)
- Auth: no token, expired token, wrong role -> 401/403.
- Ownership: another user's id on read, update and delete -> 404, and nothing changed.
- Validation: missing field, wrong type, extra field, oversize, empty string -> 400, nothing saved.
- Limits: plan limit at N and at N+1; admin vs normal user.
- State: each valid transition, each invalid one (-> 409, state unchanged).
- Repeat: same request twice, same webhook twice -> one effect (idempotent).
- Lists: empty, one, many, page out of range, max page size enforced.
- Failure: upstream API down or slow -> friendly error, no stack or token in the body, entity not left half-done.

## Edges (UI)
- Keyboard only: reach, use and leave every control; focus visible; dialog returns focus.
- Widths 360, 768, 1280: no horizontal scroll. Dark theme. `ar` locale (RTL). A very long text value.
- States: loading, empty, error with retry, forbidden. Double click on submit sends once.
- Names and errors: controls have accessible names; field errors are announced and next to the field.

## Safety
Use test accounts and `localhost` only. Never message real chats or channels, never use real tokens.

## Evidence and severity
Evidence = command + status + short body excerpt, or a screenshot saved in `tasks/evidence/` (not committed).
Severity: `bloqueia` (security, data loss, a criterion cannot be met) | `alta` | `média` | `baixa`.
Defect found in a rule with no test: add the test (tests only), report the code fix.
