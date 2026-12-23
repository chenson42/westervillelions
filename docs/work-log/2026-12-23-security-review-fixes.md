# Security review fixes — Work Log

> **Slug:** `2026-12-23-security-review-fixes`
> **Surface:** mixed
> **Permission(s):** no new key; `members.view` alone no longer opens member data
> **Estimated complexity:** medium
> **Pipeline mode:** Bug-fix variant, run by one session (no separate agents)
> **Reserved IDs:** DECISION-134, B-239, B-240

Findings and severities: `docs/reviews/2026-12-23-security.md`.

## Per-Phase Status

| Phase | Status | Verdict |
|-------|--------|---------|
| 1 — Functional refinement | Done, brief | Each finding confirmed by tracing the code; intended behavior listed below |
| 2 — Architectural review | **Skipped** | No new dependency area, table, permission or route. The session change is recorded as DECISION-134. No durable "sent" claim is written or changed |
| 3 — Technical design | Brief | Root causes and choices below |
| 4 — Implementation | Done | Typecheck, lint, unit, build green |
| 5 — Verification | Done | See Verification |
| 6 — Shipped vs intent | Self-review only | No independent analyst pass was run |

## Behavior that changes on purpose

- An account that is not linked to a member record sees `/access-pending` instead of the directory, groups and member event pages. Production had one such active account on the review date. Fix for a real member: link the account at `/admin/users`.
- `/register` asks only for an email. The member sets a password from the emailed link.
- A suspended user is signed out within about a minute. A role change shows within about a minute, without signing out.
- Changing or resetting a password signs that account out everywhere else.
- A member's email can be changed by a `members.edit` holder only when the linked account has no permission the editor lacks.
- Guests can no longer delete an RSVP; they resubmit as "declined" (there was no button for the delete).

## Root causes worth keeping

- **Two sources of truth for permissions.** The session copied roles once at sign-in; routes read the database. `getAccountState()` in `permissions-server.ts` is now the one loader both use.
- **`members.view` was treated as "is a member".** It is the default role's key, and Google sign-in is open to everyone.
- **A type label was trusted instead of the bytes.** Receipts already checked bytes; images did not. The check also runs on serve, so an old row cannot slip through.

## Deliberate choices

- If the database cannot be read, the session keeps its last known state rather than signing everyone out. Pages still check permissions themselves.
- Sessions that existed before the deploy have no password stamp; they adopt the current one instead of being signed out.
- Anonymous RSVP on a private event stays allowed: guests with the link use it.

## Verification

- **Before the fix:** `e2e/security-account-boundaries.spec.ts` failed 4 of 4; a stored SVG ran script in the site's origin.
- **After:** typecheck, lint (0 errors), 6083 unit tests in 372 files, `pnpm build:only` and `pnpm audit --prod --audit-level=high` all pass.
- **End-to-end:** one full serial run gave 408 passed, 5 failed, 36 not run (blocked by those failures), 3 skipped. Four failures were the workshop crew fixture: it hard-coded a pickup day of 2026-12-20, so worker access had closed by the 23rd. The fixture now uses relative dates (same fix as B-227). The fifth was the acknowledgment queue spec, on a page refresh slower than its 5-second limit while other checks were running. Every spec that failed or was blocked then passed on a rerun.
- The session code, the acknowledge route and the fixture changed after the full run; the auth, boundary, acknowledgment and workshop specs were run again on the final code, the rest of the suite was not.
- **Not verified:** Google sign-in with an unverified address (needs a real Google account in that state; covered by a source check only), and real delivery of the registration email (outside production mail is queued, never sent).

## Follow-ups

- B-239 — Turnstile on the public RSVP form.
- B-240 — the acknowledgment queue spec never deletes its transaction (its delete sends no reason, so the route refuses it).
- B-136 is unblocked now that B-131 is done.
