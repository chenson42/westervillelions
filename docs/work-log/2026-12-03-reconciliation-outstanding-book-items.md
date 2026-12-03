# Reconciliation: recorded in the books, not on this statement — Work Log

> **Slug:** `2026-12-03-reconciliation-outstanding-book-items`
> **Surface:** (dashboard) admin — `/admin/ledger/reconciliation/[sessionId]`
> **Permission(s):** existing (page view gate unchanged; read-only section)
> **Estimated complexity:** small (pure function + Server Component, no new query or route)
> **Pipeline mode:** Accelerated — orchestrator-run, phases condensed

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | READY WITH NOTES | 2026-12-03 |
| 2 — Architectural review | — | Skipped | no schema, route, dependency or permission; reuses the page's existing query | 2026-12-03 |
| 3 — Technical design | orchestrator (brief) | Done | — | 2026-12-03 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-03 |
| 5 — Verification | orchestrator | see below | — | 2026-12-03 |
| 6 — Shipped vs intent | — | Pending | — | — |

## Phase 1 — brief

User: "it feels like there is a missing piece to reconciliations. the screen is driven by the bank statements, but when i am reconciling for a month i can't tell if there are stuff that has been recorded that we do not have the matching bank rows for." Then: "i feel like the foundation open session has this problem."

Production read (counts and amounts; donor names read to answer the user, not recorded here): the November Foundation Checking session ties on the bank side (statement change −$758.60 = in-period sum = matched sum, 0 unmatched lines), yet the books hold two posted $500 Rudolph Run check entries on that account with no bank row. The bank shows four $500 deposits (Nov 12, 13, 13, 23), the books six $500 checks. The user then identified the two undeposited checks as different from the two the app showed unmatched: three matches paired the wrong same-amount checks. Equal amounts let the tie-out pass whichever checks are matched, so nothing on the page showed it. The user cannot find the two physical checks; no acknowledgment letter was sent for either. Matches were not changed by the orchestrator; the user was given the unmatch/rematch steps.

Ruling: show the book side on every session — standard deposits in transit / outstanding payments and an adjusted bank balance. Information only; it does not gate Close.

## Phase 3 — brief

- `summarizeOutstanding()` (`src/lib/reconciliation-outstanding.ts`, pure): input is `getCandidateTransactionsForMatching()` (posted, unreconciled, matched in no session, this account) — already loaded for the Match picker, so no new query. Keeps rows dated ≤ period end; income → deposits in transit, expense → outstanding payments; rows dated before period start flagged `fromEarlierPeriod`; adjusted balance = closing + deposits in transit − outstanding payments.
- `ReconciliationOutstandingPanel` (Server Component) under the bank-line grid on the session page.
- Treasury guide (reconciliation section) explains the section and warns that equal-amount deposits tie whichever checks are matched.

Tests (`reconciliation-outstanding.test.ts`): classification by flow; adjusted balance; inclusive period end and later rows excluded; earlier-month flag; empty case.

## Phase 4 — deviations

None.

## Phase 5 — verification

- `pnpm exec tsc --noEmit`: pass. Full unit suite, build and the e2e results are recorded in the v1.105.0 pre-push (combined tree).
- e2e specs that drive the reconciliation session page (`ledger-reimbursement-correct`, `ledger-move-transaction`, `ledger-sweep-batch-ui`): 27 passed with the panel wired in.
- Not done: a visual check of the panel (the development database has no reconciliation sessions).
