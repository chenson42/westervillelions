# e2e fixture isolation (bug-fix variant)

**Date:** 2026-11-05
**Slug:** e2e-fixture-isolation
**Phases skipped:** 1 (analyst), 2 (architect), 3 (tech-lead) -- test-only fix, no app code, no invariants touched. Phase 6 not required for test-only change.

## Root cause (two deterministic e2e failures on the shared dev DB)

1. `e2e/ledger-sweep-batch-api.spec.ts` "should return the gift-date span ... queue a blocked approval email": collected every sweep approval email queued since the file's baseline, so emails queued by earlier tests in the same file were included, and the assertion that every one links this test's leg failed. Fix: privacy assertions stay on all sweep emails since baseline; link/body assertions scoped to the email(s) linking this batch's leg, and at least one must exist.
2. `e2e/social-requests-flow.spec.ts` "reaches /admin/social-requests and sees a submitted request": fixture post copy was a constant, so a leftover dev row (2026-10-18) made `getByText` match two elements. Fix: run-unique post copy (`Date.now()` suffix); existing afterAll already deletes the fixture row by id.

## Reproduction / verification
See Phase 5 notes below.

## Phase 5 -- Verification
Owner: qa
(results appended after runs)

Both specs run twice consecutively (`pnpm exec dotenv -e .env.local -- playwright test e2e/ledger-sweep-batch-api.spec.ts e2e/social-requests-flow.spec.ts`): 20 passed / 20 passed. `pnpm exec tsc --noEmit` clean. `pnpm lint`: 0 errors, 2 pre-existing warnings in files not touched.
Verdict: PASS. Not done: the failing-first step (the pre-fix failures were already observed by the orchestrator); the 2026-10-18 leftover dev row was not deleted (the test is now immune to it).
Next: orchestrator (no Phase 6 needed for a test-only change).
