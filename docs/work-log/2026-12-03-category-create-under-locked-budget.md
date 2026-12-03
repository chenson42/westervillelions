# Create a ledger category while the budget is locked (B-223) — Work Log

> **Slug:** `2026-12-03-category-create-under-locked-budget`
> **Surface:** (dashboard) admin
> **Permission(s):** existing — `ledger.manage` or `budget.edit` (`BUDGET_WRITE_FEATURES`), unchanged
> **Estimated complexity:** small (one guard removed, one field made optional)
> **Pipeline mode:** Accelerated — orchestrator-run, phases condensed (rationale below)

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | READY WITH NOTES | 2026-12-03 |
| 2 — Architectural review | — | Skipped | no structure, dependency or invariant change | 2026-12-03 |
| 3 — Technical design | orchestrator (brief) | Done | — | 2026-12-03 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-03 |
| 5 — Verification | orchestrator | see below | — | 2026-12-03 |
| 6 — Shipped vs intent | — | Pending | — | — |

**Why condensed:** a ~10-line removal of one guard in one route, no schema, no new API, no new permission; under the "absorbed with a note" size. Phase 6 is still owed before close.

## Phase 1 — brief

The treasurer could not add Service Fees from Settings → Categories: `POST /api/admin/ledger/categories` called `assertBudgetUnlocked()` and both FY2026 budgets are `locked` (see `2026-12-03-service-fees-categories.md`; the eight Public Funds categories of 2026-11-05 hit the same wall). User asked: "can we queue up a feature to allow categories to be created when the budget is locked", then "build it".

**Note for the treasurer / budget committee (open, not blocking):** this ships the reading "a locked budget freezes amounts, not the category list". If the committee meant the list to be frozen too, revert is one guard.

## Phase 3 — brief

- Root of the block: the create route's lock check. A created category writes no `ledger_budgets` row (DECISION-044), so the lock protected nothing; deactivate already ignores locks on the same reasoning (DECISION-066 item 4).
- Change: drop the `assertBudgetUnlocked()` call from category create (both entry points — Settings dialog and Guided Budgeting — share the route). `fiscalYear` becomes optional (still validated when sent, never used or persisted) so existing clients need no change.
- Not changed: every amount write still calls `assertBudgetUnlocked()`; rename, merge and the budget editor's lock handling are untouched. The Guided Budgeting page may still hide "+ Add category" on a locked year; that is a budget-editing surface and stays as is.
- Tests: create under a locked budget succeeds and never consults the lock; omitted `fiscalYear` accepted; invalid `fiscalYear` still 400 with no insert.

## Phase 4 — deviations from the design

None.

## Phase 5 — verification (2026-12-03, combined tree with both changes)

- `pnpm exec tsc --noEmit`: pass
- `pnpm test`: 339 files, 5703 tests, all pass
- `pnpm build:only`: pass
- Not done: dev-server click-through and e2e. Outside production the board notice is queued `blocked_non_production` and is checked at `/admin/email-queue`, not in an inbox.
