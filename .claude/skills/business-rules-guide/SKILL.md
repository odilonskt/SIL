---
name: business-rules-guide
description: Lean guide to writing and enforcing business rules for the affiliate automation product - rule format, where to enforce, states, plan limits, money, time, idempotency. Used by the business-rules agent.
---

## A rule has five parts
`BR-<n>` | statement with SHALL | enforcement point | one WHEN/THEN scenario | the test that proves it.
Catalog: `docs/BUSINESS_RULES.md`. A rule with no enforcement point or no test is `partial`. Unknown rule: mark
`unconfirmed` and name who confirms; never invent it.

## Where it is enforced
In the owning module's service or a guard, never in a controller or the client. Extend the existing service instead of
copying the rule elsewhere.

## Recurring rules in this product
- **States:** status changes only through the lifecycle guard (`assertValidSalesPostTransition`); invalid -> 409.
- **Plan limits:** only through `PlanAccessService`; check when the action is requested and again when the job runs.
- **Publishing:** only with a valid affiliate link and the affiliate disclosure for the target market; not the same
  product to the same channel again inside the configured window; per-channel caps.
- **Ownership:** every user resource scoped by `userId`.
- **Money:** `price` and `amount` are `Float` today. For new money or commission fields use integer minor units or
  `Decimal` plus a currency code; round once at the edge; never compare floats with `===`. Commission figures come
  from the marketplace's report, not from the client.
- **Time:** store UTC; evaluate schedule windows and "per day" in the user's timezone, including DST changes.
- **Audit:** record who, what and when for state changes and for each publish result.
- **Compliance (hard limits):** official APIs only; no spam, fake accounts, fake reviews or click fraud.

## Writing the scenario
WHEN has concrete input and actor; THEN has a status code or a stored value a test can assert.
