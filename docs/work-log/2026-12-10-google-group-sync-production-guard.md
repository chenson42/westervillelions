# Block Google Group syncs outside production — Work Log

> **Slug:** `2026-12-10-google-group-sync-production-guard`
> **Surface:** server library (`src/lib/google-groups.ts`); admin Sync Log page and two sync buttons
> **Permission(s):** none changed
> **Estimated complexity:** small
> **Pipeline mode:** Bug-fix variant

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | Bug confirmed | 2026-12-10 |
| 2 — Architectural review | — | Skipped | No schema, dependency, permission or durable sent-claim; mirrors the existing deny-by-default email invariant | 2026-12-10 |
| 3 — Technical design | orchestrator (brief) | Done | Below | 2026-12-10 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-10 |
| 5 — Verification | orchestrator | Done (unit) | See below | 2026-12-10 |
| 6 — Shipped vs intent | — | Pending | — | — |

## Report

Found while verifying `2026-12-10-membership-application-approval`. The user's request was "Do this task here: Block Google Group syncs outside production".

## Phase 1 — evidence (development database, counts only)

- `syncClubMembersList()` and `syncGoogleGroup()` had no environment guard.
- `.env.local` holds a real `GOOGLE_GROUPS_REFRESH_TOKEN`.
- The development database's `google_group_sync_log` records 46 successful syncs of the real `club@westervillelions.org` group between 2026-09-28 and 2026-12-10, all `member_updated` from dev and e2e runs.
- Every one added 0 and removed 0, only because the development members table mirrors production.
- A dev or e2e create, end or delete of a member would have added or removed that person on the real list.
- This is the same class as the 2026-08-09 and 2026-08-12 email incidents.

## Phase 3 — design

- `googleGroupWritesAllowed(env)` is true only when `NODE_ENV === "production"`.
- Both sync functions check it before any `google.auth`/`google.admin` call. On refusal they:
  - write a `google_group_sync_log` row with `success: true` and `error = SYNC_SKIPPED_NON_PRODUCTION`;
  - return `{ success: true, skipped: true, added: [], removed: [], failed: [] }`, so callers and tests behave as in production;
  - leave `groups.googleGroupSyncedAt` unstamped, because nothing was synced.
- **No opt-in variable.** A flag left on in `.env.local` would recreate the hole, and the one-member-test case is not worth that.
- The Sync Log page shows a "Skipped (not production)" badge instead of a red error box.
- The club@ and group sync buttons toast "Not synced: Google Groups is only updated from the live site."

## Phase 4 — implementation

- `src/lib/google-groups.ts`: the guard, `SyncResult.skipped`, `SYNC_SKIPPED_NON_PRODUCTION`.
- `src/app/(dashboard)/admin/sync-log/page.tsx`: the Skipped badge.
- `src/components/admin/sync-club-button.tsx`, `src/components/admin/group-form.tsx`: the skipped toast.
- `CLAUDE.md`: the Integrations and Environment Variables entries.

**Deviations:** none.

## Phase 5 — verification

- New `src/lib/google-groups-guard.test.ts`, 8 tests:
  - the predicate;
  - for `development` and `test`: zero OAuth/Admin client constructions, one skipped log row, no group stamp;
  - for `production`: the Admin client is built.
- Typecheck, lint and the full unit suite: see the final run in the session.
- Browser check: with a staged skipped row in the development database, `/admin/sync-log` shows a "Skipped (not production)" badge and the plain sentence, with no red error box. The staged row was deleted afterwards.
- **The same page showed it was closer than "no changes":** on 2026-12-03 the social-requests e2e run tried to **add** test addresses (`@example.test`) to the real club@. Google refused them only because the addresses were invalid ("Invalid Input: memberKey"). A valid test address would have joined the real club list.
