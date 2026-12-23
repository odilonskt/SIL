## Why

The help center tells users to cancel in Settings, but there is no route or button (#102, BR-PAY-019).

## What Changes

- `POST /payments/subscription/cancel` and `.../reactivate` for the signed-in user.
- Billing settings get the cancel and reactivate actions.
- Out: plan change with proration and refunds. Payments are one-off, so no provider call is made.
