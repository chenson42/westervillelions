# Membership application approval: confirm, atomic, show everything — Work Log

> **Slug:** `2026-12-10-membership-application-approval`
> **Surface:** (dashboard) admin — `/admin/membership`
> **Permission(s):** existing `membership.manage` (admin, board_member) covers this
> **Estimated complexity:** small
> **Pipeline mode:** Bug-fix variant

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | Bug confirmed | 2026-12-10 |
| 2 — Architectural review | — | Skipped | No invariant touched: no schema, no new dependency, no durable sent-claim, no new permission | 2026-12-10 |
| 3 — Technical design | orchestrator (brief) | Done | Root causes below | 2026-12-10 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-10 |
| 5 — Verification | orchestrator | See below | — | 2026-12-10 |
| 6 — Shipped vs intent | — | Pending | — | — |

## Report (user, 2026-12-10)

"we had a membership application come in and it ended up in approved somehow. can we check that workflow. also in the admin portal section not a lot of information is shown." Then: "moving to approved was confusing".

## Phase 1 — what production shows (read-only, no personal data copied)

- The newest application was submitted 2026-12-08 03:03 UTC. A `board_member` account decided it 2026-12-09 03:10:15.332 UTC with **Approve as Prospective**. The member row (status `prospective`) was created 8 ms later.
- It was one human click, not an automatic step. Approve and Approve as Prospective take effect immediately, with no confirmation. Reject asks for confirmation.
- `google_group_sync_log` has no row after 2026-08-13. Since then members have had 1 insert and 2 updates, and each should have logged a club@ sync. `syncClubMembersList()` logs every run, success or failure, so those syncs were never completed.

## Phase 3 — root causes

1. **Accidental approval is easy.** Both approve buttons fire the PATCH immediately. `isPending` covers only `router.refresh()`, not the fetch, so the buttons stay enabled during the request.
2. **The route doesn't check that the application is still pending.** A decided application can be decided again. It also writes `status = 'approved'` *before* inserting the member, outside a transaction, so a failed insert leaves an "Approved" application with no member.
3. **"Approved" hides which kind.** Approve and Approve as Prospective both store `approved`, so a prospect sits in the Approved tab. The page also never shows who reviewed it or when.
4. **The club@ sync is cut off.** The five admin call sites start `syncClubMembersList()` without awaiting it. On serverless hosting, the function can stop once the response is sent. Fix: `after()` from `next/server`, already used by the public submit route.
5. **The admin card omits stored fields:** street address, ZIP, gender, spouse's name, previous member number. Approval drops date of birth, gender and spouse even though `members` has those columns.

## Design (no schema change)

- **Displayed status is derived, never stored.** A new pure helper `applicationDisplayStatus()` in `src/lib/membership-applications.ts` works from the application status and the member row matched by case-insensitive email:
  - `pending` → Pending
  - `rejected` → Rejected
  - `approved` with a member whose status is `prospective` → **Prospective**
  - `approved` otherwise → Approved
- **Prospective gets its own tab.** The existing 2026-12-08 application shows as Prospective with no data change, and turns into Approved once the member is made active.
- **The route** decides inside one transaction:
  - `SELECT … FOR UPDATE` on the application; refuse with `409 already_decided` unless it is `pending`.
  - Run the email-conflict check, then update the application and insert the member, all inside the transaction.
  - `provisionUserForMember()` (which sends the welcome email) runs after commit, as before.
  - The sync runs in `after()`.
- **Sync:** every fire-and-forget `syncClubMembersList()` call in admin routes runs in `after()`.
- **UI:**
  - A `ConfirmDialog` for both approve actions, saying exactly what each does.
  - A `busy` state that disables all buttons for the whole request.
  - Every stored field on the card, plus who decided it, when, and a link to the member record.

## Follow-up for the user

Click **Sync Club List** on `/admin/members` once after deploy. It brings club@ up to date with everything missed since August. It changes the real Google Group, so the user does it.

## Phase 4 — implementation (2026-12-10)

- `src/lib/membership-applications.ts` (new): `applicationDisplayStatus()`, the tab list, labels and the action guard.
- `src/app/api/admin/membership-applications/[id]/route.ts`:
  - The decision runs in one transaction with `FOR UPDATE` and a `409 already_decided` refusal.
  - The member insert happens inside that transaction, and also copies date of birth, gender and spouse.
  - The portal login is provisioned after commit (full approval only), and the sync runs in `after()`.
- `src/app/api/admin/members/route.ts`, `src/app/api/admin/members/[id]/route.ts`: the three fire-and-forget syncs run in `after()`.
- `src/components/admin/application-action-buttons.tsx`:
  - A `ConfirmDialog` per approve action, with copy saying what each does.
  - A `busy` state covering the whole request.
  - A 409 refreshes the page.
- `src/app/(dashboard)/admin/membership/page.tsx`:
  - Prospective tab and derived badge.
  - Contact, About and Previous Lions membership sections. Empty sections are hidden.
  - Who decided it and when, and a link to the member record.
  - Times shown in Eastern time; they were rendered in server time before.
  - The empty state uses the UX-guide style.

**Deviations from the design:** none.

## Phase 5 — verification (2026-12-10)

- Unit tests:
  - New `route.test.ts`: 12 tests covering auth, 400, the row lock, `already_decided` for approved and rejected, email conflict, prospective, full approval, rollback on a failed insert, and reject.
  - New `membership-applications.test.ts`: 6 tests.
  - The two existing member route tests now mock `after()`.
  - Full suite: 342 files, 5,732 tests pass.
- `tsc --noEmit` and eslint on the changed files: clean.
- Browser, dev server on :3001, signed in as the e2e admin:
  - The pending card shows every field.
  - Approve as Prospective opens the confirmation with the applicant's name, and Cancel closes it with no request sent.
  - A prospective approval staged in the dev database appears under **Prospective** with "Approved as prospective by … on …" and a member link. **Approved** is empty.
  - No console errors.
  - The staged rows were deleted afterwards.
- **Not clicked:** the real Approve buttons in development. See below.
- `pnpm build:only` and e2e were not run; they are left to `/pre-push`.

## Found during verification: club list sync is not production-guarded

`syncClubMembersList()` has no non-production guard, and `.env.local` holds a real `GOOGLE_GROUPS_REFRESH_TOKEN`. The development database's `google_group_sync_log` shows successful syncs of the **real** club@ group from dev and e2e runs. There were 46 runs since 2026-09-28, all adding 0 and removing 0, only because the development members table still mirrors production. A dev or e2e change that adds or ends a member would add or remove that person on the real list.

This mirrors the outbound-email incident class (deny-by-default outside production). It is out of scope for this fix and is proposed as its own task.
