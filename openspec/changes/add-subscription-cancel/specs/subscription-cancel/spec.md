## ADDED Requirements

### Requirement: Cancel keeps paid access

A user with a current paid subscription SHALL be able to cancel it without losing access before `expiresAt`.

#### Scenario: Cancel

- **WHEN** the user cancels a current paid subscription
- **THEN** it is marked to end, `expiresAt` is unchanged and the change is audited once

#### Scenario: Reactivate

- **WHEN** the user reactivates before `expiresAt`
- **THEN** the mark is cleared

#### Scenario: Nothing to cancel

- **WHEN** the subscription is free, a signup trial (BR-PAY-022), expired or missing
- **THEN** the request fails with 409 `NO_ACTIVE_PAID_SUBSCRIPTION` and nothing is written
