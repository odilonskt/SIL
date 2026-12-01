---
name: regras-de-negocio
disable-model-invocation: true
description: Find, apply and record SIL business rules (BR-<DOMÍNIO>-NNN in docs/business-rules/). Use before changing behavior in any backend module (plans, quotas, payments, links, campaigns, publishing, coupons, referrals, auth, LGPD), when a spec or PR must cite a rule, when code and docs disagree, or when the user says "regra de negócio", "BR-", "regra do produto".
---

The source is `docs/business-rules/`: what the code does **today**, gaps and contradictions. Format, IDs, status,
priority, evidence convention and the template of a full rule are in its `README.md`; read the README section you
need, not the whole file.

## 1. Find the rule (cheap)
- `grep -n "<termo>\|BR-PAY" docs/business-rules/BUSINESS_RULES_CATALOG.md`: one line per rule, with status,
  evidence and priority. Domain prefix table: README "Arquivos".
- Open the domain file only at that rule's section (`grep -n "### BR-PAY-005"` and read ~25 lines from there).
- No rule found for the behavior you're about to change: say so; it's a new rule (step 3), not a free choice.

## 2. Apply it
- **Comercial** rules (price, quota, what each plan has, promises to the customer) are the owner's decision. Values
  in code are "atuais", not approved: never change them, invent defaults or "fix" them without the user's yes.
- **Técnica** rules: follow them; a change that breaks one needs the user's call and an OpenSpec change.
- Status `contraditória` or a "Dúvida para decisão humana": stop and ask; don't pick a side.
- Status `parcial`/`ausente` with **Candidata a OpenSpec**: behavior change goes through a spec (`openspec-propose`
  or the `spec-writer` agent) citing the ID, not straight into code.
- Cite the ID in the spec, the commit body and the PR ("implementa BR-PAY-005"). Tests named after the scenario of
  the rule.
- Where it lives in code: the owning module's service; limits via `PlanAccessService` (root `CLAUDE.md`).

## 3. Record changes (same PR as the code)
- **Status changed** (e.g. parcial -> implementada): update the catalog line (status, evidence `arquivo:linha`), the
  domain file, and the counts in the catalog "Resumo". Remove the OS mark if no behavior change is left.
- **New rule:** next free number in the domain (never reuse one), catalog line + domain entry. Full form for P0 areas
  (auth, data owner, payments, referral discount, coupons, publish dedupe/idempotency, webhooks); table line for the
  rest.
- **Removed rule:** keep the ID in the catalog with the reason in the status.
- **Contradiction found** (code vs doc vs test): don't silently align one side; mark `contraditória`, show each side,
  ask.
- Evidence uses the README path convention (relative to `packages/backend/src/`). Only cite tests you saw exist.

## Output
One line per rule touched: `BR-XXX-NNN | status antes -> depois | o que mudou | decisão pendente?`. Never present a
commercial value or an open question as decided.
