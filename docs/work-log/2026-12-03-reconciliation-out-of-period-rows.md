# Reconciliation: out-of-period rows say where they belong and cannot be matched — Work Log

> **Slug:** `2026-12-03-reconciliation-out-of-period-rows`
> **Surface:** (dashboard) admin — `/admin/ledger/reconciliation/[sessionId]`
> **Permission(s):** existing (`ledger.record` to act; view unchanged)
> **Estimated complexity:** small
> **Pipeline mode:** Bug-fix variant, orchestrator-run, phases condensed

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | bug confirmed | 2026-12-03 |
| 2 — Architectural review | — | Skipped | no structure, dependency or invariant change; a 409 guard and a read-only query | 2026-12-03 |
| 3 — Technical design | orchestrator (brief) | Done | root cause below | 2026-12-03 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-03 |
| 5 — Verification | orchestrator | see below | — | 2026-12-03 |
| 6 — Shipped vs intent | — | Pending | — | — |

## Phase 1 — the report

User (screenshot of the November Administrative Checking session, out-of-period section expanded): "how did we end up with unmatched transactions in oct and sept of 2026 in the reconcilliation when those months were reconciled?"

Production read (counts and dates only): the Sept and Oct sessions for both accounts are still `closed`. The November sessions (opened 2026-12-03) were uploaded from Chase exports reaching back to Dec 2024 / Jan 2025, so 90 (Administrative) and 128 (Foundation) of their rows are out of period. Those rows are copies of lines other sessions own; most of their Sept/Oct/Aug copies are matched there. The grid showed every one of them as **Unmatched** with **Match** and **Create transaction** buttons.

Two rows have no in-period copy anywhere and no book entry (reported to the user, not changed): Administrative Checking +$104.00 dated 2026-09-21 (first seen in the October file, out of period), and a $20.00 Administrative → Foundation transfer dated 2026-10-01 (first seen in today's files). Upload is one-shot per session, so a late back-dated posting cannot be pulled into its own closed month.

## Phase 3 — root cause and fix

- **Root cause (display):** `renderTable()` rendered out-of-period lines exactly like in-period ones.
- **Root cause (server, the real hazard):** neither `POST …/match` nor `POST …/create-from-bank-line` checked `inStatementPeriod`. Create on a copy would enter the same money twice; Match on one would reconcile a book row into the wrong month.
- **Fix:**
  - Both POST routes refuse an out-of-period line: `409 { code: "out_of_period" }`, one message (`OUT_OF_PERIOD_REFUSAL` in `src/lib/reconciliation.ts`). The create route's GET candidates (read-only) is unchanged.
  - `classifyOutOfPeriodLines()` (pure, `reconciliation.ts`) pairs each out-of-period line with an in-period copy in another session of the same account by the dedupe key **without** the occurrence index (that index depends on how many identical rows each file held — the August copies differed on it), one-to-one, matched copies first. `getOutOfPeriodStatuses()` (`reconciliation-queries.ts`, two queries) feeds the page.
  - The grid's out-of-period section shows "Reconciled in <Month>", "Unmatched in <Month>" or "Not in any reconciled month" and no actions; the explainer says the rows can't be matched here and to check a "not in any month" row against that month's bank statement.

## Phase 4 — deviations

None. Fixtures in the match and create route tests gained `inStatementPeriod: true` (they had omitted the field).

Tests: route 409 `out_of_period` with no insert (match; create even with `acknowledgeDuplicate`); classifier — reconciled, unmatched elsewhere, in no period, occurrence index and case ignored, one-to-one pairing, different amount/date/check is not a copy.

## Follow-up (not built)

There is no path to bring a late, back-dated bank row into its already-closed month (upload is one-shot). If this recurs, consider letting a reopened session accept an additional upload deduped against its existing lines.

## Phase 5 — verification (2026-12-03, combined tree with the other 2026-12-03 changes)

- `pnpm exec tsc --noEmit`: pass
- `pnpm test`: 339 files, 5711 tests, all pass
- `pnpm build:only`: pass
- Not done: dev-server click-through of the session page.
