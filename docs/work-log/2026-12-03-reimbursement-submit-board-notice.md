# Email the board when a reimbursement request is submitted — Work Log

> **Slug:** `2026-12-03-reimbursement-submit-board-notice`
> **Surface:** member portal (submit) → outbound email
> **Permission(s):** existing — any linked member submits; no new key
> **Estimated complexity:** small
> **Pipeline mode:** Accelerated — orchestrator-run, phases condensed

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | READY WITH NOTES | 2026-12-03 |
| 2 — Architectural review | orchestrator (brief) | Done | not a durable-claim path; deny-by-default guard applies | 2026-12-03 |
| 3 — Technical design | orchestrator (brief) | Done | — | 2026-12-03 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-03 |
| 5 — Verification | orchestrator | see below | — | 2026-12-03 |
| 6 — Shipped vs intent | — | Pending | — | — |

## Phase 1 — brief

User: "i am not getting emails when a reimbursement request is submitted. the board should get an email notifing them".

Finding (production read, counts only): email delivery works. The one request submitted in the last 60 days (2026-11-19) queued one "New reimbursement request" email, status `sent`, to one recipient, not board@. The board was never emailed by design: DECISION-106 sends the submit email to the Board-position Treasurer only (fallback: other `ledger.record` holders). So this is a behavior change, not a delivery bug.

Ruling: add an **informational** board notice; the treasurer's action email stays as it is. The board approves nothing (DECISION-106 removed board approval); the notice says so. If the treasurer is on board@ they get two emails (one action, one FYI) — accepted.

## Phase 2 — brief

- Same shape as the large-payment notice (DECISION-130): one message to the `BOARD_EMAIL` constant through `sendEmail()`, never an address from input, no cc/bcc, never `sendBulkMemberEmail()`.
- **Not a durable-claim path:** nothing records that it was sent, so DECISION-102/103 do not apply. Adding such a record later would.
- Deny-by-default: board@ is a club list, so outside production the row is queued `blocked_non_production`; never add board@ to `EMAIL_DEV_ALLOWLIST`.
- Isolated in its own try after the treasurer email; neither email can stop the other or the 201. Logs carry the reimbursement id, never an address.

## Phase 3 — brief

`src/app/api/members/reimbursements/route.ts`: hoist `submitterName` (from `getReimbursementWithMember`, fallback "A member"); after the treasurer block, a second try sends the board notice. Subject `Reimbursement request submitted — $X.XX`. Body: submitter, amount, description, optional cause, all member text through the one `escapeHtml`; "no action is needed from the board", link to `/admin/ledger/reimbursements`.

Tests (route.test.ts, "board notice"): one send to `BOARD_EMAIL`, no cc/bcc, escaped description and cause, wording; still sent when the treasurer email throws or has no recipients; "A member" fallback; a throwing or failed send is still 201 and logs the id with no address.

## Phase 4 — deviations from the design

None.

## Phase 5 — verification (2026-12-03, combined tree with both changes)

- `pnpm exec tsc --noEmit`: pass
- `pnpm test`: 339 files, 5703 tests, all pass
- `pnpm build:only`: pass
- Not done: dev-server click-through and e2e. Outside production the board notice is queued `blocked_non_production` and is checked at `/admin/email-queue`, not in an inbox.
