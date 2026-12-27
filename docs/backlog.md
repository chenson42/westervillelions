# Backlog

Feature ideas and follow-ups that are agreed-on but not yet started. Items here
have **no work-log entry yet** — when one is picked up, run `/new-feature`, create
its work-log, and check it off here (append date + work-log slug rather than
deleting). Stable `B-nn` IDs for cross-referencing.

Phase 6 "SHIP WITH NOTES" follow-ups may also land here when they don't warrant an
immediate work-log.

**Reorganized 2026-09-05.** Structure: items are grouped into priority tiers
(`Now` / `Soon` / `Later` / `Watching / needs info` / `Likely obsolete — verify
and close`) instead of chronological insertion order. **IDs are stable and are
never renumbered, reused, or deleted** — an ID always refers to the same item for
the life of this document, regardless of which tier it moves through. Moving an
item between tiers, or into the obsolete tier, is a filing change, not a
judgment that the underlying work never mattered. Item text is unchanged from
how it was originally written; a `Priority note:` line is added under an item
only where its tier placement isn't obvious from the text alone. The obsolete
tier cites concrete evidence (file, work-log, or schema) for every claim that an
item already shipped — a human still has to verify and check it off; nothing
was deleted on the strength of this review alone.

---

## Table of Contents

**Now**
- B-172 — Itemized sweep: copy each Zeffy gift into the Foundation, validate the total, mark rows as swept (HIGH, after the Santa's Workshop session) (shipped v1.99.0 and v1.100.0)
- B-33 — Decouple cause-breakdown eligibility from `countsAsGiving`
- B-34 — Explicit inter-fund transfers (remaining scope: consolidated roll-up double-count)
- B-38 — Publish the club constitution and by-laws (production seed step)
- B-47 — Receive Resend delivery webhooks, so a bounce is visible
- B-58 — Choose and ship the new homepage hero tagline
- B-60 — Trust-content follow-ups from the site review
- B-62 — Add www.westervillelions.org in the Vercel dashboard
- B-63 — `ackNotRequired`-category acknowledgments never generate a letter, even by request
- B-108 — Paid reimbursements must be reconcilable and correctable.
- B-111 — Treasurer permission baseline: bind or split `ledger.manage`, fix two gating mismatches.

**Soon**
- B-248 — Create transaction: warn when the row already has an unmatched entry of the same amount
- B-242 — Refuse edits and deletion of a transaction matched in an open reconciliation session
- B-210 — Santa's Workshop: copy scenes into another session (and an "Include the scenes" checkbox on Clone session) — before Dec 14 (shipped v1.102.0)
- B-211 — Santa's Workshop: storybook PDF of the collage storyline ("Save as PDF" print route) — target Dec 11, hard stop Dec 16 (shipped v1.102.0)
- B-212 — Santa's Workshop: real-phone checks of scene capture (offline queue, scene deleted while queued, iOS "Choose a saved photo") — before the event
- B-213 — Santa's Workshop: scene text check rejects numeric dates like "12-19-2026" as a phone number (low)
- B-214 — Santa's Workshop storybook polish: say unscened pictures are not in the book (or add an "Other" page), "continued" label on overflow pages, one main landmark, centred closing page — before Dec 16
- B-215 — Santa's Workshop: pin the hidden copy-scenes control on a purged session with a test (low)
- B-209 — Santa's Workshop sign-up page reads its dates and drop-off windows from the active real session (after the Nov 8 launch)
- B-171 — Campaign saves do not refresh the cached `/donate` page for up to an hour
- B-169 — `ZeffyEmbed` moves focus into the dialog on open and returns it on close
- B-166 — Santa's Workshop production sign-up page at `/santas-workshop`
- B-173 — Santa's Workshop page: chair and treasurer sign-off before the Nov 1 copy freeze
- B-174 — Flaky e2e: recurring-signup-rollup Test 4 fails in the full run, passes alone
- B-175 — create-test-user.mjs mangles `$` in the e2e password hash under dotenv, so sign-in fails on a fresh database
- B-176 — Santa's Workshop: quiet-feed amber should mean no recent sales
- B-177 — Santa's Workshop: copy a question map from another session
- B-178 — Santa's Workshop: import-graph check for the public page (before Slice 2 routes)
- B-179 — Use the Zeffy webhook for other Zeffy event types to feed the ledger (TBD)
- B-180 — Santa's Workshop: list check-ins that have no photo (before the dry run)
- B-181 — Santa's Workshop: do not strand photos when closing a session
- B-182 — Santa's Workshop Slice 2 housekeeping
- B-183 — Santa's Workshop collage: print nits before the family page reuses the print rules
- B-184 — Santa's Workshop frames: next steps for left-out families, and a left-out list for pickup
- B-185 — Santa's Workshop: expose the frame settings on the Edit session form
- B-186 — Santa's Workshop: per-family removal tool (before Dec 17)
- B-187 — Santa's Workshop prints: eager images in print, re-measure Letter and A4
- B-188 — Santa's Workshop: transient states during an interrupted public purge
- B-189 — Santa's Workshop: landing route for the QR sticker URL `/t/<code>`
- B-190 — Itemized sweep: per-row closeout marker for gifts the 2026-10-01 lump already carried (ships inside B-172 Inc 2a/2b)
- B-191 — Itemized sweep: refund of a swept gift (guided, Foundation expense plus settlement)
- B-192 — Itemized sweep: void of an approved or reconciled batch (needs its own decision)
- B-193 — Club receipts total versus money collected for the Foundation (adviser question plus a compliance line)
- B-194 — `listPendingAcknowledgments()` excludes transfer legs (ships inside B-172 Inc 2a)
- B-195 — One `BOARD_MINUTE_MAX_LEN` and one ledger date parser (three and two local copies today)
- B-196 — Move `findSentStatementMonth()` into `financial-report-queries.ts`
- B-197 — Consolidate the nine local dollars-to-cents parsers onto one `parseDollarsToCents`
- B-198 — Ledger e2e hygiene: a hard-coded `localhost:3000`, hard-coded entity UUIDs, a suite that needs a database near the runner, the White Cane spec waiting on the live Zeffy iframe, and a fixture not restored after a timeout
- B-199 — Treasurer decisions before the itemized sweep goes live: reactivate Public Funds categories, pick counterparts, a Foundation White Cane Form 990 line
- B-200 — Declare the ten migration-only indexes in `schema.ts` so `drizzle-kit push --force` can never drop them (seen on a dev branch; production verified intact 2026-10-19)
- B-201 — Edit the memo of a swept Foundation copy (the server allows it; 2b exposes only the donor link)
- B-202 — Pending sweep create awaits about 16 sequential approver emails (move the notifier after the response or send concurrently; check Next 16 `after()` first)
- B-203 — Itemized gift list on a pending batch's Approvals row (date, amount, category; no party, memo or donor; only if the board asks)
- B-204 — Donor page after a sweep: hide "Re-link donor" on a claimed swept source (server answers 403); DONATIONS tile counts a swept gift twice while TOTAL GIVING counts it once
- B-205 — Sweep builder polish: hide the tier line and Post entirely on `total_too_large`; 44px tap height for the builder's "Open Approvals" link and the shared ConfirmDialog buttons
- B-206 — Sweep builder: separate "stays in Public Funds" from "held back"; do not let the oldest-500 candidate window hide newer gifts; give `period_filed` a next step
- B-207 — Donor giving history counts posted rows only; label pending copies, hide rejected copies, hide Acknowledge where the route would refuse
- B-208 — Treasury guide and sweep review: first-batch notes (key an unitemized amount as a gift; $250+ copies join Acknowledgments; say when a prior year has no Foundation filing row)
- B-145 — Member RSVP and signup routes have no tests
- B-146 — Public forms and the v1.83.0 junk-guard wiring have no route or e2e coverage
- B-147 — Unit-test the DB-bound permission resolver (carried since 2026-05-18 and 2026-06-24)
- B-152 — One e2e sign-in helper with a bounded, logged retry for the `MissingCSRF` bounce
- B-110 — Officer-handover screen.
- B-109 — Ledger structure admin: bank accounts, opening balances, funds, entity.
- B-112 — Treasury Guide refresh and handover/close checklists.
- B-113 — Start-a-new-fiscal-year flow.
- B-115 — Complete audit coverage and one audit page.
- B-122 — Email operations for the treasurer role.
- B-131 — Refresh JWT features and `isActive` on a short TTL, so a role change or deactivation does not wait for sign-out — done in v1.109.0
- B-132 — Board-visible reader for non-transaction ledger audit rows (fold into B-115)
- B-135 — Inventory every surface that renders persisted email bodies or other credential-bearing rows
- B-137 — A front door for roles without `admin.dashboard`
- B-120 — Zeffy donation import.
- B-125 — `sync-roster.ts` and `import-roster.ts` write a `members.userId` column that does not exist.
- B-126 — Prior-fiscal-year cross-entity move has no web path
- B-96 — Deferred fund-move shapes (expense moves first)
- B-93 — Detector for public money entered in the Administrative fund
- B-92 — Retire or govern the legacy per-row reconcile toggle
- B-83 — Board-visible monthly list of reimbursements paid
- B-82 — `google_group_sync_log` keeps member email lists forever, with no retention
- B-77 — `dotenv` is an undeclared transitive dependency that breaks under `tsx` when a `@/`-aliased import shares its module graph
- B-75 — `financial-report-send.ts`'s `not_delivered` case writes the same message for both blocked-non-production and no-API-key
- B-74 — Generic email-queue retry has no awareness of any durable-claim table it doesn't own
- B-73 — `dues_reminders`/`event_announcements` read raw `.success`, never migrated to the durable-claim helpers
- B-72 — A permanent send failure is indistinguishable from a transient one in the retry UI
- B-71 — `listReadyToSendReports()` recomputes every already-`sent` month forever; no skip-window
- B-70 — No type/lint enforcement that a durable-claim caller checks `SendEmailResult.blocked`
- B-69 — No nav-level signal that a financial statement is ready to send to the board
- B-68 — Extract a shared `attemptResendSend()` helper for `sendEmail()` and the retry route
- B-67 — A blocked (non-production) send still satisfies the acknowledgment-letter claim
- B-66 — A retry stranded at `retrying` is invisible and un-retryable
- B-64 — Persist `replyTo` on `email_queue` so a retried send keeps it
- B-13 — Centralize the ledger payment-method list + labels
- B-27 — Increment 2: soft-delete/restore-until-finalize for budget lines
- B-32 — Post-changes budget analysis pass
- B-46 — Consolidate the copy-pasted scaffolding around every email send
- B-48 — Route-level automated test for the treasury CC rule
- B-53 — Six-to-nine e2e specs red on `main` outside the feature that surfaced them
- B-57 — Receipt-proxy download routes carry the same buffered-response exposure
- B-59 — Event type field + public calendar badges
- B-87 — Email Queue tables clip their right-hand columns on a phone
- B-89 — Reimbursements admin table: Mark Paid and Reject are off-screen at 360px
- B-98 — Mirror-direction pointer: a Club entry whose money is in the Foundation's bank account (delete here, enter on the Foundation's register)
- B-99 — Make lock next steps visible on phones, and add the bank-account help text.
- B-105 — The reconciliation match route re-verifies the transaction under a lock
- B-155 — Password reset drops the sign-in callback
- B-158 — Approve and reject do not check what the approver saw
- B-162 — The Approvals page offers Approve and Reject by an expense-leg-only recorder check

**Later**
- B-249 — Suggested matches: rows of a month with no session are not counted as rivals
- B-250 — Suggested matches: let an exact check number outrank a numberless row
- B-251 — Page-wide `overflow-x` in `globals.css` stops sticky positioning
- B-252 — Suggested matches polish: keyboard focus after a partial confirm; same-day order
- B-241 — Move a match to a replacement bank row in one step
- B-243 — One upload feeds every open reconciliation session
- B-244 — Upload history and a new-since-last-upload marker
- B-247 — Month-end download read as older when the bank re-dates its newest row
- B-245 — Serialize the later-month-closed rule between Reopen and Close
- B-246 — Transfer-pair delete and PATCH both lock out of id order
- B-170 — White Cane page after the campaign: where-it-went line, roll forward, optional `/donate` card
- B-167 — Santa's Workshop family tracking and volunteer check-in (event phase 2)
- B-168 — Santa's Workshop memory book builder and paperless delivery (event phase 3)
- B-148 — Pin the aged-fund loader SQL
- B-149 — Reimbursement lifecycle e2e, including Mark Paid under deny-by-default email
- B-150 — Commit e2e for the discard-session and close/match account-mismatch guards
- B-151 — `provisionUserForMember` existing-user branches have no tests
- B-153 — `user_roles` has no `UNIQUE (user_id, role_id)`
- B-154 — e2e fixtures date with a UTC date, not the Eastern wall clock (latent rot)
- B-156 — Approve dialog does not link the receipt
- B-157 — Approve and reject leave no audit row
- B-161 — The pending-approval email goes to the person who recorded the entry
- B-159 — Audited removal of a wrongly added co-signature
- B-163 — `e2e/ledger-approvals-mobile.spec.ts` leaves "New portal user" email-queue rows
- B-164 — Approvals copy pass
- B-165 — `drizzle-kit push` is interactive because of a `ledger_entities` slug constraint name mismatch
- B-114 — Fiscal-year close.
- B-123 — Complete read-only year export.
- B-118 — Donor merge.
- B-119 — Undo "Mark sent" on an acknowledgment letter.
- B-121 — Roster import UI.
- B-116 — Reconciliation input flexibility.
- B-124 — Compliance filing editing.
- B-127 — Bank-account PATCH re-verifies "not matched" under a lock
- B-128 — Consider retiring the aged public-fund guardrail entirely
- B-129 — Make the reimbursement-to-transaction link provably 1:1 with a partial unique index
- B-130 — Void or reissue a lost or stale reimbursement check
- B-133 — Migration description versus `FEATURE_DESCRIPTIONS` parity sweep
- B-134 — Convert the nine `[LEDGER_MANAGE, BUDGET_EDIT]` literals to `BUDGET_WRITE_FEATURES` (shipped v1.88.0)
- B-136 — Remove `admin.users` from the Email Queue gate (after B-131 or 30 days)
- B-138 — Create-category dialog shows two manage-only fields to a `budget.edit`-only user
- B-139 — Sticky mobile admin header covers an eyebrow-less first heading at 360px
- B-140 — Plain-language 403 sweep for UI-reachable ledger routes
- B-141 — Own-request paid-reimbursement rows on the register still show Correct / Add bank account
- B-142 — After "Add bank account" from the match-picker hint, the picker closes
- B-143 — Pin match absence in `correctWhere` for date and bank-account changes
- B-144 — The `approved` lock copy still says "Record a refund entry" for expense rows
- B-117 — Dues "Mark Paid" should ask the payment method.
- B-97 — Dues-synced row deletion and the fiscal-year delete gate
- B-95 — Migrate the seven existing `insert(ledgerAuditLog)` sites to `recordLedgerAudit()`
- B-94 — Consolidate duplicated ledger transaction guards
- B-84 — Consolidate the reimbursement $10,000 ceiling into one constant
- B-85 — Ledger transactions created by a reimbursement carry no marker back to it
- B-86 — Transactions created from a reconciliation bank line carry no marker back to it
- B-88 — Reimbursements admin page does not clamp an out-of-range `?page=`
- B-90 — The UUID-shape check is defined three times
- B-100 — "Moved from Administrative" marker (and optional History) in the register.
- B-101 — Sent-statement warning covers only the row's own month.
- B-102 — Sweep prefill memo date.
- B-103 — DOM component-test harness.
- B-104 — Club-to-Foundation move (the mirror direction as a move)
- B-106 — Tighten the acknowledgment issuer column
- B-107 — Duplicate-candidate warning cannot see a bundled deposit
- B-81 — Stranded `pending` email-queue rows are invisible on the Email Queue page and the nav badge
- B-79 — Let the treasurer record an earmark on a public fund so a deliberate multi-year hold stops tripping the aged-fund warning
- B-78 — Time-of-day / duration fan-out for same-title sibling events (bulk-edit)
- B-02 — No Playwright auth fixture for a signed-in member
- B-03 — No e2e fixture for admin sub-permission variance
- B-04 — Oversized-file error message is unreachable in practice
- B-06 — No repair path for a mis-uploaded reconciliation-session CSV
- B-07 — Print support for the Treasury User's Guide
- B-08 — Member reimbursement upload has no HEIC support
- B-09 — Member profile picture upload has no HEIC-specific handling
- B-10 — CI-repeatable fixture for modern iPhone HEIC
- B-11 — Live HTTP round-trip test for the acknowledgment-letter byte guard
- B-12 — CI tripwire for "storage adapter silently wrong in production"
- B-15 — Consolidated entity-level budget-vs-actual rollup + YTD pacing
- B-18 — Structured cause on transactions & reimbursements
- B-20 — Playwright e2e coverage for the Ledger budgeting module
- B-22 — Batch-match correction fast-follow
- B-23 — Auto-suggest a batch match
- B-24 — Unmatch's `<ConfirmDialog>` uses destructive styling
- B-28 — Delete the unreachable seed API route and dead seed-computation code
- B-36 — Posted Sweep shows a generic "Transfer" label in the fund register
- B-37 — Carry forward last year's causes AND cause line-items
- B-43 — 360px mobile-viewport pass for the proposal form's conditional fields
- B-44 — Unlinked-account PATCH/DELETE returns uniform 403 instead of 404
- B-49 — Named regression test for the deny-by-default email guard (single send)
- B-50 — Playwright spec for the acknowledgment-letter email-send UI flow
- B-51 — Aggregate "no email on file" summary on the acknowledgment-letter selector
- B-52 — `src/lib/members.ts` unit test coverage under the 80% target
- B-54 — `sendEmail()`'s `_bulkMemberSend` option is dead code
- B-55 — `src/lib/club-files-queries.ts` under the 70%+ unit-coverage floor
- B-61 — Newsletter self-service unsubscribe

**Watching / needs info**
- B-56 — Club Files admin list shows "Uploaded {date}" with no uploader name
- B-76 — Live public-form spam guard can't protect membership applications from a burst-leading/isolated bot submission
- B-80 — Aged-fund guardrail resets the clock on inter-fund transfers

**Likely obsolete — verify and close**
- B-01 — Ledger user's guide built into the treasury page
- B-05 — Reconciliation matching grid shows no preview of what a bank line is matched to
- B-14 — Board-adoption capture for Ledger budgets
- B-16 — Standalone ledger-category management surface
- B-17 — Cause-level budget detail: cause-tagged line items under a category (Increment A)
- B-19 — Cause-level budget-vs-actual
- B-21 — Dedicated rename endpoint for cause-line budget rows
- B-25 — Enter the approved FY2025 budget
- B-26 — Club/Administrative fund budget: missing rows + missing categories
- B-29 — Budgeting page restructure: Income/Expense sections + inline add/remove
- B-30 — Explicit transaction → budget-line link
- B-31 — Printable budget as a mailed review document
- B-35 — Cause-line label lost when amount then label are committed back-to-back
- B-39 — Adopt-version confirm dialog should render as destructive
- B-40 — State authoritative status on the member-facing governing-document page
- B-42 — Proposal decision email shows a raw status enum instead of a human label
- B-45 — Email the donor acknowledgment letter, instead of only printing it

---

## Now

- [x] **B-172 — Itemized sweep: copy each Zeffy gift into the Foundation, validate the total, mark the Foundation rows as swept.**
  (added 2026-10-12 from Chris; **priority: HIGH — next up after the Santa's Workshop session with the chair**; needs Phase 1)
  **Structure confirmed 2026-10-12 (user):** one Zeffy organisation for both entities, paid out to the Club's bank; every Zeffy dollar (tickets, donations, White Cane) lands in Public Funds first and only the Foundation's share is swept, so the itemized sweep below is the normal path for all online money, not an edge case. A Santa's Workshop payment can carry a `ticket` item (Club) and an `additional_donation` item (Foundation gift) in one Zeffy payment; the Zeffy webhook/API (DECISION-123) exposes both item types, which is what makes the per-gift copy possible without re-keying. **Note (2026-10-12, Slice 1):** `sw_orders.amount_cents` holds the whole payment; the extra-donation share is not yet its own column, but the raw payment payload (with per-item amounts) is kept in `zeffy_events` for mapped campaigns, so a later increment can derive it. B-172 should read item amounts from the Zeffy payload or add the column before the sweep is itemized.
  **Today:** a sweep is one Transfer/Sweep pair (DECISION-058): one Activity expense leg and one lump Foundation Charitable income leg for a typed total, with a minute reference. Everything known about the individual gifts (donor, party, date, memo, cause, category, payment method, Zeffy id) lives only on the Club Activity rows; the Foundation's register receives one anonymous lump. So the Foundation, which is the receipt issuer (DECISION-112, receipts follow the issuer), its donor history, acknowledgments, and the 990 cannot see the gifts that actually make up the transfer, and the treasurer re-keys or loses that detail.
  **Wanted:** (a) the Foundation Charitable rows carry the **same information a hand-entered Foundation gift carries** (donor, party, date, amount, category, cause, memo, payment method, acknowledgment eligibility); (b) a sweep is built by **selecting the unswept Activity gifts and copying each one into the Foundation as its own income row**, not one lump, then **showing and validating the total**, which becomes the single physical bank transfer (one Activity expense leg and one Foundation bank-side credit matching the real transfer); (c) a **"swept" marker** on the Foundation rows, linking back to the source Activity row and the sweep batch, so they can be selected together and reconciled as a group against the one bank credit; (d) **rename the Activity fund to "Public Funds" (DECIDED 2026-10-12, Chris)**, with the fund description noting it is the Lions International "Activities account" so the LCI term stays findable. The display name is data (`ledger_funds`); the `kind = 'activity'` value is a code enum consulted by `ledger-transfer-policy.ts` and `ledger-fund-move-policy.ts`, so rename the name, never the kind. The phrase "Activity Fund" is also hard-coded in user-facing strings across 12 source files (33 lines, mostly move/delete denial reasons in `ledger-correction.ts` and the Treasury guide), plus CLAUDE.md and the release notes; the UI copy must read the fund's stored name or be updated in the same release, or the dialogs will name a fund that no longer exists. Production rename is a data write and goes through an audited path or the admin fund editor, never hand SQL; (e) **the Activity fund carries the same categories and charitable setup data as the Foundation's Charitable fund** (added 2026-10-12): categories are scoped per entity and fund kind (`ledger_categories.entity_id` + `fund_kind`), and the Foundation's income categories carry `counts_as_giving`, `ack_not_required` and the 990 line, so today a gift keyed into Activity cannot be described the way the Foundation would describe it. Populate the Club's Activity catalog with the same income categories, causes, acknowledgment flags and 990 lines so the gift is complete at entry and the copy is a straight field-for-field mapping.
  **Phase 1 must settle:** (1) double-counting — the same dollar is income in Club Activity and in Foundation Charitable, and itemized copies make B-34(b)'s roll-up problem worse, so either the consolidated roll-up eliminates swept pairs or the Activity rows are structurally pass-through rather than income; (2) which side the acknowledgment issues from, and that a copied Foundation row never produces a second receipt for a gift already acknowledged; (3) bank reconciliation — the Foundation's bank statement shows ONE credit per transfer, so N itemized Foundation rows must match that one bank line as a group (relates to B-23, batch-match on the Monday lump payout; B-104 for the pointer work); (4) Zeffy fees and tips, if the transferred amount differs from the sum of gifts; (5) idempotence — a gift can be swept once, a sweep batch can be re-opened or voided only through an audited path, and the existing sweep launcher (`sweep-prefill-launcher.tsx`) and `?sweepFrom=` deep link are folded in, not left as a second path; (6) over-threshold approval applies once to the batch (DECISION-058 pair rule), with a minute reference once per batch, not per gift; (7) sequencing with B-120 (Zeffy import creates the Activity rows with Zeffy ids, which is what makes selecting "unswept gifts" reliable) and with B-34(a)'s dedicated categories (`Zeffy Donations` / `Transfer to Foundation` / `Transfer from Club`). (8) how the two catalogs stay in step — two hand-maintained lists drift (the DECISION-082 lesson), so either a seeded mirror with a `mirrors_category_id` link the copy follows, or one shared definition both entities read; the copy must refuse an Activity category with no Foundation counterpart rather than fall back to `Public donations`. Schema will need at least a batch table, a swept-from pointer on the Foundation row, and the category link; migrations idempotent as always.
  **Status 2026-10-17 (Phase 3 complete):** designed in `docs/work-log/2026-10-16-itemized-sweep-public-funds.md` and cut into three increments, each with its own work-log: Inc 1 rename + category mirrors + donor on Public Funds income (`2026-10-17-itemized-sweep-inc1-rename-and-mirrors.md`, ships alone, migration), Inc 2a sweep batch core (`...-inc2a-sweep-batch-core.md`, migration), Inc 2b builder, void, closeout and retirement of the lump path (`...-inc2b-sweep-batch-ui.md`, no migration). DECISION-126 and DECISION-127 (Proposed). The batch-table idea above is superseded: the leg's id is the batch id (DECISION-126). Follow-ups B-190 to B-197 below. Not checked off until Phase 6 of Inc 2b.
  **Status 2026-10-17 (Inc 1 at release prep):** Inc 1 ships as **v1.99.0** (rename via the stored name, Foundation counterparts for Public Funds income categories, donor on Public Funds income, the Foundation-bound hint, label-driven denial wording). Phase 5 PASS, Phase 6 SHIP WITH NOTES; DECISION-127 Resolved for Inc 1, DECISION-126 stays Proposed until the B-172-wide Phase 6. Its notes N1 (lump-era copy made true) and N2 (stray "Public Funds" literals removed, scan widened) landed before release, so the stray-literals item the analyst proposed is **not** filed. Inc 2a and 2b are open (2a next). The user's post-deploy step is the rename in Edit fund at `/admin/ledger/activity`. **Awaiting the user's confirmation before 2a:** the prior-year sweep default (a `ledger.manage` holder may sweep a prior-year gift with a typed reason, refused once the Foundation's IRS filing for that year is `filed`). Follow-ups B-198 and B-199 filed from the Inc 1 Phase 6; next free id **B-216** (B-206 to B-208 filed from the B-172 Phase 6; B-204 and B-205 filed from the Inc 2b Phase 5; B-200 filed 2026-10-19 for the migration-only indexes a schema push drops on a dev branch, production verified intact; B-201 to B-203 filed from the Inc 2b Phase 3 confirmation).
  **Status 2026-10-19 (Inc 1 shipped as v1.99.0; 2a Phase 3 confirmed):** the Public Funds rename and the three online-money categories are done in production (fund renamed, `Public donations`, `White Cane` and `Zeffy Donations` active, `Zeffy Donations` mirrored to the Foundation `Public donations`). The 2a design was confirmed against the as-built Inc 1 with eleven amendments (`docs/work-log/2026-10-17-itemized-sweep-inc2a-sweep-batch-core.md`, "Phase 3 — Confirmation"; DECISION-126 amended, still Proposed). The prior-year sweep default stands. Implementers in order: database-admin, api-developer (two passes), qa; 2b follows in the same worktree.
  **Status 2026-10-19 (2a+2b at release prep):** Increment 2a Phase 5 qa PASS and Increment 2b Phase 5 qa PASS (no defect in either diff; live checks S3 to S13 and S14 to S25 observed, figures recorded in DECISION-126); the B-172-wide Phase 6 is SHIP WITH NOTES, the notes filed as B-206 to B-208 (the orchestrator is filing them; B-204 and B-205 came from the 2b Phase 5, so the follow-ups from this work run B-190 to B-208). DECISION-126 is Resolved. 2a and 2b ship together, because the lump path closes with the builder, as **v1.100.0** (`docs/release-notes/v1.100.md`). The release gate is the deferred e2e set on `:3000` at `/pre-push`: `ledger-approvals-cosign` past L10, the two Google-button tests in `ledger-approvals-history` (B-198), and the four specs 2b qa did not run. Still unmeasured: the production time of a pending create (the first batch over the threshold records it) and the live 8 p.m. Eastern boundary. The treasurer's first-batch checklist and the open B-199 items are in the release notes. **B-172 is checked off when the release lands**, not before.

- [ ] **B-33 — Decouple "supports cause/line-item breakdown" from `countsAsGiving`.**
  (added 2026-07-29, from a books-cleanup review finding #3;
  priority: medium — needs Phase 1) Today `isCauseEligibleCategory` = `expense && countsAsGiving`,
  and `countsAsGiving` *also* drives `/members/impact` giving-by-cause (`bucketGivingByCause`). Chris's
  rule "Rudolph expenses should be for a cause, storage should not" breaks the coupling: Rudolph Run
  event costs need cause/line-item breakdown (multiple vendors) but must **not** count as
  philanthropic giving (that would inflate impact reporting with event-vendor invoices). Add a
  separate cause-breakdown-eligibility concept (e.g. a `supportsBreakdown`/`causeEligible` column, or
  make eligibility an explicit per-category opt-in) independent of `countsAsGiving`, so a non-giving
  expense category can be itemized without appearing in giving reports. Then: Rudolph = eligible +
  not-giving; Storage/Operations = neither (stays lump-sum); Charitable donation out / Grant out /
  Scholarships = both. **Cause value for event costs (DECIDED 2026-07-29, Chris):** reinstate a
  dedicated **"Fundraising / Event Costs"** cause — *not* Community & Civic, which would pollute a
  real beneficiary cause and muddy `/members/impact`. (The taxonomy had dropped "Fundraising event
  costs" via `isValidBudgetCause`; this brings back a clean, purpose-named cause for it.) Sequenced
  with/after B-29 (it only changes *which* categories show "+ add cause", not the restructure
  mechanics) and feeds B-31 (print) + T-25 (category cleanup). Does not block B-29.
  **Priority note (2026-09-05):** Rudolph Run is the club's December event — its costs will start
  hitting the books soon, and without this fix they either can't be itemized by vendor or wrongly
  inflate giving totals. Confirmed still unbuilt: `isCauseEligibleCategory` (`src/lib/ledger.ts:617-619`)
  still takes `countsAsGiving` directly, no separate eligibility column exists, and no "Fundraising /
  Event Costs" cause string exists anywhere in the codebase.

- [ ] **B-34 — Explicit inter-fund transfers (Zeffy pass-through: Club Activity → Foundation).**
  (added 2026-07-29, from the same books-cleanup review, §G6;
  priority: medium — needs Phase 1) Zeffy is wired to the **Club** bank account, so online public
  donations land in the Club's **Activity fund** and must transfer to the **Foundation**. Chris wants
  this modeled **explicitly**, not via `Public donations`/`Misc`. Minimum: dedicated categories
  `Zeffy Donations` (Activity income), `Transfer to Foundation` (Activity expense — collapse the
  existing `Donations to Foundation` into it), `Transfer from Club` (Foundation income, NOT
  `Public donations`). The real design question: whether a transfer is just a **pair of ordinary
  entries in explicit categories** (simplest) or a **recognized "transfer" type** that auto-pairs the
  two legs and is **eliminated from any consolidated/org-wide income roll-up** (the same dollar is
  income in two funds, so a naive total double-counts). Also retroactively re-files the
  "tailtwisting transfer" currently booked as Foundation `Public donations`. Keep the Activity fund
  as a **zeroed-out balanced pass-through** (don't retire it — corrects an earlier §G3 draft). Pairs
  with T-25 (category cleanup) and the "no Miscellaneous" cleanup (§G7).
  **Update 2026-07-29 (v1.51.0):** the transfer/**sweep** *mechanism* is now SHIPPED (account-to-account
  transfer + cross-entity Club Activity→Foundation sweep, deny-by-default directional allow-list,
  pair-aware over-threshold approval — see `docs/work-log/2026-07-29-ledger-account-transfers.md`,
  DECISION-058). **Remaining B-34 sub-scope, still open:** (a) dedicated transfer categories
  (`Zeffy Donations` / `Transfer to Foundation` / `Transfer from Club`) — the shipped sweep defaults the
  Foundation leg to `Public donations` with an override picker, so this is now a category-catalog task,
  not a code task; (b) **eliminating paired transfer legs from any consolidated/org-wide income
  roll-up** (the swept dollar is income in two funds — a naive cross-entity total double-counts; the
  sweep is a new vector for this and it is NOT handled yet); (c) retroactive re-file of the
  tailtwisting transfer.
  **Priority note (2026-09-05):** the remaining scope — a naive consolidated income total
  double-counting swept dollars — is a real correctness risk for any org-wide total pulled during
  Form 990 preparation (filing season, due Nov 15). Worth confirming with the treasurer whether the
  990 workflow ever reads a consolidated (not per-fund) income figure before deciding how urgently to
  fix this specific sub-item vs. the lower-urgency category-catalog cleanup.

- [x] **B-38 — Publish the club constitution and by-laws on the site.** (added 2026-08-08, from Chris;
  **partially answered 2026-08-08** — member-portal placement and format decided, see
  `docs/work-log/2026-08-08-meeting-minutes.md` ADDENDUM 2: folded into the renamed Minutes tile,
  scan hosted as-is. **Resolved 2026-08-09:** members-only, NOT public. Transcription is complete and verified
  (`docs/club-constitution-and-bylaws.md`). The website version becomes AUTHORITATIVE once live.
  **Delivered 2026-08-09** → `docs/work-log/2026-08-09-governance-document-versioning.md` — SHIP WITH
  NOTES. Versioning/diffing/adoption infrastructure is built and verified end-to-end (real
  concurrency, permission, and pending-version adversarial testing); production has **not yet been
  seeded** — `pnpm tsx scripts/seed-governance-document.ts --apply` against `PROD_DATABASE_URL` is a
  deliberate, separate, human action the treasurer still needs to take before any member can read the
  by-laws in the app. See that work-log's Phase 6 for the full note list.)
  Make the club's governing documents available rather than living in someone's files. Open questions
  for whoever picks this up: **public or members-only** — Lions International's own constitution and
  by-laws are public documents and many clubs post theirs openly, but the board may prefer
  members-only; **format** — a rendered page (searchable, linkable by article/section, consistent with
  the site) versus a PDF upload (matches the printed document the board approved and is what gets
  amended); and **amendment history**, since a constitution is amended by vote and the version in
  force on a given date can matter. Pairs naturally with the meeting-minutes work
  (`docs/work-log/2026-08-08-meeting-minutes.md`) — amendments are adopted *in* minutes, so the two
  records reference each other, and both are governance documents with retention expectations.
  **Priority note (2026-09-05):** re-checked as of this reorganization — `docs/work-log/2026-08-09-governance-document-versioning.md:2979`
  still reads "I found no evidence in the repo that `scripts/seed-governance-document.ts --apply` has
  been run against `PROD_DATABASE_URL`," and no later work-log or decision records that it has since
  run. Everything else about this item is done; this is a single command, blocking a fully-built
  feature from having any effect for members. Whoever holds `PROD_DATABASE_URL` access should run it
  (or confirm it's already been run outside this repo's paper trail) — this is the highest
  effort-to-impact item in the whole backlog.

- [ ] **B-47 — Receive Resend delivery webhooks, so a bounce is visible.**
  *(Raised 2026-08-12, from the acknowledgment-letter Phase 1.)*

  **The gap, stated precisely,** because it is easy to think retry already covers it:
  `sendEmail()` retries 3× in-request and, on failure, marks the row `failed` with the error
  and a `next_retry_at`; `/admin/email-queue` re-sends those. That covers **Resend refusing
  the message** — API error, bad key, malformed request. It works and is not the problem.

  A **bounce is a different event**. Resend *accepts* the message, returns success, and the
  row goes to `sent`. Minutes or hours later the recipient's server rejects it: dead address,
  full mailbox, domain gone. That is asynchronous and after the request has ended. Resend
  knows; **this codebase has no webhook receiver anywhere**, so it never hears. Retry cannot
  help, because there was nothing to retry.

  **Why it matters most for acknowledgments.** A donor acknowledgment is a tax document. A
  mistyped address produces a row that says `sent` and a donor with no valid receipt, and
  nothing anywhere contradicts it. The same is true, less severely, of dues reminders,
  reimbursement notifications, and minutes.

  **Shape of the fix:** one public route handler receiving Resend's `email.delivered`,
  `email.bounced` and `email.complained` events (signature-verified), matched back to the
  `email_queue` row, plus a status column and a visible state on `/admin/email-queue`.
  Small — one endpoint, one column — and it improves **every** email in the app rather than
  one feature. Prerequisite for treating an emailed acknowledgment as reliable.
  **Priority note (2026-09-05):** B-45 (email the donor acknowledgment letter) has since
  **shipped** — `src/app/api/admin/ledger/acknowledgments/letters/email/route.ts` exists and is
  tested, so the club is now actually emailing tax receipts in production. That makes this gap
  live risk, not theoretical, right in the middle of Form 990 filing season (due Nov 15) when
  donor-receipt accuracy is under the most scrutiny.

- [x] **B-41 — Carried-forward admin-permission gaps from DECISION-083's 22-area audit, not fixed,
  not blocking.** (added 2026-08-09, Phase 6 of
  `docs/work-log/2026-08-09-governance-document-versioning.md`, priority: idea — needs Phase 1)
  Three items surfaced by the audit and explicitly deferred as out of scope for that pass: (1)
  `/admin/sync-log` shows Google-Group sync history including real member email addresses to any
  `ADMIN_DASHBOARD` holder, with no dedicated permission key — genuinely PII-adjacent, pre-existing,
  unaffected by DECISION-082/083's own fixes. (2) `/api/admin/members/export/route.ts` has the same
  standalone-`REPORTS_EXPORT`-only gating shape the newsletter export had before DECISION-083 fixed
  it (not live-exploitable today since `reports.export` currently implies `admin`/`board_member`
  only, but the same shape). (3) The admin dashboard's "Newsletter Subscribers" stat card links to
  `/admin/newsletter`, which doesn't exist — should point to `/admin/subscriptions`. Logged here so
  they aren't lost, per that decision's own note.
  **Priority note (2026-09-05):** re-checked — sub-item (3) is **already fixed** (`src/app/(dashboard)/admin/page.tsx:177`
  now links to `/admin/subscriptions`); sub-items (1) and (2) are both still exactly as described
  (`sync-log/page.tsx` has no `hasFeature()` call at all, only a bare `auth()` check; the members
  export route still gates on `REPORTS_EXPORT` alone). **Moved to Now** (elevated from the original
  "idea — needs Phase 1" framing): sub-item (1) is not a hypothetical — it's a live, real exposure of
  member email addresses to any admin holding a single unrelated permission, and it's a
  deliberately-allowlisted exception (`NO_PAGE_GATE_ALLOWLIST` in
  `src/lib/admin-page-feature-gates.test.ts` explicitly names `"sync-log"`), not an accidental gap
  the build would catch on its own. The fix is small — one new `FEATURES` key bound to
  `admin`/`board_member`, remove the allowlist entry — and shouldn't wait for a routine security
  review to notice it again.
  **Closed 2026-09-05 — `docs/work-log/2026-09-05-b41-sync-log-permission.md` (bug-fix variant,
  Phases 1–3 skipped, root cause and rationale documented in the work-log).** Sub-item (1): new
  `FEATURES.SYNC_LOG_VIEW` (`sync_log.view`) bound to `admin`/`board_member`
  (`drizzle/migrations/0100_sync_log_view_permission.sql`); `/admin/sync-log`'s `ADMIN_NAVIGATION`
  item now declares it and the page gates on it; removed from
  `NO_PAGE_GATE_ALLOWLIST`. Sub-item (2): `/api/admin/members/export/route.ts` now gates on
  `hasAnyFeature([MEMBERS_EDIT, REPORTS_EXPORT])`, mirroring DECISION-083's newsletter-export fix
  exactly. Sub-item (3): confirmed already fixed pre-existing, no code change.

- [ ] **B-58 — Choose and ship the new homepage hero tagline.** *(Raised 2026-09-04, site-review
  Batch 5 — flagged for the immediate future.)* The current line ("Helping our community thrive
  through service and care") is generic. Three grounded replacements are drafted in
  `docs/work-log/2026-09-04-site-review-fixes.md` (Batch 5, item 7):
  1. "From the Rudolph Run to eyeglass recycling bins across town, we turn small acts into real
     community impact."
  2. "Scholarships for local students. Eyeglasses for neighbors in need. One Lions Club, eight
     causes, since 1928."
  3. "Fun runs, food drives, and eyeglass drop-offs — see how Westerville Lions shows up for
     this community all year long."
  The club picks one (or supplies BioBlitz copy — that program couldn't be verified in the repo
  and was deliberately left out). One-line change in `src/app/page.tsx` once chosen.

- [ ] **B-60 — Trust-content follow-ups from the site review.** *(Raised 2026-09-04/05.)*
  1. Club review of the /privacy page text — it shipped Claude-drafted (flagged in the
     2026-09-04-site-review-fixes work-log) and should be read by an officer.
  2. Confirm the Foundation's legal name against the IRS determination letter:
     `ledger_entities` says "Westerville Lions Foundation"; every donor-facing letter and the
     new /donate copy say "Westerville Lions Club Foundation". Fix whichever is wrong.
  3. Verify the mobile audit's "13×13px consent checkbox" on /join on a real device — the
     element doesn't exist in the codebase; likely a stale finding, but confirm and close.
  **Priority note (2026-09-05):** item 2 (legal-name mismatch) is worth resolving before Form 990
  filing season closes out, since the Foundation's legal name should be unambiguous across donor
  receipts and any filing paperwork.

- [ ] **B-62 — Add www.westervillelions.org in the Vercel dashboard.** *(Raised 2026-09-04.)*
  Not a code change. The `www` DNS record points at Vercel but no cert covers it, so
  `https://www.westervillelions.org` shows a browser security error. Add the domain to the
  Vercel project (issues a cert and 308s to the apex). Five minutes, needs dashboard access.

- [ ] **B-63 — `ackNotRequired`-category acknowledgments never generate a letter, even by request.** *(Raised
  2026-09-22, Phase 6 of `docs/work-log/2026-09-22-donor-worklist-and-any-amount-ack.md`.)*
  `generateAcknowledgmentLetters()` / `listGeneratableAcknowledgments()`
  (`src/lib/ledger-acknowledgment-letter-queries.ts`) hard-exclude any acknowledgment whose
  transaction's category is flagged `ackNotRequired`, regardless of amount and regardless of
  whether an acknowledgment record was deliberately created via `typeOverride`. This was already
  true today for $250+ gifts in those categories (grants, race entries, pooled fundraiser
  deposits, internal transfers) — it is pre-existing behavior, not a regression. It became more
  reachable with the 2026-09-22 ticket above, where the Treasurer's own scoping decision ("any
  income category should be considered") now lets him link a donor and record a courtesy
  acknowledgment against a gift in one of these categories — and that acknowledgment will then
  silently never appear on `/admin/ledger/donors/letters`. Three separate phases of that ticket
  (tech-lead, ux-developer, qa) each recommended logging this and none did, which is why it's
  showing up here three weeks later instead of the day it was found. **Needs the Treasurer's
  decision**, not an implementation default: should `ackNotRequired` mean "never generate a letter"
  (current, silent) or "not legally required, but generate on request" (a real code change to stop
  hard-excluding a category once an acknowledgment record already exists for it)? Until decided, he
  should be told directly that acknowledgments he records against these categories won't show up in
  Generate Letters.

- [x] **B-108 — Paid reimbursements must be reconcilable and correctable.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-1; audit priority P0; audit top-10 rank 1)
  **Verify first (code reading only; no live DB was queried).** The pay route inserts the ledger row with no `bankAccountId` and no `checkNumber` and stamps it approved-and-locked. `getCandidateTransactionsForMatching()` requires `bankAccountId = session account`, so the row can never appear as a match candidate, cannot be edited to add the account, and the bank's check line is left unmatched. The likely workaround, "create from bank line", would record the expense twice. Before scheduling, run a read-only query for `ledger_transactions` rows with a linked `ledger_reimbursements.ledger_transaction_id` and a NULL `bank_account_id`, and for expense rows created from a bank line that duplicate a reimbursement's amount and date. If no reimbursement check has cleared yet, the fix is preventive rather than corrective.
  **Fix shape:** (a) the pay dialog collects the bank account (default pre-selected, as the transaction form does) and check number, and the route writes both; (b) a narrow, allowlisted, audited carve-out in the approved-row lock (modelled on DECISION-099's `donorId` carve-out) lets a `ledger.record` holder set `bankAccountId`/`checkNumber` on a reimbursement-derived row that has none, so existing rows can be repaired without a script; (c) decide whether a paid reimbursement may be corrected (category, date, method) through an audited edit instead of an offsetting entry. None of this may change a closed session's arithmetic.
  **Related:** B-85 (the missing reverse marker; only notes the symptom). Repair today is the `backfill-bank-account.ts` script or SQL. Audit rows M10, M17, R3, R4. Needs Phase 1.
  **Shipped v1.88.0 (2026-10-02):** docs/work-log/2026-10-02-reimbursement-reconcilable.md, DECISION-114. The two Oct 1 production rows are repairable from the register with "Add bank account".

- [x] **B-111 — Treasurer permission baseline: bind or split `ledger.manage`, fix two gating mismatches.**
  **Shipped v1.88.0 (2026-10-02), work-log `2026-10-02-treasurer-permission-baseline`, DECISION-115.** `ledger.manage` bound to `treasurer` (bind, not split); both gating mismatches fixed; follow-ups B-136 to B-140 filed.
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-4; audit priority P0, mostly a role-binding decision; audit top-10 rank 2)
  `ledger.manage` is bound to `admin` only, so a non-admin `treasurer` cannot reopen a reconciliation, edit a fund, manage categories, change settings, add a compliance filing, waive a receipt, move a reconciled or prior-year entry, or delete a donor. (Today's treasurer is presumably an admin, which hides all of this; audit open question 1 is whether the successor will be one. If yes, this item shrinks to the two gating fixes below.) Decide which of those abilities the `treasurer` role should hold by default and either bind `ledger.manage` to `treasurer` in a migration or split it into narrower keys (for example a corrections key versus a destructive-admin key). In the same change fix two mismatches: (1) the budget page "+ Add category" button is shown to `budget.edit` holders but `POST /categories` requires `ledger.manage`, so the treasurer and budget_committee get a 403; (2) the Email Queue nav entry carries no `requiredFeature` while its page requires `admin.users` (the access fix is B-122). Add a test that every control rendered for a permission is accepted by the server for the same permission. Widening a nav permission widens proxy access (CLAUDE.md, Admin-Area Protection): confirm every page under a widened segment gates independently. **Related:** B-97 (inconsistent record-versus-manage gate for prior-year deletes), B-16 (standalone category management, listed in the obsolete tier). Audit rows Y7, Y9, M5, H5. Needs a Phase 1 role-binding decision from the treasurer.
  **Amendment (2026-10-01, Phase 6 of the cross-entity work-log):** Add: cross-entity Move, and the Reopen step its checklist depends on, both need `ledger.manage`, so a successor on the `treasurer` role alone can read the checklist but cannot act on it. Someone with production access should confirm the current treasurer's account also holds `admin` (QA only read the dev role table).
  **Confirmed 2026-10-02 (treasurer):** next year's treasurer will probably NOT be an admin, so this is the first handover item to build; B-108 second.

---

## Soon

- [ ] **B-248 — Create transaction: warn when the row already has an unmatched entry of the same amount.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`, Phase 1; medium) When the bank row already has an unmatched entry of the same amount (including a suggested pair), say so in the dialog before the treasurer records a second one. Today only paid reimbursements are warned about.

- [ ] **B-242 — Refuse amount or flow edits and deletion of a transaction matched in an open reconciliation session.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; priority: should-do)
  The edit and delete routes only refuse a bank-account change for a row matched in an open session. Close re-checks the match and refuses (DECISION-135 item 7), but the treasurer finds out late. Refuse at PATCH, DELETE and split with a plain "unmatch it first". **Include the edit-just-before-Close gap:** PATCH and split read the row unlocked and write by id, so a request that reads before a Close commits can still change a just-reconciled row. It predates DECISION-135; measured 2026-12-25 with both requests sent at the same moment: 6 of 20 runs. The fix is to pin "not reconciled" inside the UPDATE (or re-read under `FOR UPDATE`), without taking a session lock.

- [ ] **B-239 — Turnstile on the public RSVP form.**
  (added 2026-12-23 from `docs/reviews/2026-12-23-security.md` L9; low)
  The contact, newsletter, membership and registration forms check Turnstile; the guest RSVP form does not. Add the widget to `public-rsvp-form.tsx` and verify the token in the route for signed-out requests only, using `verifyTurnstile()`.

- [ ] **B-240 — `ack-queue-workflow.spec.ts` leaves its rows behind.**
  (added 2026-12-23; test hygiene)
  Teardown deletes the transaction with no `reason`, so the route answers 400, and it would refuse a sent acknowledgment anyway. Every run leaves one 2096-08-15 row in the dev database, and a run that stops early makes the next one fail on two matching rows. Match rows by this run's own transaction, and clean up directly in the database.

- [ ] **B-238 — Measure the sweep's two unmeasured pieces.**
  (added 2026-12-21 from `docs/work-log/2026-12-21-sweep-select-and-confirm.md` Phase 6, DECISION-133; priority: should-do, low effort)
  The empty state "N gifts are waiting for their bank deposit to be matched" is pinned only by static-markup tests, because the shared dev database always has a ready gift; give it a deterministic e2e. After the first entries-first sweep on production, confirm in the next Club reconciliation that the unmatched leg appears as an outstanding payment (`reconciliation-outstanding.ts`) and record the observation in DECISION-133's residual risks.

- [ ] **B-233 — "Waiting for the bank transfer" list on the sweep page, and an optional reminder.**
  (added 2026-12-21 from `docs/work-log/2026-12-21-sweep-select-and-confirm.md`, DECISION-133; priority: should-do, after the entries-first sweep has run once on production)
  A sweep now posts the entries before the money moves, so a batch whose leg has no row in `ledger_reconciliation_matches` is an unmade or unconfirmed transfer. List those batches (derived, no column) at the top of `/admin/ledger/sweep` with the instruction card and age, as a read export beside `listSweepCandidates`; update the page-imports pin in `ledger-sweep-consolidation.test.ts` (the page imports exactly three names today). Optional: an email nudge after N days (a notice, not a durable-claim path), and a derived `isSweepLeg` so the reconciliation picker can label the leg as a sweep (never by sniffing the memo). Until then the batch dialog's "Not yet matched" line and the outstanding-payment list at the next Club reconciliation are the backstops.

- [ ] **B-234 — Default the sweep's From account from the selected gifts, and refuse a mismatch.**
  (added 2026-12-21 from the same work-log; priority: nice-to-have)
  This increment only warns (`gift_account_differs`) when selected gifts were deposited in a different Club bank account than the one the leg posts on, or have none. Default the From account to the gifts' common account and, if the treasurer wants it, refuse a mismatch rather than warn.

- [ ] **B-235 — Second non-blocking warning when the sweep leg would take the From bank account's book balance below zero.**
  (added 2026-12-21 from the same work-log; priority: nice-to-have)
  The new flow tells the treasurer to move real cash, so a leg that overdraws the account's book balance is worth a line in the review (`accountBookBalance()` in `ledger-fund-move-preview.ts` exists). Same shape as the Public Funds warning: figures in the payload, signed, never recomputed in the UI.

- [ ] **B-236 — Remove `LEGACY_IGNORED_KEYS` from the sweep parsers one release after this ships.**
  (added 2026-12-21 from the same work-log; priority: must-do, small, with the release after the one that ships DECISION-133)
  `bankAmountCents`, `boardMinute` and `priorYearReason` are accepted and ignored by `parseSweepPreviewBody` and `parseSweepCreateBody` so a browser tab open across the deploy gets a clear 400 `invalid_amount` instead of `invalid_body`. Delete the constant, its allow-list entries and the three tests that pin it; the consolidation scan then loses its one carrier exception.

- [ ] **B-237 — Use `bankAccountLabel()` in the four other hand-spelled bank-account labels.**
  (added 2026-12-21 from the same work-log; priority: nice-to-have, no behaviour change)
  `bankAccountLabel()` in `src/lib/ledger.ts` (added by the sweep change) replaces the `name (…last4)` template in the sweep page and `getSweepBatchDetail`. Migrate `new-reconciliation-session-form.tsx` and the three spellings in `transaction-form.tsx`.

- [x] **B-210 — Santa's Workshop: copy scenes into another session.** (shipped v1.102.0; storyline preview skipped)
  (added 2026-11-04 from `docs/work-log/2026-11-04-group-photo-scenes.md` Phase 6; priority: should-do, **before Dec 14**)
  Slice B of the scenes feature (DECISION-128). A "Copy scenes from another session" control on the Scenes card (title, caption, order; only into a session with no scenes), written by `scene-admin.ts` (the only writer of `sw_scenes`), and an "Include the N scenes" checkbox on Clone session (DECISION-129) calling the same `copyScenes(tx, …)` inside the clone transaction; the clone source scan that forbids scene imports changes in the same PR. Optional: a storyline preview. Until this ships, scenes rehearsed on the practice session are retyped into the real one.

- [x] **B-211 — Santa's Workshop: storybook PDF of the collage storyline.** (shipped v1.102.0; desktop Chrome print margins and iPhone Save to Files to check by hand before the event, with B-212)
  (added 2026-11-04 from the scenes Phase 1/6; priority: nice-to-have, **target Dec 11, hard stop Dec 16**; drop the button if it slips)
  Slice C: a print-styled `/santas-workshop/c/[token]/book` Server Component over `getCollage()` only (no db, photo-access or photo-store imports; its own noindex, no-referrer, force-dynamic), one scene per page, group pictures only (never portraits, check-in photos or names), live state only (redirect to the collage otherwise), "Save as PDF" via the browser print dialog with an iOS hint, and the privacy-page sentence "A copy you save stays on your device." No dependency.

- [ ] **B-212 — Santa's Workshop: real-phone checks of scene capture.**
  (added 2026-11-04 from the scenes Phase 5/6; priority: must-do **before the event**)
  No automated run covers: photos queued offline with a cached scene list; a scene deleted while its photos wait in the queue (expect them under "Other pictures"); iOS Safari "Choose a saved photo" with the scene picker. Record results in the scenes work-log. Also, from the storybook (B-211): print the practice storybook from desktop Chrome and confirm no URL, date or page number prints in the margins (the token link must never end up in a saved file); then Save to Files from an iPhone and record the page count and load time. If the margins print the URL, set the margin on the container instead of relying on `@page` (reopens Slice C at Phase 4).

- [ ] **B-213 — Santa's Workshop: numeric dates rejected as phone numbers in scene text.**
  (added 2026-11-04; priority: low)
  The contact-shape check in `scene-input.ts` rejects "12-19-2026"; "Dec 19, 2026" passes. Also the delete toast's moved-photo count includes superseded photos while the card count does not.

- [ ] **B-214 — Santa's Workshop storybook polish.**
  (added 2026-11-04 from the Slices B and C Phase 6; priority: should-do, **before Dec 16**)
  (1) Group pictures not placed in a scene never reach the book (DECISION-128, T5); say so on the book page and in the photos page's pre-publish summary (a count of unscened group photos), or decide after a practice run that an "Other pictures" page belongs. (2) A scene with more than six pictures overflows onto a second page with no heading: add a small "continued" label. (3) The book's `<main>` sits inside the layout's `<main>`: use a `div` or `section`. (4) Centre the closing page's text; reconsider the cover title.

- [ ] **B-215 — Santa's Workshop: test that a purged session offers no "Copy scenes".**
  (added 2026-11-04 from the Slices B and C Phase 6; priority: low)
  The session page passes no copy sources to the Scenes card when `publicPurgedAt` is set (post-QA fix); the server refusal is tested but the hiding is not. Add a source scan or one e2e assertion. The skipped storyline preview can ride along as an option.

- [ ] **B-217 — Read-only history of past board disbursement decisions.**
  (added 2026-11-21 from the large-payment-notification Phase 3; priority: low)
  Approvals were retired by DECISION-130; the data (`approved_*`, `rejected_*`, `board_minute`, `ledger_txn_cosigns`) is kept but nothing reads it. Add a read-only "Past board decisions" list on `/admin/ledger/compliance` (B-132 style), gated like the correction log, if the board wants to look back; decide at the same time whether B-159 (drop the table/columns) still stands. Also consider (default no): notify `board@` when a previously notified payment is deleted or its amount edited.

- [ ] **B-218 — Confirm the first production large-payment notice reaches board@.**
  (added 2026-11-21 from the large-payment-notification Phase 6; priority: medium)
  After the first real over-threshold payment post-deploy, confirm board@ received the "Large payment recorded" email (non-production blocks it by design, so only production can show it), and refine the `boardNoticeToast` "failed" wording if the club finds it unclear.

- [ ] **B-219 — Large-payment notice gaps: bank-line expenses, splits, upward amount edits.**
  (added 2026-11-21 from the large-payment-notification Phase 6; priority: low)
  The notice does not cover an expense entered from a reconciliation bank line, a split, or an upward amount edit after posting (a $100 row edited to $5,000 is silent). Accepted scope 2026-11-21; decide whether any should notify or whether an "amount edited past the threshold" notice is worth adding.

- [ ] **B-220 — Self-payment no longer caught on expenses and Transfers.**
  (added 2026-11-21 from the large-payment-notification Phase 6; priority: medium)
  The approval path refused self-decision; since DECISION-130 a recorder can post any amount to themselves with only the board@ email (which names the recorder) as a trace. Consider flagging the notice when the payee matches the recorder, or a monthly large-payments listing for the board. Reimbursements already refuse self-pay.

- [ ] **B-221 — Drop the Approvals-era leftovers after one release.**
  (added 2026-11-21 from the large-payment-notification Phase 6; priority: low)
  After one release with no rollback and a confirmed zero pending rows, drop the co-sign table, the pending paths in ledger queries, unused decision columns and `getEmailsForFeature` if unused. Fold into B-159; decide alongside B-217 (a reader for past board decisions).

- [ ] **B-222 — Make a legacy pending register row read-only.**
  (added 2026-11-21 from the large-payment-notification Phase 6; priority: low)
  If a pending row survives, the register still offers Edit and Delete on it. Limit it to read-only (or Delete with reason) so nobody edits money that can no longer be approved. Moot if the release gate reads 0.

- [x] **B-223 — Allow creating a ledger category while the budget is locked.** (built 2026-12-03, `docs/work-log/2026-12-03-category-create-under-locked-budget.md`)
  (added 2026-12-03 at the user's request, from `docs/work-log/2026-12-03-service-fees-categories.md`; priority: should-do, small)
  `POST /api/admin/ledger/categories` calls `assertBudgetUnlocked()` and returns 409 when the current year's budget is locked, so the treasurer cannot add a category from `/admin/ledger/settings/categories` for most of the year (both FY2026 budgets are locked; Service Fees and the eight Public Funds categories of 2026-11-05 had to be inserted on production by hand). A new category carries no amount (DECISION-044), so it cannot change an approved budget; it shows as an unbudgeted line. Proposed: the Settings → Categories "+ New Category" path (ledger.manage) skips the lock; the Guided Budgeting inline path keeps it, or skips it too since it also sends no amount. Phase 1 should confirm with the treasurer and the budget committee that a locked budget means "amounts frozen", not "category list frozen". Tests: create under a locked budget succeeds from Settings; budget amounts on a locked budget still 409.

- [x] **B-224 — e2e: Santa's Workshop console test fails on Zeffy's "requestStorageAccess: Permission denied".**
  (added 2026-12-03 from the v1.105.0 pre-push; priority: should-do, small) **Done 2026-12-11 (a1433fb):** the messages come from Google reCAPTCHA inside the Zeffy embed; the test now ignores any host but its own and waits for `load` instead of `networkidle`.
  `e2e/santas-workshop.spec.ts:105` ("no console error or CSP violation") fails on every run with four `requestStorageAccess: Permission denied.` errors while the page is in its open state with the Zeffy form embedded. The test already ignores messages located in a `zeffy.com` frame, so these carry another location (not identified; a standalone headless probe is refused by Zeffy's Cloudflare instead, so it does not reproduce outside the runner). v1.105.0 does not touch the page, its layout, the CSP or `next.config.ts`; classified as external and pushed. Fix: identify the message location and ignore Storage Access API refusals from the embed only, without weakening the CSP check.

- [ ] **B-226 — Santa's Workshop: confirm the crew app on a real old phone before the 2027 workshop.**
  (added 2026-12-19 from `docs/work-log/2026-12-19-crew-checkin-old-phone.md`; priority: should-do, before the 2027 practice run)
  v1.106.0 fixed typed sticker numbers, photo saving on phones whose storage refuses Blobs, and scan-from-photo without `createImageBitmap`, all reproduced under simulation only. Ask the 2026 volunteer the questions in that work-log (phone model, OS and browser version, the exact message), then run the old-phone flow by hand on that phone: type a number, take a check-in photo, scan from a photo. Also decide whether a live camera that never decodes needs a "Can't scan? Type the number" nudge after a few seconds.

- [x] **B-227 — e2e: two tests fail for reasons outside the app (date time-bomb, hard-coded port).**
  (added 2026-12-19 from the v1.106.0 pre-push; priority: should-do, small; **done 2026-12-21 in v1.108.0**: the clone source dates, the collage and family "photos arrive on" checks and the clone pickup now come from `futureIsoDate()` in `e2e/helpers/santas-workshop-crew.ts`; the security probe posts with `maxRedirects: 0` because the port 3000 came from the sign-in redirect built from `NEXTAUTH_URL`, not from the spec)
  - `e2e/santas-workshop-clone.spec.ts:94` expects no "This date has already passed." warning. Its source session's dates were in the future when it was written (the comment says 2026-11-04) and have now passed. Build the dates relative to today.
  - `e2e/admin-security.spec.ts:65` fails with `ECONNREFUSED ::1:3000` when the suite runs against `PLAYWRIGHT_BASE_URL` on another port. It passed on 2026-12-11 only because an unrelated server happened to be on port 3000. Find the hard-coded origin, likely in a helper or a sign-in callback, and use `baseURL`.
  - Both serial files skip their later tests after the failure: 18 tests in all.

- [ ] **B-225 — Reconciliation: a way to bring a late, back-dated bank row into its closed month.**
  (added 2026-12-03 from `docs/work-log/2026-12-03-reconciliation-out-of-period-rows.md`; priority: should-do, after the treasurer decides on the two rows below)
  Upload is one-shot per session, so a bank row the bank posted late with an earlier date (Administrative Checking +$104.00 dated 2026-09-21; a $20.00 Administrative → Foundation transfer dated 2026-10-01) can never be matched in its own month: it shows "Not in any reconciled month" in later sessions. Options: let a reopened session accept a second upload deduped against its existing lines, or let a later session adopt a specific out-of-period row. Needs Phase 1 with the treasurer.
  **Update 2026-12-25 (DECISION-135):** open and reopened months will accept further uploads (shipped in v1.110.0). A late row the statement's closing balance never included is still unsolved: adding it stops that month tying out.

- [ ] **B-229 — Drop `ledger_reimbursements.receipt_storage_key` and the one-release compatibility.**
  (added 2026-12-21 from `docs/work-log/2026-12-21-reimbursement-multiple-receipts.md`; priority: should-do, small; do after one release with no reads, confirm with `grep` that only the reader module names the column)
  Remove the column from `schema.ts` and the database, the reader's synthetic zero-rows fallback, the first-key dual-write in `createReimbursementWithReceipts`/`replaceReimbursementReceipts`, the legacy single-field branch of `parseReceiptKeysInput`, `legacy:` in the fingerprint, the `ReimbursementRow = Omit<...>` alias, and the scan test's legacy-column clause. **Keep migration 0118's column-exists guard** (the migration replays every deploy and must not reference a missing column). Add the drop as a new idempotent migration (`DROP COLUMN IF EXISTS`), after confirming every request has at least one receipt row (count, read-only).

- [ ] **B-232 — Bind an uploaded receipt key to its uploader.**
  (added 2026-12-21 from `docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` Phase 6; priority: later, optional hardening)
  Submit accepts any well-formed receipt key that exists, so a member who learned another member's key could attach that file to their own request and read it (QA residual C1; the same exposure existed with the single key, and keys are random UUIDs sent only to the uploader). Record the uploading user on the `ledger_receipt_files` row (or sign the key) and refuse a key the member did not upload; cover the admin upload route and the migrated legacy rows.

- [ ] **B-231 — Move the transaction-receipt and acknowledgment-letter routes to `receiptResponse()`.**
  (added 2026-12-21 from the same work-log; priority: low, duplication finding)
  `src/app/api/admin/ledger/transactions/[id]/receipt/route.ts` and `.../acknowledgments/[id]/letter/route.ts` still build the bytes `Response` by hand (identical headers). Replace both with `receiptResponse()` from `@/lib/receipt-storage` and empty the allowlist in `receipt-response-scan.test.ts`.

- [ ] **B-209 — Santa's Workshop sign-up page reads its dates and drop-off windows from the active real session.**
  (added 2026-11-04 at the user's request; priority: should-do, about a day; **start after the Nov 8 launch, week of Nov 9**, not before: the page is the one families hit on launch day and the real session does not exist until about Nov 5)
  Today `/santas-workshop` (and the workshop paragraph on `/privacy`) read the typed `WORKSHOP_2026` constant in `src/lib/santas-workshop/facts.ts` through `getPublicWorkshopFacts()` (`public-facts.ts`, the existing seam), and the session keeps its own copy of the dates and windows; nothing checks that they agree, so a date edited on the session does not reach the public page. **Quick version (this item):** `getPublicWorkshopFacts()` overlays `dropoffDate`, `photoDate`, `pickupDate` and `windows` from the single **active `kind = 'real'`** session onto the constant, and falls back to the constant when there is none, more than one, a database error, or the overlay fails `validateWorkshopFacts()` (Friday/Saturday/Sunday, consecutive days); a practice session is never read. Sign-up window (`registrationOpens`, `lastSignupDay`), price, pickup hours, place, beneficiaries and the Zeffy share link stay in code. The page stops being database-free (DECISION-120): keep it statically generated with a short `revalidate` (about 300 s, as `/white-cane`), never `force-dynamic`, and keep the static head and metadata state-independent (B-167 note above). Window labels come from the session (they must match the Zeffy answers) and the page formats times from `start`/`end`. **At most one active real session** (user, 2026-11-04): enforce it in the database with a partial unique index on `sw_sessions` (`kind = 'real' AND status = 'active'`, idempotent migration) plus a typed 409 on Activate naming the other active real session, so "the active real session" is never ambiguous; a practice session may still be active alongside it (a practice run can happen while the real session takes sign-ups). Needs a brief Phase 2 (the DB-free page invariant) and Phase 3. Tests: overlay from an active real session; fallback on none, two, practice-only, DB throw and invalid dates; the page source still has no `force-dynamic`. **Full version (a separate item if wanted):** sign-up window, price, share URL and an explicit "public" switch on the session, which needs new `sw_sessions` columns and admin form fields.

- [ ] **B-171 — Campaign saves do not refresh the cached `/donate` page for up to an hour.**
  (added 2026-10-12 from `docs/work-log/2026-10-11-white-cane-page.md`, go-live section; priority: should-do, small)
  `/donate` is statically generated with `revalidate = 3600`, and the campaigns admin (create, edit, activate, reorder) never calls `revalidatePath("/donate")`, so an admin who adds a campaign sees nothing on the live page for up to an hour and assumes the save failed (it happened with the White Cane 2026 row on 2026-10-12; the row was correct). Fix: call `revalidatePath("/donate")` (and `/campaigns` if it reads the same table) after every campaign write; keep the hourly revalidate as the backstop. Also tell the admin on the save toast that the public page updates within a minute.

- [ ] **B-169 — `ZeffyEmbed` moves focus into the dialog on open and returns it on close.**
  (added 2026-10-11 from `docs/work-log/2026-10-11-white-cane-page.md`, Phase 3 ruling 2; priority: should-do before next year's White Cane campaign)
  `src/components/campaigns/zeffy-embed.tsx` is shared by `/donate` and `/white-cane`. The dialog has `aria-modal`, an accessible name and Escape, but does not move focus into the dialog on open or return it to the trigger on close, so a screen-reader user who taps Give stays on the page behind the modal. The White Cane page (a blindness fundraiser) carries a plain "open the form in a new tab" link as the accessible path meanwhile. A change to the shared component reopens Phase 2 for `/donate`; under ~30 lines expected.

- [ ] **B-166 — Santa's Workshop production sign-up page at `/santas-workshop`.**
  (added 2026-10-11; built 2026-10-12 from `docs/work-log/2026-10-12-santas-workshop-signup-page.md`, Phase 6 SHIP WITH NOTES; priority: time-boxed to the event: Zeffy form live Sun Nov 8, drop-off Fri Dec 18, photos Sat Dec 19, pickup Sun Dec 20)
  Shipped: a static, database-free page (DECISION-120) with four states (before, open, closed, after) computed from the Eastern date; the Zeffy ticket form embedded inline only while open, always with an "open in a new tab" button and a `<noscript>` link; $15 per stuffy, no cap, no scarcity wording; the photo, snack and privacy wording with a matching `/privacy` section; `/santasworkshop` as a 307 short address with three year-free UTM tags; the old preview retired by 307; sitemap and a state-independent Open Graph head. Copy says ticket, never donation or tax-deductible.
  **Remaining to close it (launch gates, not code):** build the Zeffy form on the Club's account per Appendix B of the work-log and paste `zeffyShareUrl` (target Nov 6); set Zeffy's sales window to Sun Nov 8 12:00 AM through Wed Dec 16 11:59 PM Eastern (the page state is cosmetic; Zeffy's window is the control); the practice purchase flagged to the treasurer and refunded; create the two `/admin/events` rows (Appendix C); live checks L1 to L8 (no QR is printed before L3 passes); art by Nov 1 or none; chair and treasurer copy sign-off before the Nov 1 freeze (B-173); set `EFFECTIVE_DATE` on `/privacy` at push.

- [ ] **B-173 — Santa's Workshop page: chair and treasurer sign-off before the Nov 1 copy freeze.**
  (added 2026-10-12, Phase 6 of `docs/work-log/2026-10-12-santas-workshop-signup-page.md`; priority: must-do, Nov 1)
  Chair: decide whether someone other than the named person may collect on Sunday (the sentence saying so was removed from the page on 2026-10-12 pending an answer; restore it only if the chair says yes); confirm Appendix F Q-C1 to Q-C9 and Q-P1 to Q-P3; sign the Friday operating rule that keeps "We photograph stuffies only, never the children" true (stuffy on the table, no hands or faces in frame, no volunteer phone photography of children); settle collage and sign-up-detail retention so the page, `/privacy` and B-167's purge say the same thing (the page now says through the end of January 2027, matching DECISION-125). Treasurer: approve the beneficiaries sentence, the Zeffy tip sentence and, with the insurer, the loss-or-damage wording. Each answer is one string in `copy.ts` or `facts.ts` and one deploy.

- [ ] **B-174 — Flaky e2e: `recurring-signup-rollup.spec.ts` Test 4 fails in the full serial run, passes alone.**
  (added 2026-10-12 from the v1.93.0 pre-push; priority: small)
  In the full `pnpm test:e2e` run (376 passed, 2 skipped) "Test 4 — non-recurring event detail page has stat boxes and no rollup header" failed once; re-run alone with the same dev server it passed in 11 s. The file is untouched by the v1.93.0 diff. Likely state leakage from an earlier spec in the same database or a timing wait; find the dependency and pin it (the spec shares one DB with every other spec, CLAUDE.md "Common Commands"). Flakiness is a bug, not a retry.
  **Second flaky spec (2026-10-13, v1.97.0 pre-push):** `ledger-approvals-history.spec.ts:1030` "should hand NextAuth a same-origin callback from the Google button on /signin" failed once in the full serial run and passed alone (2 passed, 11.8 s); the diff touched only Santa's Workshop and docs files. Same shape: shared-DB or timing dependency on earlier specs.

- [ ] **B-175 — `create-test-user.mjs` mangles `$` in `E2E_ADMIN_PASSWORD_HASH` under `dotenv -e`, so e2e sign-in fails on a fresh database.**
  (added 2026-10-12 from the Santa's Workshop Slice 1 e2e run on a fresh Neon branch; priority: small)
  A bcrypt hash contains `$2b$10$…`; run through `dotenv-cli` the `$` segments are expanded as variables and the stored hash no longer matches `E2E_ADMIN_PASSWORD`, so `signInAsAdmin` gets `CredentialsSignin`. Unseen on the shared dev DB because its test user predates the script. Fix: read the hash with the shell's own `.env.local` parsing or single-quote it in the docs, or have the script hash `E2E_ADMIN_PASSWORD` itself with bcrypt and drop the pre-computed-hash variable (CLAUDE.md env list then changes). Add a guard that fails loudly when the stored hash does not verify against the plaintext.

- [ ] **B-176 — Santa's Workshop: the "quiet feed" amber should mean "no recent sales", not "any order exists".**
  (added 2026-10-12, Phase 6 of increment 2 Slice 1, N6; priority: low)
  The "no event in 24 hours" amber on the session overview fires whenever any order exists, so it sits amber for weeks as sales taper and teaches the chair to ignore it. Key it to a sale in the last N days and show the same amber on the sessions list card.

- [ ] **B-177 — Santa's Workshop: copy a question map from another session on Connect.**
  (added 2026-10-12, Phase 6 of increment 2 Slice 1, N7; priority: low)
  Offer "Copy matches from <other session>" so moving from the practice form to the real one does not mean re-assigning about ten selects by hand.

- [ ] **B-178 — Santa's Workshop: replace the public page's folder-walk tests with an import-graph check.**
  (added 2026-10-12, Phase 6 of increment 2 Slice 1, N10; priority: low, but before Slice 2 adds `/santas-workshop/crew`, `/c` and `/f`)
  `public-page.test.ts` scans five named lib modules plus the two app/component folders because B-167 put server code under `src/lib/santas-workshop/`. Slice 2 adds crew, collage and family routes under the scanned app folder and will trip the public-page rules. Root the check at `src/app/santas-workshop/page.tsx` (it may import only the public modules); crew/collage/family routes get their own rules. Also (N8d): the admin layout nests a `<main>` inside `<main>` on the Santa's Workshop pages; one landmark per page.

- [ ] **B-179 — Use the Zeffy webhook for the other Zeffy event types and feed the ledger. TBD.**
  (added 2026-10-12 from the user, after Slice 1 of B-167 shipped the organization-wide webhook; priority: TBD, after the Santa's Workshop event)
  The webhook already receives every payment event for the whole Zeffy organization (White Cane gifts, the donate page, the meeting raffle, memberships), and today anything outside a mapped Santa's Workshop campaign is logged by id and dropped. Scope to decide: which campaign types should flow into The Ledger automatically (donations → Public Funds income with donor, amount, campaign and receipt status; ticket and raffle sales → the right category; extra donations on a ticket order → the Foundation's share), how a webhook-created entry relates to the existing manual entry and to B-120 (Zeffy donation import, which this may supersede) and B-172 (the itemized sweep, which needs the per-item amounts the payload carries), de-duplication against hand-keyed rows, refunds, and whether a webhook row posts directly or lands in a review queue for the treasurer. Needs its own Phase 1; nothing is decided yet.

- [ ] **B-180 — Santa's Workshop: list check-ins that have no photo.**
  (added 2026-10-12, Phase 6 of increment 2 Slice 2, S2-N2; priority: small, before the dry run)
  "Check in without a photo" is allowed and recorded only as a history note (`without_photo`); nothing lists it. Add a derived "No check-in photo" flag and filter to the registrants page, a count on the overview ("N checked in without a photo"), and the same count in the awaiting-pickup CSV. Phase 1 gap 14 asked for it.

- [ ] **B-181 — Santa's Workshop: do not strand photos when closing a session.**
  (added 2026-10-12, Phase 6 of increment 2 Slice 2, S2-N7; priority: low)
  Closing a session, or the Eastern closing date passing, signs phones out, and photos still waiting on a phone cannot then be sent. Make Close session warn with the same `devices_active` count the rotate dialog uses ("N phones used the code in the last hour; photos still waiting on them cannot be sent after closing"), and put "no phone says photos are waiting" on the dry-run and Sunday checklists.

- [ ] **B-182 — Santa's Workshop Slice 2 housekeeping.**
  (added 2026-10-12, Phase 6 of increment 2 Slice 2, S2-N8; priority: low)
  (a) `drive.test.ts` fixtures contain the strings `-----BEGIN PRIVATE KEY-----` and `private_key`; assemble them in code so a secret scanner cannot flag the file. (b) The crew card is requested twice per open on the dev server (probably Strict Mode); measure on the production build. (c) The Next.js dev badge overlaps the bottom tab bar in development only. (d) The crew spec helper leaves an empty per-session folder in the local store. (e) Unmeasured: the throttle trusts the first `x-forwarded-for` hop; confirm on the deployed host that Vercel overwrites a client-supplied value.
  **Slice 3 additions (QA, 2026-10-13):** (f) repeated "Mark group photos reviewed" calls each write another `group_photos_reviewed` audit row even when nothing changed (only an API caller can, the button disables); make it a no-op when `throughPhotoId` equals the last recorded one. (g) The collage and crew-flow e2e specs leave one empty per-run folder in `.santas-workshop-store/`; a one-line `rmdir` in the cleanup helper. (h) The photo door ignores `sw_sessions.public_purged_at`; the Slice 5 purge engine must delete the photos themselves, and the door should also refuse once the marker is set.
  **Slice 4 additions (Phase 6, 2026-10-13, S4-N8):** (i) the default frame's outer 36 px is solid blue; counters that trim 2 to 3 percent leave an uneven blue edge — use a cream outer edge with the blue band inset beyond 3 percent; (j) emoji and accent rendering in frames is measured on Chromium on macOS only, check Windows and Safari at the dry run; (k) late portraits are numbered `max + 1`, so prints are in family-name order only for the first batch; the index is the pickup table.

- [ ] **B-183 — Santa's Workshop collage: print nits before the family page reuses the print rules.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 3, S3-N6; priority: small, before Slice 5)
  In print, the blue gradient header keeps its background image when "Background graphics" is on, so the title prints black on dark blue (add `print:bg-none` beside `print:bg-white`); a "Stuffy portraits" heading can strand at the foot of page 1 (`break-after: avoid` on the headings). Fix in the shared collage print rules because the family page reuses them.

- [ ] **B-184 — Santa's Workshop frames: tell the chair what to do about a left-out family, and a left-out list to bring to pickup.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 4, S4-N5; priority: small, before the dry run)
  Under "Left out of the zip" add a next step per reason: hidden ("Unhide it on the Photos page, or take a new portrait") and no portrait ("Take the portrait at the Santa station or at pickup, then use Export only new and retaken"), plus a one-line reminder that these families receive no printed frame until then, and a "Left-out list" download for pickup day.

- [ ] **B-185 — Santa's Workshop: expose the frame settings on the Edit session form.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 4, S4-N7; priority: small, before the dry run)
  `frame_part_size`, `frame_file_prefix` and `frame_art_key` exist on the session and the PATCH route but the edit form does not show them. The photo counter's rules (maximum files or size per upload, file-name pattern) are only learned at the dry run and must be applied without a deploy: add the three fields with plain labels and validation (`sanitizeFilePrefix`, part size 1 to 500).

- [ ] **B-186 — Santa's Workshop: a per-family removal tool for the promise the privacy page makes.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 5, S5-N4; priority: before the real event, Dec 17)
  The privacy page and every footer say "contact us and we will take it down". The admin can hide one photo, but cannot delete one family's details except by the session-wide personal purge (needs a closed or finished session, or a forced reason, and wipes everyone). Add "Remove this family's details" on the registrant row: a destructive `ConfirmDialog` with counts; nulls that order's and its stuffies' personal columns (same list as the personal scope), deletes their check-in photos, hides their portraits, keeps the tombstones, writes an audit row with no free text. Hand SQL is forbidden.

- [ ] **B-187 — Santa's Workshop prints: eager-load images in print and re-measure the published family page at Letter and A4.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 5, S5-N6; priority: low, before the dry run)
  Lazy-loaded images that have not loaded print as empty frames: load them eagerly for print. Re-measure the published family page and the collage at Letter and A4 in the browsers the club uses after the `.sw-print-footer` and portrait-cap tweak.

- [ ] **B-188 — Santa's Workshop: transient states during an interrupted public purge.**
  (added 2026-10-13, Phase 6 of increment 2 Slice 5, S5-N7; priority: low)
  While a public purge is half done, a family whose portrait is already deleted sees "Your stuffy's portrait is on its way". Treat a stuffy whose portrait row is purged as "removed" for the family page, and let the Retention card show "N photos left" until finished.

- [ ] **B-189 — Santa's Workshop: a landing route for the QR sticker URL (`/t/<code>`).**
  (added 2026-10-14 from the user ordering the stickers; priority: small, before the stickers are scanned by anyone but the crew)
  The stickers encode `https://westervillelions.org/t/NNNN` (four-digit serial). The crew app binds and matches that whole string as the opaque tag code, so nothing in the app needs the route, but a parent who scans the sticker on the cardboard tag with a plain camera today gets a 404. Add `src/app/t/[code]/page.tsx`: a noindex page saying this is a Santa's Workshop tag and pointing to the family page the crew showed at pickup (the tag goes home with the stuffy). Decide separately (chair) whether a bound code may resolve straight to that stuffy's family page — equivalent to printing the family token on the tag; anyone holding the tag holds the stuffy. Keep the route a 404 for codes never bound in any session.

- [ ] **B-190 — Itemized sweep: a per-row closeout marker for gifts that were already carried by a historical lump.**
  (added 2026-10-17 from `docs/work-log/2026-10-16-itemized-sweep-public-funds.md`, Phase 2 and 3; priority: required inside B-172 Inc 2; replaces the analyst's start-date setting and closeout screen)
  Table `ledger_sweep_closeouts` (`txn_id` primary key, `reason`, `closed_by_user_id`, `closed_at`; migration of Inc 2a), written by `POST /api/admin/ledger/sweep-batches/closeouts` (`ledger.manage`, reason required, audited, reversible) and offered inline in the builder as "Mark as already handled" (Inc 2b). Production on 2026-10-17 had three unswept-looking prior-year gifts and one 2026-10-01 lump that covers at most part of them (V7); the treasurer marks the ones the lump carried at first use. The marker also serves "keep this mirrored gift in Public Funds on purpose".

- [ ] **B-191 — Itemized sweep: refund of a swept gift.**
  (added 2026-10-17 from the same work-log, Flow 7; priority: medium, after B-172 ships)
  Source and copy are locked once swept, and the lock message only explains. Build a guided path: a Foundation expense plus a settlement entry, with the sent receipt left untouched. Needs its own Phase 1 (what the donor is told, how the 990 reads a refunded gift).

- [ ] **B-192 — Itemized sweep: void of an approved or reconciled batch.**
  (added 2026-10-17 from the same work-log, Gap 9; priority: low, rare)
  v1 refuses it: the `approvedAt` guards are unconditional (DECISION-099 item 4, DECISION-106) and the one-way valve forbids Foundation to Public Funds, so a wrongly approved batch has no in-app undo. Needs its own decision to carve the guard through a dedicated audited route, like move and correct.

- [ ] **B-193 — Club receipts total versus money collected for the Foundation.**
  (added 2026-10-17 from the same work-log, Open Question 7; priority: low, adviser question)
  The Club counts Public Funds income as received. Add an "of which swept to the Foundation" line to the compliance view (source: the leg totals) and ask the club's tax adviser whether the Club's return should exclude it. The ledger design is the same either way.

- [ ] **B-194 — `listPendingAcknowledgments()` should exclude transfer legs.**
  (added 2026-10-17 from the same work-log, Gap 5; priority: small, ships inside B-172 Inc 2a)
  The worklist has no `transfer_group_id IS NULL` filter, so a lump credit of $250 or more outside an ack-not-required category could queue as "needs a receipt" with no donor. Production count was 0 on 2026-10-16 (V4). Fix together with the sent-receipt suppression, which touches the same query.

- [ ] **B-195 — One `BOARD_MINUTE_MAX_LEN` and one date parser for the ledger routes.**
  (added 2026-10-17 from the same work-log, Phase 2 duplication check; priority: small)
  `BOARD_MINUTE_MAX_LEN = 500` is spelled four times: `transactions/route.ts`, `budget-approvals/route.ts`, `transaction-form.tsx` and `ledger-approval-decision.ts` (the 2a confirmation found the fourth); a route-local `parseDate()` lives in `transactions/route.ts` and `transactions/[id]/route.ts`. Move the constant into the client-safe `ledger-approval.ts` (the sweep batch adds a fifth reader, so the move happens inside Inc 2a, with a scan that fails a sixth spelling) and replace the four local copies with imports; use `parseIsoDate` from `ledger.ts` for dates in the new code (the two route-local `parseDate()` copies stay in this item).

- [ ] **B-196 — Move `findSentStatementMonth()` out of `ledger-fund-move-preview.ts`.**
  (added 2026-10-17 from the same work-log; priority: small)
  Consumers: the move preview, the reimbursement-correction queries and (with B-172) the sweep preview. Relocate it next to `monthBounds` / `MEMBER_EXPOSED_FUND_KINDS` in `financial-report-queries.ts`; until then import it, never reimplement.

- [ ] **B-197 — Consolidate the nine local dollars-to-cents parsers.**
  (added 2026-10-17 from the same work-log; priority: small)
  `parseDollars` in `transaction-form.tsx`, `split-transaction-dialog.tsx`, `acknowledge-dialog.tsx`, `ledger-settings-form.tsx`, `dues-configure-modal.tsx`; `parseDollarsToCents` in `search/page.tsx`, `budget-editor.tsx`, `budget-cause-editor.tsx`; `parseDollarsInput` in `dues-payment-form.tsx`. The sweep builder (Inc 2b) imports ONE new shared `parseDollarsToCents` from `ledger.ts` and is the only new user; migrating the nine existing copies is this item.

- [ ] **B-198 — Ledger e2e hygiene found at B-172 Inc 1 Phase 5.**
  (added 2026-10-17 from `docs/work-log/2026-10-17-itemized-sweep-inc1-rename-and-mirrors.md`, Phase 5 and 6; priority: small, before the next ledger pipeline reaches Phase 5; owner qa)
  (1) `ledger-approvals-history.spec.ts` hard-codes `localhost:3000` in the callback-cookie assertion (around line 1037), so it cannot pass against any other port; derive it from the configured base URL. (2) Three specs hard-code ledger entity UUIDs; resolve them from the database the way `e2e/helpers/fund-names.ts` resolves the fund name. (3) The ledger suite is slow and flaky from a laptop against the remote Neon pooler (about one failure per three specs on the first pass in Inc 1, every one a timeout or connection reset that passed on re-run; the cosign spec's 20x loops reached their own 120 s ceiling). Either document that the suite needs a database near the runner, or raise the per-test budget on the long loops. Re-run the ledger specs on :3000 against a nearer database in the combined `/pre-push`. (4) Added 2026-10-18 from the v1.99.0 pre-push run: `e2e/white-cane.spec.ts` uses `page.goto()` with the default `load` wait, and while the campaign page is in its live window (Oct 15 to 31) it embeds the Zeffy iframe, so `load` waits on www.zeffy.com and five of its tests time out at 30 s on a laptop regardless of the diff under test; navigate with `waitUntil: "domcontentloaded"` or route-block `www.zeffy.com` in that spec. (5) Same run: a serial suite that times out mid-test can leave a flipped fixture behind (`ledger-category-management.spec.ts:219` flips Rudolph Run expenses `countsAsGiving` through the UI and restores it afterwards; the next run then fails its precondition at line 230); restore the fixture in `beforeAll` or `afterEach`, not only in the happy path. (Addendum 2026-10-19, from the Inc 2b Phase 5: `ledger-approvals-cosign.spec.ts` L10 sets its own 120 s `test.setTimeout`, so a run-time `--timeout` does not help on slow Neon; raise it in the file. Done in v1.100.0: L10 now sets a 300 s budget and L8 a 600 s budget. Still open from the same day: the concurrency block from L8 onward and the five describes after it, 20 tests, were never seen green from this machine because the test's own Neon round trips time out; run them from a runner near the database. Also: `pnpm test:e2e -- --grep` never reaches Playwright; call `pnpm exec dotenv -e .env.local -- playwright test … --grep` directly. The `:3000` hard-coding stands.)

- [ ] **B-199 — Treasurer decisions before the itemized sweep goes live (gate for Inc 2b go-live, not for Inc 1).**
  (added 2026-10-17 from the same work-log, Phase 6 N5 and N6, with the 2026-10-17 production facts; priority: medium, must be answered before 2b ships)
  (1) Every Club Public Funds (`activity`-kind) category is inactive in production (14 of 14, from the 2026-08-08 retire-unused pass), so the gift form cannot pick one: the treasurer reactivates the ones she uses (Settings, Categories, Show inactive). (2) Choose the Foundation counterpart, or "stays in Public Funds", for each of `Zeffy Donations` (exists, inactive, unmirrored: the main online-money category), `Rudolph Run`, `Pancake Breakfast`, `Sponsorships` and `Interest`; under the itemized sweep a category with no counterpart is unsweepable. `Public donations` and `White Cane` were linked by the migration 0115 seed. (3) Set a Form 990 line on the Foundation `White Cane` category (none today), or copies will report without one. Plain-language prompts for (1) to (3) are in the v1.99 release notes. (4) Added 2026-10-19: do not point any Public Funds category's counterpart at the Foundation's `Transfer from Club`; it is the internal-transfer category and is marked "no receipt needed", so copies filed there would never be queued for a receipt. (Status 2026-10-19: (1) done for `Public donations`, `White Cane` and `Zeffy Donations`, and `Zeffy Donations` now mirrors the Foundation `Public donations`; the other 11 Club categories stay inactive; (3) the Foundation `White Cane` Form 990 line is still the treasurer's.)

- [ ] **B-200 — Declare the migration-only indexes in `schema.ts` so a schema push can never drop them.**
  (added 2026-10-19 from the B-172 Inc 2a Phase 5 report, qa observation O7; priority: low, hardening)
  `pnpm build` runs `drizzle/run-migrations.mjs` and then `drizzle-kit push --force`. On the Inc 2a Neon dev branch the push dropped ten indexes that only a migration creates and `schema.ts` does not declare (`ux_ledger_txns_dues_payment`, `uq_event_rsvps_non_recurring`, `uq_event_rsvps_recurring`, `members_email_unique_ci`, `newsletter_subscriptions_email_unique`, `ux_dues_settings_active`, `ux_ledger_bank_accounts_entity_default`, `uq_glasses_dropoff_name`, `idx_google_group_sync_log_created_at`, `idx_google_group_sync_log_group_email`) and rewrote three others (`DESC` vs `DESC NULLS LAST`); a following `db:migrate` recreated them. The orchestrator read `pg_indexes` on the production branch the same day (names only, host compared first): all ten are present, so the deploy pipeline has not dropped them and nothing is broken today. The hardening is to declare each of the ten in `schema.ts` (same name, same columns, same partial predicate) so push and migrate agree, or to run push before migrate in `build`. Also: locally `drizzle-kit push` needs a TTY even with `--force`.

- [ ] **B-201 — Edit the memo of a swept Foundation copy.**
  (added 2026-10-19 from the B-172 Inc 2b Phase 3 confirmation, ruling B11; priority: small)
  The server allows `donorId` and `memo` on a swept copy (`sweepEditAllowance`); 2b exposes only the donor link. Add a one-field dialog (or a memo control in `TxnDonorActions`) that sends `{ memo }` and relies on `sweepEditAllowance`.

- [ ] **B-202 — Pending sweep create awaits about 16 sequential approver emails.**
  (added 2026-10-19 from the B-172 Inc 2b Phase 3 confirmation, ruling B6; priority: small)
  About 20 s on the dev branch with 16 blocked-queue inserts; production believed to be about 5 s (16 Resend calls), unmeasured. 2b sets `maxDuration = 60` on the create route and guards the double click in the builder; moving `notifyPendingApprovers` after the response (`after()`) or sending concurrently would fix the latency for both the batch and the Transfer path. Check the Next 16 `after()` semantics in `node_modules/next/dist/docs/` first.

- [ ] **B-203 — Itemized gift list on a pending batch's Approvals row.**
  (added 2026-10-19 from the B-172 Inc 2b Phase 3 confirmation, ruling B8; priority: small, only if the board asks)
  Date, amount and Foundation category per gift with no party, memo or donor, from a new field on `SweepBatchDetail`, with the PII tests of 2a extended to it. 2b deliberately shows a summary only (count, total, sweep date, gift-date span, per-category lines).

- [ ] **B-204 — Donor page after a sweep: dead "Re-link donor" control and a double-counted DONATIONS tile.**
  (added 2026-10-19 from the B-172 Inc 2b Phase 5 report; priority: small)
  On a claimed swept source row the donor page still offers "Re-link donor", and the server answers 403 `swept_source`; hide it the way the register hides Edit/Delete/Split/Move (badge-driven). The DONATIONS tile counts a swept gift on both the source and the copy, while TOTAL GIVING counts it once; give the tile one count per swept gift.

- [ ] **B-205 — Sweep builder polish: over-limit preview wording and tap targets.**
  (added 2026-10-19 from the B-172 Inc 2b Phase 5 report; priority: small)
  On `total_too_large` the builder disables Post but still prints "goes to the board"; hide the tier line and the Post button entirely. The builder's inline "Open Approvals" link is 19px tall and the shared `ConfirmDialog` buttons 38px; both should reach the 44px tap height the UX guidelines ask for (the dialog change touches every confirm in the app, so check the other callers).

- [ ] **B-206 — Sweep builder: separate "stays in Public Funds" from "held back"; do not let the oldest 500 rows hide newer gifts.**
  (added 2026-10-19 from the B-172 Phase 6, N1; priority: small, before event money starts being keyed in volume)
  Split `Held back` into **"Needs attention"** (refusals the treasurer can fix: `no_category`, `mirror_inactive`, `mirror_invalid`, `period_filed`, `manage_required`, `gift_after_sweep`) and a collapsed **"Stays in Public Funds"** (`no_mirror`, copy: "This gift's category has no Foundation counterpart, so it stays in Public Funds. Set one on Settings, Categories if it should go to the Foundation"), keeping Phase 1's wording. `listSweepCandidates` reads the oldest 500 rows before classifying: classify in SQL or order eligible rows first so the window cannot hide an eligible gift, and print a notice when it truncates. Give `period_filed` a next step ("Mark it as already handled if the Foundation's books already carry it"). Tests: the held-back grouping in `sweep-builder-logic.test.ts`; a candidates test with 501 rows.

- [ ] **B-207 — Donor giving history counts posted rows only.**
  (added 2026-10-19 from the B-172 Phase 6, N2; priority: small; display only, no money moves)
  `getDonor()` returns every income row for the donor, so a pending batch's copies count in TOTAL GIVING and read "Swept from … on D" as if posted, and a rejected batch's copies stay in the history and the total. Filter totals on `status = 'posted'`, show pending rows labelled "Pending board approval" (pass the batch state to `donorRowSweepLine` instead of hard-coding `posted`), hide `rejected` copies, and hide Acknowledge on a non-posted copy and on a copy whose source was already receipted (the page offers it today; the route answers 409). Fix the DONATIONS tile in the same pass (B-204). Test: a donor with a posted, a pending and a rejected copy totals the posted one.

- [ ] **B-208 — Treasury guide and sweep review: first-batch notes.**
  (added 2026-10-19 from the B-172 Phase 6, N3; priority: small, copy only; the v1.100 release notes' "First production batch" checklist is the text)
  Add to `itemized-sweep-section.tsx`: key an unitemized amount as a gift first; copies of $250 or more join the Acknowledgments worklist and are sent from the portal. In the review panel, when the sweep includes a prior fiscal year that has no `ledger_filings` row for the Foundation, say so next to the reason field.

- [ ] **B-158 — Approve and reject do not check what the approver saw.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 3; priority: should-do, medium — money governance)
  A pending entry's amount, payee and memo can be edited by a `ledger.record` holder (`PATCH /api/admin/ledger/transactions/[id]`) until it is approved, and the approve/reject request carries only the minute or reason. An approver can approve a different figure than the one on screen when they opened the dialog. Mirror reimbursement Mark Paid (DECISION-106): the dialog sends the `amountCents` and `updatedAt` it displayed, and `decideTransaction()` 409s with a typed `changed` code when either differs, naming "was edited". Small once the shared decide helper from Increment 1 exists.

- [ ] **B-162 — The Approvals page offers Approve and Reject by an expense-leg-only recorder check.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, qa 2a observation 1 and qa 2b observations 3 and 4; priority: low)
  `approvals/page.tsx` computes `isSelf` as `txn.recordedByUserId === currentUserId` (card ~line 237, table row ~269) on the expense leg only, while the decide and co-sign routes refuse the actor who recorded **either** leg. If only the income leg of a Transfer or Sweep was recorded by the viewer, the Pending card draws Approve and Reject and the route answers 403; and if a colleague approves first, the lost-race toast then says "You can add your approval too." to a person who can never co-sign. One root cause: select a `viewerRecordedEitherLeg` boolean in `getPendingApprovals()` (the decided mapper and the `?txn=` resolver already derive it from `cosignEligibility()` and the destination self-join) and feed it to `rowActions`; with that, the recorder never sees Approve and the toast branch is unreachable. Unreachable through the app today (both legs are recorded under one user), hence low.

- [ ] **B-145 — Member RSVP and signup routes have no tests.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P1; priority: should-do, high; nominate api-developer for the route tests, full-stack-developer for the e2e)
  `src/app/api/events/[id]/rsvp/route.ts` (157 lines) and `src/app/api/events/[id]/signup/route.ts` (298 lines) have no unit test, and the only e2e touching them is `cancel-occurrence.spec.ts:174` (member signup on a cancelled occurrence returns 400); `/api/events/[id]/rsvp` appears in no spec. Untested logic: `maxAttendees` capacity with guests (`COALESCE(SUM(1 + guestCount))`), the 409 "occurrence is full" and unique-violation race, required `occurrenceDate` for recurring series, per-occurrence keying, and the wall-clock/UTC parsing of `occurrenceDate` that already produced the "12:30 PM shows as 8:30 AM" bug. First time this has been flagged (it was missed, not deferred). Add route tests for `POST /api/events/[id]/rsvp` and `POST|DELETE /api/events/[id]/signup` (mocked db): invalid status 400, recurring without `occurrenceDate` 400, cap reached 409 including guest counts, unique-violation race 409, non-recurring vs per-occurrence keying, 401 when unauthenticated on signup. Add one member-side e2e (self-seeded private RSVP event like `cancel-occurrence.spec.ts`): a signed-in member signs up for one occurrence of a weekly series and only that occurrence's count rises.

- [ ] **B-146 — Public forms and the v1.83.0 junk-guard wiring have no route or e2e coverage.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P2; priority: should-do, high; related: DECISION-104, `docs/work-log/2026-09-28-public-form-spam.md`)
  `contact`, `newsletter/subscribe`, `membership-applications` and `auth/register` have no route tests, `auth/reset-password` (token consumption) has none, and no e2e submits any public form; the charter names "public form submission" as a high-value flow. `form-guard.ts` is well covered as pure functions; what is untested is the **wiring** (cooldown-before-content-guard order, `renderedAt` timing check, honeypot, the dynamic `@/lib/db` import in `checkAndRecordFormCooldown()`), which was verified once by hand with `TURNSTILE_SECRET_KEY` removed. The guard returns `{"success":true}` on rejection, so a false positive on a real applicant is invisible to the applicant and the club; only a test can notice. (a) Route tests for contact, newsletter/subscribe, membership-applications: honeypot filled returns success and writes nothing; two-field gibberish returns success and writes nothing; one gibberish field plus one legitimate field writes the row; hard-surname legitimate input (Nguyen, Krzyzewski shapes) writes the row; same email on a second form inside the cooldown is dropped while a different email is not; the cooldown check runs before the content guard (assert call order). (b) One Playwright spec per form with Turnstile unset in dev, waiting deliberately past the render-time floor (Playwright and password-manager autofill otherwise test the guard instead of the form), asserting the row (or the `email_queue` row, status `blocked_non_production`) and the success state. (c) Route tests for `auth/reset-password` and `auth/register`, and one forgot-reset-sign-in e2e.

- [ ] **B-147 — Unit-test the DB-bound permission resolver (carried since 2026-05-18 and 2026-06-24).**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P3; priority: should-do, high; assignee: qa, as assigned 2026-06-24 and never done; flagged High on 2026-05-18 and Medium on 2026-06-24)
  `src/lib/permissions-server.ts` is 14.28% covered: `permissions-server.test.ts` tests only the two pure session helpers, while `getUserFeatures`, `hasFeature`, `hasAnyFeature`, `hasAllFeatures`, `requireFeature` and the 60-second cache have no test. 62 other test files `vi.mock` this module, so every gate test asserts "the route called `hasFeature` with the right key" and none asserts what `hasFeature` returns for a real role set. The "admin gets ALL features" rule and the union-of-roles `selectDistinct` are implemented twice, in `getUserFeatures()` and in the JWT callback `src/lib/auth/index.ts:243-264` (0% covered), with no test that they agree. Mock Drizzle and cover: admin role returns every feature, multi-role union without duplicates, no roles returns empty, cache hit inside 60s makes no second query, cache expiry (fake timers) re-queries, `clearUserPermissionCache`, `hasAnyFeature([])` is false, `hasAllFeatures([])` behavior is pinned deliberately, `requireFeature` throws with the key named. Add a parity test that the JWT callback and `getUserFeatures` resolve the same feature set for the same role rows (or extract one shared resolver; the rule lives in two places). About 60 lines. Related, not claimed as a defect: 3 route files read `session.user.features` (JWT, refreshed at sign-in) while 118 use DB-backed `hasFeature`/`hasAnyFeature`; a revocation reaches the second group within 60s and the first only at re-sign-in, and how stale the JWT can get was not tested.

- [ ] **B-152 — One e2e sign-in helper with a bounded, logged retry for the `MissingCSRF` bounce.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, "Flaky e2e" section; priority: should-do, low-medium; fold in B-154)
  Sign-in logic is copy-pasted: `e2e/helpers/auth.ts` (`signInAsAdmin`, 21 spec files) plus nine spec-local copies of the same five lines (`admin-email-queue-access`, `admin-events-announce-page-gate`, `admin-ledger-budget-committee-gate`, `club-files-flow`, `proposals-permission-boundary`, `admin-minutes-notetaker-gate`, `social-requests-flow`, `admin-subscriptions-page-gate`, `admin-documents-notetaker-gate`). The cold-start `MissingCSRF` race recurred this week in one of each kind (`budget-star-notes` via the helper, `admin-events-announce` via a local copy), so a retry added only to `auth.ts` fixes half. Consolidate into `signInAs(page, email, password)` in `e2e/helpers/auth.ts` (`signInAsAdmin` delegates; replace the nine local copies). Retry only the specific failure: after submit, if the URL is still `/signin` and no credentials-error message is visible, `await page.request.get("/api/auth/csrf")` and re-submit, capped at 3 attempts so a real auth break (wrong hash, Turnstile on) still fails within about 45s; `console.warn("[e2e] sign-in retry n")` on every retry so the flake stays visible. Do **not** set `retries: 1` globally (serial describes re-run non-idempotent `beforeAll` fixture setup). The implementer must confirm the credentials-error selector on `/signin`. Also (retrospective S5): extract `WARM_PATHS` from `e2e/global-setup.ts` into `e2e/helpers/warm.ts` and export `warmDevServer()`, because scripted QA walks after a dev-server restart bypass `globalSetup`. Done when a cold-after-edit dev server no longer fails the first sign-in in a full run and a wrong password still fails fast. Believed, not established: the race may also come from source edits under a running `next dev` during e2e (correlate `[auth][error] MissingCSRF` log lines with file-save times before relying on it). This is also the "same decision in more than two places" duplication finding for sign-in.

- [ ] **B-126 — Prior-fiscal-year cross-entity move has no web path.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md`; DECISION-112)
  The cell is refused with `prior_fiscal_year_cross_entity` and the Move button is omitted on prior-year Foundation rows
  (X10), so a June gift found at the July reconciliation — exactly the shape that prompted the feature — has nothing to do
  in the UI, and a receipted gift cannot be deleted (409 `receipt_sent`), so the fallback today is SQL. (a) **Now, cheap:**
  show Move disabled with the reason ("Gifts from an earlier fiscal year cannot be moved to the Club yet; ask the board")
  instead of omitting it, and add one guide sentence naming the interim path. (b) **After the treasurer answers whether
  prior-year moves should be allowed:** either allow it under `ledger.manage` with a stronger warning (it restates two
  entities' totals for a closed year, which feeds each entity's filed return) or specify the supported correction (e.g. a
  dated refund entry plus re-entry) so it is a documented web procedure. Priority: Soon — the real risk to the
  "next treasurer never needs SQL" goal.
  **Decided 2026-10-02 (treasurer):** prior-year gifts stay NOT movable. Part (b) is closed; only part (a) remains — show Move disabled with the reason and add one guide sentence pointing at the documented correction (refund entry on the Foundation register + re-entry on the Club register where the cash sits, then sweep). Priority drops to Later.

- [ ] **B-110 — Officer-handover screen.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-3; audit priority P1; audit top-10 rank 3)
  One page (visible to the treasurer, president, secretary and admin) showing: who `resolveTreasurer()` resolves to and, if it fails, why (`none`, `multiple`, `no_board_group`); who holds the `treasurer` role; every `ledger.record` holder (so "a submitter cannot pay their own reimbursement" stays satisfiable); and the letter-signature name versus the resolved Treasurer. A guided "Hand over to [member]" action sets the Board position and grants or revokes the `treasurer` role in the safe order, and offers to clear a stale hand-typed signature. Today this is three order-sensitive pages (role in Users, position in Groups, signature in Letter Template); if the outgoing Treasurer's Board position is not cleared first, Send to Board and dues reminders hard-block with "multiple treasurers". **Needs a Phase 1 on who may perform it:** the role change is `admin.users` (admin only) today, and an outgoing non-admin treasurer cannot do it. Audit rows Y15, M16, H2, H3, H4, H6. The written (guide) half is B-112.

- [ ] **B-109 — Ledger structure admin: bank accounts, opening balances, funds, entity.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-2; audit priority P1; audit top-10 rank 4)
  A `ledger.manage` page under Settings to add, rename, deactivate and set-default **bank accounts** (institution, type and **opening balance**, which has no writer anywhere: `ledger_bank_accounts.opening_balance_cents`, DECISION-091, is touched only by import scripts), create and deactivate **funds**, and edit **entity** details (name, EIN, fiscal-year end; the schema comment says "editable via ledger.manage" but no route exists). Audited. Include "why can't I delete this" explanations (an account with transactions can only be deactivated). Replaces the guide's "adding an account needs a developer script." Fund edit (name, opening balance) today is also unaudited and unlocked against reconciled periods and sent statements, so editing it after a statement went out silently rewrites history; this item should lock or warn on that (see B-115 for the audit half). Audit rows Y3 to Y6. Priority note: moves from "rare" to "next" if the club changes banks or adds an account soon (audit open question 3). Needs Phase 1.
  **Confirmed 2026-10-02 (treasurer):** a bank change is possible but low priority; keep in Soon at low priority.

- [ ] **B-112 — Treasury Guide refresh and handover/close checklists.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-5; audit priority P1; audit top-10 rank 5)
  The guide is the successor's only documentation. **Fix four stale statements:** (1) `budgeting-section.tsx:63-71` still tells the treasurer to click "Seed from last year", which no longer exists in any UI (`budget-fund-editor.tsx:152-154`; removed on purpose, B-28); (2) `settings-section.tsx:34-35` and the copy in `ledger-settings-form.tsx:105-106` say "at or above" the approval threshold, but `transactions/route.ts:361` approves only strictly above; (3) the v1.86 changes are undocumented: the register's reconcile checkbox is locked for session-cleared rows, a changed bank account on an entry matched in an open session is refused, and the Delete section omits the 10-to-500-character reason rule and the 90-day "Recent corrections" list on Compliance; (4) the `page.tsx` comment says "twelve section files" and there are thirteen.
  **Add:** a monthly close checklist (record, reconcile, statement, acknowledgments, dues); start-a-fiscal-year and year-end checklists; officer handover, app side; the Send to Board panel and corrected resend; Settings sub-pages (Categories, Acknowledgment Letter), that Settings needs manage, and category merge/deactivate; dues season setup and `/admin/dues/reminders`; donors, acknowledgments and emailing letters (**reverses the 2026-07-21 decision to exclude them**; see B-45, B-51, B-63); budget approve, lock and unlock; the email queue and retry; the Chase CSV format, 2 MB cap and one-upload rule; compliance filing status; B-98's Foundation-case paragraph; and a named developer contact for deploy, keys and backups (audit open question 5). Extend the release-notes skill so it requires a guide update for any new treasurer surface. Cheap, and unlocks B-110 and B-113. Related: B-07 (guide print). Audit rows Y2, Y7, Y10, Y11, Y13, Y15, M16, D2, H7, X8.

- [ ] **B-113 — Start-a-new-fiscal-year flow.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-6; audit priority P1; audit top-10 rank 6)
  One page, in order: confirm the prior year is closed (B-114); create next FY's budget from last year as an **editable starting point, including cause lines** (B-37); bulk-retire categories unused this FY (replaces `deactivate-unused-categories.ts --fy=YYYY --apply`); configure the dues season; confirm compliance filings; review settings. Delete the dead `POST /budgets/seed` route and its seed-computation code (B-28) as part of it. **Phase 1 must ask the treasurer why the old "Seed from last year" button was removed (B-28) before reviving it.** Today year-start is re-typing every budget line by hand, a script for bulk retirement, and a stale guide pointing at the removed button. Audit rows Y1, Y8, Y10, Y14. Open question 4: should closing the prior year be mandatory or advisory before a new budget is approved?

- [ ] **B-115 — Complete audit coverage and one audit page.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-8; audit priority P1; audit top-10 rank 7)
  A successor must be able to answer "what did my predecessor change, and why." Record ordinary transaction edits (field-level before/after), fund and opening-balance edits, settings, dues edits, donor edits and deletes, filings, and session close/reopen in `ledger_audit_log` via `recordLedgerAudit()` (**absorbs B-95**; also covers the legacy reconcile toggle that writes no audit row, B-92), and add `/admin/ledger/audit` with filters by actor, record, action and date range beyond 90 days. Today the only reader is "Recent corrections" on Compliance (moves and deletes only, 90 days, 25 rows); no page lists category, discard, template or donor-link rows. Must keep reasons and names off any member-facing surface (the existing `ledger-audit.ts` import-guard rule). **Related defect, not otherwise filed:** `PATCH /transactions/[id]` never reads the approval-threshold setting (the check runs only at creation), so a small posted expense can be edited upward without approval; decide in Phase 1 whether that belongs here or as its own fix. Audit rows A1, M3, Y3.

- [ ] **B-122 — Email operations for the treasurer role.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-14; audit priority P1; audit top-10 rank 8)
  A narrow permission (view and retry failed emails) bindable to `treasurer`, instead of overloading `admin.users`; hide the Email Queue nav entry from those who lack it (today it is visible to every admin-area user, who is then redirected away; see B-111); a manual "dismiss with reason" for stuck rows (today SQL). **When scheduled, fold in B-81 (stranded `pending` rows invisible) and B-72 (permanent versus transient failure in the retry UI); those stay open until then.** Statements, receipts and reminders all depend on mail, and a non-admin treasurer today cannot see or retry a failed send. A bounce is still invisible (B-47). Related: B-66, B-74. Audit rows X1, X2, X3.
  **Amendment (2026-10-02, v1.88.0):** The access half shipped in v1.88.0 via `email_queue.manage` (DECISION-115), bound to `admin` and `treasurer`: a non-admin treasurer can open the Email Queue and retry a failed send, the nav entry now carries the key so it is hidden from those who lack it, and the page redacts credentials for every viewer. For one release the queue also accepts `admin.users` so existing administrators are not bounced; removing that is B-136. **Still open here:** a manual "dismiss with reason" for stuck rows (today SQL), B-81 (stranded `pending` rows invisible) and B-72 (permanent versus transient failure in the retry UI). A bounce is still invisible (B-47).

- [x] **B-131 — Refresh JWT features and `isActive` on a short TTL.**
  **Done 2026-12-23 (v1.109.0, DECISION-134):** the session reads the same 60-second account cache as the permission checks. B-136 is unblocked.
  (added 2026-10-02 from Phase 2 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 item 8)
  Roles and features reach the JWT only at sign-in (`src/lib/auth/index.ts` loads them when `!token.roles || trigger === "update"`, and nothing calls `update()`), while the proxy, admin layout and sidebar read the JWT and pages and APIs read the database. So a role change, a new permission key, or a deactivation takes effect for the proxy and sidebar only after sign-out (cookie lifetime is the NextAuth default of 30 days). Proposed: store `token.featuresCheckedAt` and re-run the existing load block when it is older than about five minutes, failing soft on a database error inside the JWT callback; as a side benefit it refreshes `isActive`, which today keeps passing the proxy until the cookie expires. Deliberately not done in B-111 because it changes the shared authentication path that runs on every proxy request, `src/lib/auth/index.ts` has no test file, and the deactivation semantics need a decision of their own. Needs tests for the refresh, the TTL and the fail-soft path. Priority: medium; B-111's release is the first time an existing administrator is bounced by it (Email Queue).
  **Amendment (2026-10-02):** B-111 shipped without bouncing existing administrators: the Email Queue accepts `email_queue.manage` or `admin.users` for one release (DECISION-115 items 3 and 8). B-131 now also gates B-136, which removes that allowance and must wait for B-131 or 30 days.

- [ ] **B-132 — Board-visible reader for non-transaction ledger audit rows (fold into B-115).**
  (added 2026-10-02 from Phase 2 and 3 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 items 2 and 7)
  B-111 writes `fund_updated`, `donor_deleted` and `ledger_settings_updated` rows (and the category, discard and letter-template rows already exist), but no screen reads any of them; the only reader is "Recent corrections" on Compliance (moves and deletes). Filed so these rows are not forgotten; **do not schedule separately**, build it as part of B-115's audit page, which also absorbs B-95 (fold `recordLedgerAuditNote()` into the typed `recordLedgerAudit()`). Also record the reopen and re-close of a reconciliation session, which today is attributed only while the session is open (`reopened_by_user_id` is cleared on re-close), and receipt-waiver changes. Keep names and reasons off member-facing surfaces (the existing import-guard rule in `ledger-audit.ts`).

- [ ] **B-135 — Inventory every surface that renders persisted email bodies or other credential-bearing rows.**
  (added 2026-10-02 from Phase 2 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 item 4; input to the 30-day security review)
  B-111 fixes the Email Queue page only (`redactQueuedEmailHtml()` before any body reaches the browser). Find every other place that reads `email_queue.html`, event-announcement or acknowledgment bodies, or any stored row that can carry a reset link, temporary password, token or key, and either apply the same function or record why not (as of 2026-10-02 `email-queue/page.tsx` is the only code that sends a stored body to a browser; the retry route re-sends rows but returns only per-id results). Add the standing rule to the security-review checklist: any viewer of persisted email bodies must be treated as holding every credential those bodies carry. Consider whether the contact-form, membership-application and suggestion mail (addressed to `info@`, containing submitters' contact details) should be redacted or kept out of the queue viewer for roles narrower than the board. Priority: low to medium; part of the next security review.

- [ ] **B-137 — A front door for roles without `admin.dashboard`.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115)
  The header "Admin" link (`header.tsx`, shown to anyone with `canAccessAdminArea()`, which any ledger feature satisfies) points at `/admin`, and `proxy.ts` has no rule for the bare `/admin` root (`getAdminProtectionRules()` emits segment rules only), so the `ADMIN_DASHBOARD` catch-all sends a `treasurer`-only, `budget_committee`-only or notetaker-only user to `/access-pending` before `admin/page.tsx`'s own onward redirect (`getFirstAccessibleAdminHref`) can run. Pre-existing, but v1.88.0 promises the `treasurer` role is enough on its own. It does not bite today's two holders, because both sit on the Board and `board_member` carries `admin.dashboard`. Fix: make the header link target `getFirstAccessibleAdminHref()` for such users and let the proxy admit bare `/admin` for `canAccessAdminArea` so the page's existing onward redirect runs. Small; add a proxy test. Until then the handover wording must say Board-group membership is what gives a treasurer the dashboard (B-110, B-112).

- [ ] **B-120 — Zeffy donation import.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-12; audit priority P1; audit top-10 rank 10)
  Upload Zeffy's donation export; propose Activity-fund income rows (payment method `zeffy`), match donors by email, de-duplicate on the Zeffy transaction id, and never post public money to Administrative (this also delivers B-93's detector at the point of entry). Today every donation is hand-keyed, one entry each, the biggest recurring data-entry job and the likeliest source of wrong-fund entries. Related: B-34 (Zeffy pass-through Activity to Foundation), B-93, B-23 (batch-match on the Monday lump payout). Zeffy 403s server-side fetches, so this is an upload, never a scrape (CLAUDE.md, Zeffy). Audit rows M2, M19.

- [ ] **B-125 — `sync-roster.ts` and `import-roster.ts` write a `members.userId` column that does not exist.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, roster-script finding, Y12 and "Incidental defects" 6; **verified 2026-10-01 against `src/lib/db/schema.ts` and both scripts**; priority: Soon, small)
  The analyst was right on the main point and **understated it**. Verified: (1) `members` has no `userId` column. The link runs the other way, `users.memberId` (schema.ts line 13, FK to `members.id`). `sync-roster.ts` does `eq(members.userId, existingUser.id)` (line 88) and inserts `userId` into `members` (lines 110, 131); `import-roster.ts` inserts `userId` into `members` (line 121). (2) Neither script supplies `email` when inserting a member, and `members.email` is `NOT NULL` (schema.ts line 26), so the insert would fail even with the `userId` fixed. (3) Both scripts create the `users` row first and the `members` row second, the reverse of the FK direction, and never set `users.memberId`, so even a successful run would leave no linked account, which CLAUDE.md treats as a defect ("members must always have user accounts"). (4) **The hard-coded personal path default is in both scripts, not only `import-roster.ts`:** `/Users/<name>/Downloads/Roster as of 2-3-2026...` at `import-roster.ts:147` and `sync-roster.ts:160`. It names a home directory, which sits against the No Personal Data invariant. These went unnoticed because `tsconfig.json` excludes `scripts/` from `pnpm exec tsc --noEmit`. A successor who finds them will assume they work.
  **Fix shape:** either delete both scripts (if B-121 will replace them soon) or rewrite them to insert the `members` row first (with `email`), then upsert the `users` row with `memberId`, take the file path as a required CLI argument with no default, and have `sync-roster.ts` match existing members by email or `memberNumber` rather than the nonexistent column; reuse the `isActive`/`membershipStatus` rule from `src/lib/members.ts`. Optionally add the `scripts/` directory to a typecheck pass so schema drift is caught. Dry-run by default, `--apply` to write, like the other scripts. Related: B-121 (the UI that supersedes them).

- [ ] **B-98 — Mirror-direction pointer: a Club entry whose money is in the Foundation's bank account.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; **re-aimed 2026-10-01** in Phase 3 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md`; DECISION-109/110/111/112)
  The original item proposed a Delete-dialog pointer on Foundation income rows ("delete it here, re-enter it as Activity Fund income, then sweep"). That path is blocked once a receipt was sent (the hardened DELETE returns 409 `receipt_sent`), and the Foundation-to-Club direction is now served by Move (DECISION-112), so the item is re-aimed at the **mirror**: a Club entry whose money is actually in the Foundation's bank account. The supported path is delete the Club entry (a Club row cannot carry a receipt, so nothing blocks it) and enter the gift on the Foundation's register in the bank account the money landed in, which is bank-consistent on both sides. Deliverables: (a) a **static** one-line pointer in the Delete dialog on any Club income row ("If this gift's money is actually in the Foundation's bank account, delete this entry here and enter the gift on the Foundation's register, in the bank account the money landed in."), with no server field and no free-text heuristic (that is B-93's territory); (b) the same paragraph in the Treasury guide under "Deleting an entry"; (c) the same sentence as the denial reason when a Club Administrative income row lists the Foundation's Charitable fund as a denied Move destination (`club_to_foundation_not_supported`). **Ships in the cross-entity increment's UI** (Phase 3 design); keep open until it ships. Small.

- [ ] **B-99 — Make lock next steps visible on phones, and add the bank-account help text.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109/110/111)
  (a) Show `LOCK_COPY[kind].nextStep` as wrapped visible text at every width, not `hidden sm:inline` plus a `title` on a disabled button (touch devices do not reliably surface it); the Move-disabled message already does this. (b) Add the Phase 1 Flow 3 help text to the edit form's bank-account field: "Pick the account the money actually went into. If it went into one account and was later moved to another, record a Transfer instead of editing this." Copy only.

- [x] **B-105 — The reconciliation match route re-verifies the transaction under a lock.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md` as B-next-C; priority raised to Soon by the Phase 3 design, ruling X4; DECISION-112)
  `reconciliation/sessions/[sessionId]/match/route.ts` reads each submitted transaction's `bank_account_id` and `reconciled` flag with a plain unlocked SELECT and inserts the match afterwards. A plain SELECT is not blocked by the cross-entity move's `FOR UPDATE`, and the match insert's key-share lock on the referenced row simply waits for the move to commit and then succeeds, so a match request whose read lands anywhere **inside the move transaction** (roughly the length of its round trips, not sub-millisecond as first written) can leave a Club row matched to a Foundation reconciliation session's bank line. The same read-then-write shape exists against the bank-account PATCH. Needs two admins acting on one row at once, and, contrary to this item's first draft, the close-time tie-out did not surface it (fixed in v1.87.0, see below), but it breaks the one invariant a cross-entity move relies on. Fix shape: run the insert in one transaction, re-select the submitted rows `FOR SHARE` (which waits for any in-flight `FOR UPDATE`), and re-check status, account and `reconciled = false` before inserting; return the existing 400/409 shapes. Live check 2c of the cross-entity work-log records whether the orphan is reproducible. Medium; pull it into the next ledger increment.
  **Picked up 2026-10-01 (v1.87.0):** qa reproduced the race live 4/4 (F1 in the cross-entity work-log) and found close never checked a matched row's bank account. Fix shipped in the same release: the match route re-verifies account + posted status under FOR UPDATE and 409s; the close route refuses (400) when any matched row's bank account differs from the session's.

- [x] **B-96 — Deferred fund-move shapes (expense moves first).**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109)
  v1 allows exactly one move: same entity, income, Administrative to Activity. Still denied: **expense moves**
  (Activity to Administrative first, because it cures Activity money spent on Club operations and is the more
  compliance-valuable cell; it needs the budget-line clear of DECISION-061, handling of `publicNote` and
  `beneficiaryCause` which render on `/members/impact`, and a decision on receipt and approval semantics),
  **away-from-public income moves** (a member's dues paid through the club Zeffy form and booked as an Activity
  donation is the realistic case; v1 answer is delete and re-enter as dues), and any **cross-entity correction**
  (needs a board decision, not a ledger feature; a Foundation-to-Club re-entry would put a Club row on a bank
  account the cash never touched). Enabling an expense cell is a one-branch flip in `checkFundMove()`, which already
  has the branch and a unit-test slot. Priority: first follow-up if the treasurer hits an expense mis-booking.
  **Amendment (2026-10-01, Phase 6 of the move-or-cancel work-log):** two properties the expense cell will bring. (1) Enabling Activity to Administrative expense moves can un-gate a month (an unreconciled Administrative expense row gates; the same row in Activity does not, per T20), so the dialog and release note must say so then; v1 income moves cannot (uncleared deposits never gate, DECISION-059). (2) When the cross-entity item is designed, run the direction policy before the bank-account assertion so a cross-entity request returns 403 `cross_entity` with the policy reason instead of 409 `bank_account_entity_mismatch`.
  **Amendment (2026-10-01, Phase 3 of the cross-entity work-log):** the cross-entity item above is now partly decided. One cell, income Foundation Charitable to Club Activity, shipped as DECISION-112 (the unsafe case named earlier is cash in the *Foundation's* account; cash in the *Club's* account is exactly what that cell serves). The mirror direction is B-104; cross-entity **expense** moves and Foundation-to-Administrative stay denied. The direction-policy-before-bank-assertion reordering this item asked for is done in DECISION-113.
  **Closed 2026-10-02 (won't do):** the treasurer confirmed the only cross-entity move cell will ever be Foundation Charitable → Club Activity (shipped v1.87.0, DECISION-112). The Club→Foundation mirror and the expense cell are not wanted.

- [ ] **B-93 — Detector for public money entered in the Administrative fund.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109)
  `adminPublicIncomeCount` is blind (category fund kind is forced equal to fund kind) and `firewallViolations`
  counts only transfer groups, so a single public donation entered in Administrative trips nothing; the treasurer
  found the original mistake by eye. Candidate tell: non-dues income in an Administrative fund with
  `paymentMethod = 'zeffy'`. This is how the mistake could be caught at entry rather than after the fact.
  Priority: medium; ship the move's release note first so the treasurer knows why no flag fired.

- [ ] **B-92 — Retire or govern the legacy per-row reconcile toggle.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109)
  The toggle is a second reconciliation mechanism that the session workbench supersedes. PATCH and DELETE do not
  lock a `reconciled = true` row that has no session pointer; rows matched in an open session remain editable
  (non-bank fields). DECISION-109 closes only the worst half (the toggle can no longer clear a closed session's
  pointer). Decide whether to retire the toggle, lock legacy-reconciled rows, and how existing legacy rows (likely
  including the Quicken-seeded ones, which predate sessions) get released. **Do not just add a guard:** it would
  strand rows whose only unlock is the toggle. Priority: medium.
  **Amendment (2026-10-01, Phase 6 of the move-or-cancel work-log):** the legacy reconcile toggle writes no audit row. The un-toggle-then-move sequence (a record-only user clears a legacy mark, then moves at the `record` tier) leaves a move audit row showing `reconciled: false` and `tier: record`, so the bypass is invisible in Recent corrections. B-92's decision (retire the toggle, lock legacy-reconciled rows, or at least audit the toggle) should cover this explicitly; the lock-or-retire choice stays B-92's.

- [ ] **B-89 — Reimbursements admin table: Mark Paid and Reject are off-screen at 360px.**
  (added 2026-10-01, Phase 6 of `docs/work-log/2026-10-01-reimbursements-no-board-approval.md`; DECISION-106; found by qa)
  The table scrolls horizontally inside its card, so a treasurer who opens the new-request email on a phone must
  scroll sideways to find the action buttons. Fix shape: below `sm`, stack each row as a card (member, amount,
  description, then the actions), or move the actions under the description. Related to B-87 (Email Queue tables
  clip on a phone) and B-91 (reconciliation detail page); consider fixing the Ledger tables together.
  Priority: should-do.

- [x] **B-91 — The reconciliation session detail page scrolls sideways on a phone.**
  (added 2026-10-01 from Phase 5/6 of `docs/work-log/2026-10-01-discard-reconciliation-session.md`; pre-existing, found by qa)
  At a 360px viewport `/admin/ledger/reconciliation/[sessionId]` has a document width of 848px. The cause is the
  bank-lines `<table class="min-w-full">` (839px) in the matching grid (`reconciliation-matching-grid.tsx`), which
  sits in no horizontally scrolling container, so the whole page scrolls instead of just the table. Idea: wrap the
  table in `overflow-x-auto` (or a stacked card layout per row on small screens), then re-measure at 360px with an
  open session that has bank lines; check the unmatched-transactions list on the same page while there.
  Priority: low-to-medium (the treasurer reconciles on whatever device is nearest). Related: B-87, B-89.
  **Shipped in v1.110.0 (2026-12-25).** The cause was an absolutely positioned screen-reader header escaping the scroll box, on the session page and the session list; `relative` on the wrapper contains it.

- [ ] **B-87 — Email Queue tables clip their right-hand columns on a phone.**
  (added 2026-10-01, from Phase 6 of `docs/work-log/2026-10-01-email-queue-retention.md`; pre-existing, found by qa at 360px)
  At 360px the "Not Sent" table on `/admin/email-queue` is about 874px wide inside an `overflow-hidden`
  wrapper, so every column after "To" is cut off and cannot be scrolled to. That hides the status,
  error and the per-row Retry control on a phone. `/admin/sync-log` has no overflow at 360px, so the
  problem is this page's table markup, not the shared layout. The "Failed" and "Recently Sent" tables
  use the same wrapper and almost certainly share it; check all three. Fix shape: wrap each table in
  `overflow-x-auto` (or stack to cards below `sm`), keeping the `rounded-2xl` / existing card styling.
  Separate observation, not part of this item: at 360px the mobile admin top bar sits over the page's
  h1 (same coordinates as `/admin/sync-log`), which is shared layout and would be its own item if
  anyone cares. Priority: should-do (small; CLAUDE.md "Mobile-first" gotcha).

- [ ] **B-83 — Board-visible monthly list of reimbursements paid.**
  (added 2026-10-01, from Phase 2 of `docs/work-log/2026-10-01-reimbursements-no-board-approval.md`; DECISION-106)
  The board's decision to drop reimbursement approval is premised on seeing them afterward, but today the
  Monthly Statement shows category totals only (by design: it is member-visible and never carries `party`/`memo`)
  and the only named view is the Paid tab of `/admin/ledger/reimbursements`. Add a `ledger.view`-gated
  "Reimbursements paid" section to the admin Reports page, scoped to a month (names allowed: admin-only), and
  optionally the same list in the "Send to Board" email. The email half touches the DECISION-100/101 durable-claim
  send path and needs its own pipeline pass (it must use the durable-claim helpers, DECISION-102/103); do not let
  it ride along with the Reports section. The member-visible Monthly Statement must still never list
  reimbursements by name. Priority: normal-next, not "someday": it is the prerequisite for the board's
  after-the-fact review being more than a tab.

- [ ] **B-82 — `google_group_sync_log` keeps member email lists forever, with no retention.**
  (added 2026-10-01, from Phase 1 of `docs/work-log/2026-10-01-email-queue-retention.md`; DECISION-107)
  Every Google Group sync writes a row to `google_group_sync_log` carrying `added`, `removed` and `failed`
  jsonb arrays of member **email addresses** (plus `groupEmail`, the trigger source, and the error text), and
  nothing ever deletes one. It feeds `/admin/sync-log`. This is the same data-minimisation gap DECISION-107 closes
  for `email_queue`, in a different table with a different page and a different retention question: an
  audit-trail value (who was added/removed from which group, and when) that the board may want to keep far
  longer than six months, versus the addresses inside the arrays that do not need to outlive the event. Needs a
  Phase 1 of its own to decide: purge whole rows after N months vs scrub the address arrays but keep the row
  (count + timestamp + actor + outcome), what window, and whether the trigger is the same lazy page-load idiom
  (`/admin/sync-log`) or the sync path itself. Do not copy DECISION-107's 183 days without making that call.
  Priority: should-do; also a candidate for the 30-day security review's PII sweep.

- [ ] **B-77 — `dotenv` is an undeclared transitive dependency that breaks under `tsx` when a
  `@/`-aliased import shares its module graph.**
  (added 2026-09-28, from Phase 6 of `docs/work-log/2026-09-28-public-form-spam.md`, flagged
  independently by both qa and full-stack-developer during Phase 4/5 Revision 2; priority:
  should-do, needs a real Phase 1) Found while building `scripts/purge-form-spam.ts`: once that
  script's module graph included `../src/lib/form-guard` (which contains a dynamic
  `await import("@/lib/db")`, a tsconfig-`@/`-aliased bare specifier), `tsx`'s tsconfig-paths-aware
  resolver stopped resolving the bare specifier `"dotenv"` for that file — `Cannot find package
  'dotenv'`, reproducibly, independent of environment variables. Root cause: `dotenv` is not a
  declared dependency anywhere in `package.json` (only `dotenv-cli` is, a separate package used for
  the `dev`/`test:e2e` npm scripts) — it has been resolving "by accident" as a transitive dependency
  of something else in this pnpm-strict tree, and pulling in a `@/`-aliased import anywhere in a
  script's module graph exposes that phantom dependency as a hard failure. This feature's own script
  no longer depends on it (switched to Node's built-in `process.loadEnvFile()`, stable since Node
  20.6, matching `.nvmrc`'s Node 20.x target), but roughly 19 other scripts under `scripts/` still
  `import { config } from "dotenv"` directly against this same undeclared package — any of them could
  hit the identical failure the day their own module graph happens to pick up a `@/`-aliased import.
  **Shape of the fix:** either declare `dotenv` as a direct `package.json` dependency (stops it being
  phantom, doesn't fix the underlying `tsx`-resolver interaction) or migrate the other scripts to
  `process.loadEnvFile()` the same way this feature's script did (removes the dependency entirely,
  the more durable fix). Not urgent — every script that hits this today has a documented workaround
  (pre-export `DATABASE_URL`/`DB_URL` before running, which the project's own script-running
  convention already recommends) — but worth closing before the next script picks up a `@/`-aliased
  import and rediscovers this the hard way. See `docs/work-log/2026-09-28-public-form-spam.md`
  (Phase 4 Revision 2, "Deviations" #2, and Phase 5 Revision 2 section 4a) for the full reproduction.

- [ ] **B-75 — `financial-report-send.ts`'s `not_delivered` case writes the same message for both
  `blocked_non_production` and `dev_no_api_key`, so the panel can't tell an admin which one
  actually happened.**
  (added 2026-09-25, from the B-73 follow-up sweep,
  `docs/work-log/2026-09-25-bulk-send-success-columns.md`; priority: nice-to-have, small) In
  `sendMonthlyFinancialReport()`'s `switch (sendResult.outcome)` (`src/lib/financial-report-send.ts`,
  the `case "not_delivered":` block around line 636), the inserted `financialReportSends` row and
  the returned `{ reason: "blocked_non_production", detail }` both always use the single
  `blockedError` string — `"Blocked — outbound email is disabled outside production
  (EMAIL_DEV_ALLOWLIST). Nothing was delivered."` — regardless of whether
  `sendResult.reason` (a real, already-typed field on `DurableSendOutcome`, see
  `src/lib/email-durable-claim.ts`) is actually `"blocked_non_production"` or `"dev_no_api_key"`.
  The two reasons are meaningfully different for a developer debugging a dev/QA environment — one
  means "add yourself to `EMAIL_DEV_ALLOWLIST`," the other means "no `RESEND_API_KEY` is set at
  all" — but today's message always suggests the allowlist fix even when the real problem is a
  missing key. B-73's new shared helper, `src/lib/durable-claim-row.ts`'s
  `durableOutcomeToRow()`, already makes exactly this distinction (it has two separate message
  constants, one per reason) for its two call sites (`dues_reminders`, `event_announcements`); this
  item is bringing `financial-report-send.ts`'s pre-existing, untouched inline `switch` up to that
  same precision, once that file is next legitimately open — not folding it into
  `durableOutcomeToRow()` itself, since `financial_report_sends` has a stricter invariant (a
  partial unique index on `success = true`) and its own established inline pattern that Phase 2/3
  of B-73 both explicitly ruled out-of-scope to touch. Fix: branch on `sendResult.reason` and use
  `durable-claim-row.ts`'s two existing message strings (or copy them) instead of the single
  `blockedError` constant. No schema change. Small enough this likely doesn't need a full Phase 1,
  but per this project's Bug-Fix Variant, it still gets a documented root-cause note and an
  explicit phase-skip notation in whatever work-log picks it up.

- [ ] **B-74 — The generic email-queue retry route has no awareness of any durable-claim table it
  doesn't own, which can re-open the exact double-send risk the claim exists to prevent.**
  (added 2026-09-25, from the 7-day test-coverage review, `docs/reviews/2026-09-25-test-coverage.md`;
  priority: should-do, needs a real Phase 1) `src/app/api/admin/email-queue/retry/route.ts` retries
  any `email_queue` row with `status = 'failed'`, with no join to and no awareness of
  `ledger_acknowledgments`, `financial_report_sends`, `dues_reminders`, or `event_announcements` —
  the durable "this was sent" tables DECISION-102 names. Each of those tables independently decides
  "sent" vs. "not sent" once, at the original send attempt, and — by design — leaves a failed
  attempt re-sendable from its own feature (`ledgerAcknowledgments.sentAt` reverts to null on
  failure; `financialReportSends`' partial unique index only ever covers a successful claim). If an
  admin instead retries the same underlying row from the generic `/admin/email-queue` screen and it
  succeeds, the message is actually delivered while the domain table's own claim is untouched — a
  human looking at the ack-letters or financial-reports screen sees "not sent" for something that
  already went out, and clicking "send" again there creates a genuine second delivery. For
  `dues_reminders`/`event_announcements` the consequence is milder but still real: the "last
  reminded"/"already announced" badge stays permanently wrong in the understating direction.
  Established by reading code across module boundaries (retry route confirmed to touch only
  `email_queue`; ack-letter and financial-report revert/re-attempt logic confirmed by their own
  test suites) — not reproduced live. Needs a real Phase 1: should the retry route look up and
  update any linked durable claim on success? Should a claim-bearing `email_queue` row be excluded
  from the generic retry UI and only retryable from its own feature? Recommended regression test
  once designed: send via a durable-claim caller such that it fails (claim reverts, `email_queue`
  row lands `failed`) → retry that row via the admin route → mock the retry as a Resend success →
  assert the claim table's own state, before and after the fix.

  **Amended 2026-10-02 (2026-10-02 test-coverage review): the exposure is both narrower and wider.**
  *Wider — the actor set.* DECISION-115 gates the retry route on `EMAIL_QUEUE_FEATURES`
  (`email_queue.manage` or `admin.users`), so since v1.88.0 the **`treasurer` role** — not only
  `admin.users` holders — can trigger the double-send path. Phase 1 must include that role in its
  permissions pass. *Narrower — the
  window.* The v1.85.0 retention purge deletes `email_queue` rows older than 183 days and the three
  claim tables' `email_queue_id` FKs are `ON DELETE SET NULL` (verified in the dev DB), so only
  rows younger than about six months are retryable. Status unchanged: still open, no code change
  (`grep` for the four claim tables in the retry route is empty). See also B-136 (removes `admin.users`
  from the gate; does not remove `treasurer`) and gap P8 of the review (pin the three `email_queue`
  FKs to `SET NULL`; not filed).

- [x] **B-73 — `dues_reminders` and `event_announcements` read `sendBulkMemberEmail()`'s raw
  `.success` directly, the exact pre-DECISION-102 pattern, and were never migrated to the new
  durable-claim helpers.**
  (added 2026-09-25, resolved 2026-09-25 —
  `docs/work-log/2026-09-25-bulk-send-success-columns.md`) Fixed: both routes now go through
  `sendBulkMemberEmailForDurableClaim()` and a new shared helper, `src/lib/durable-claim-row.ts`,
  mapping the exhaustive `DurableSendOutcome` to an honest `{success, error}` row — a
  `not_delivered` (blocked or no-API-key) send now records `success: false` with a distinguishing
  reason, never a false `success: true`. No schema change; no wire-shape change to either route's
  JSON response. `dues/reminders/route.test.ts` created (10 tests, this route had none before);
  `events/[id]/announce/route.test.ts` extended (3 new tests) plus its existing mocks migrated to
  the new entrypoint. Original text preserved below for context.
  `src/app/api/admin/dues/reminders/route.ts` and
  `src/app/api/admin/events/[id]/announce/route.ts` both write `success: result?.success ?? false`
  into their durable per-recipient table straight off `sendBulkMemberEmail()`'s result.
  `SendBulkMemberEmailResult` now forwards `blocked`/`notAttempted` (DECISION-103), so `success:
  true` is returned — and written to the durable table — for a blocked-non-production or
  no-API-key send. Since `sendBulkMemberEmail()` unconditionally sets the bulk guard, every
  dev/QA test of either feature against real member/board addresses hits the blocked path,
  guaranteeing a false `success: true` row the next time either is manually tested outside
  production. Missed by 2026-09-25's own "hunt for a third instance"
  (`docs/work-log/2026-09-25-email-silent-success.md`) because that audit was scoped to "who writes
  `emailQueue.status` directly" (correctly clearing these two files of *that* defect) and never
  asked the separate caller-layer question DECISION-102 rule 2 poses. `dues/reminders/route.ts` has
  no test file at all; `events/[id]/announce/route.test.ts` exists (18 tests) but no test passes
  `blocked: true`/`notAttempted: true` through the mocked `sendBulkMemberEmail()`. Fix: migrate
  both routes to `sendBulkMemberEmailForDurableClaim()` (`src/lib/email-durable-claim.ts`), matching
  DECISION-103's two existing migrations — the type has no bare `success` field, making this exact
  mistake uncompilable. Implementer: api-developer.

- [ ] **B-72 — A permanent send failure is indistinguishable from a transient one in the retry UI.**
  (added 2026-09-25, from `docs/work-log/2026-09-25-shared-resend-attempt.md` Phase 6; priority:
  should-do, needs a real Phase 1) `attemptResendSend()` returns a `retryable` flag classifying the
  Resend error as permanent (revoked key, invalid from-address, validation error) or transient
  (rate limit, transport). `sendEmail()` uses it to skip wasted in-request retries. The email-queue
  retry route **receives it and discards it** — `.retryable` appears nowhere in that route. So an
  admin retrying a message that can never succeed sees exactly the same `failed` + `nextRetryAt`
  outcome as one that merely needs a moment, with nothing to tell them apart. They can retry a
  revoked-key failure indefinitely and learn nothing.
  This predates the B-68 extraction (the retry route never classified at all); B-68 deliberately
  preserved the asymmetry because a behaviour-identical refactor should stay behaviour-identical.
  Resolving it is a **UX and scheduling decision** — should a permanent failure be labelled, hidden
  from bulk retry, or block retry entirely? — so it needs a genuine Phase 1, not a cleanup pass.

- [ ] **B-71 — `listReadyToSendReports()` recomputes every already-`sent` month forever; no skip-window.**
  (added 2026-09-25, from QA's Phase 5 review of the ready-to-send-badge feature,
  `docs/work-log/2026-09-25-ready-to-send-badge.md`; priority: should-do, not urgent today)
  `listReadyToSendReports()` (`src/lib/financial-report-send.ts`) walks every month from
  `CUTOFF_MONTH` through each entity's latest open month on **every call**, recomputing a full
  `MonthlyStatement` via `getMonthlyStatement()` for each one — roughly **15-16 sequential DB round
  trips per (entity, month)** (two full `getFundReport()` calls, each 6 sequential queries, plus
  gating checks). There is no skip for a month whose `state` is already `"sent"`. QA's numbers:
  ~30 round trips/render at 1 elapsed month, ~360 at 12 elapsed months, ~720 at 24 — and this now
  runs on **every admin page render** for a `FEATURES.LEDGER_REPORT_SEND` holder (not just on
  `/admin/ledger/reports`), because B-69 moved the count into the admin layout for the nav badge.
  QA's assessment: this plausibly degrades the whole admin area within about a year of ship, for
  any admin/treasurer account, regardless of how promptly statements are sent — the range only
  grows, month over month, forever.

  **Immediate stopgap already shipped** (same work-log, this task, 2026-09-25): a 2-minute
  module-level TTL cache around `getReadyToSendReportCount()` specifically
  (`getReadyToSendReportCountCached()`), used only by the admin layout's badge fetch. This bounds
  *how often* the expensive walk runs (at most once per 2 minutes per server instance, instead of
  once per page render) but does **not** bound its *size* as the calendar advances — the walk
  itself still gets slower every month, just less frequently paid for. `listReadyToSendReports()`
  itself (the Reports page panel, and re-validated fresh inside `sendMonthlyReportToBoard()`)
  remains deliberately uncached and exact — this backlog item must not touch that guarantee.

  **The real fix is a product decision, not just an optimization.** The tempting fix — skip
  `getMonthlyStatement()` entirely for any month already `state: "sent"` — doesn't work as stated,
  because detecting `state: "corrected"` (a books correction made to an already-sent month)
  *requires* recomputing that month's fingerprint to compare against the stored one. Skipping
  sent months entirely would silently stop catching corrections to old months. The likely shape is
  a **trailing window**: only recompute-and-compare the last N elapsed months (e.g. 2-3) for
  possible correction, and treat anything older that's already `sent` as settled without
  recomputation. That means choosing N — i.e., deciding **how far back a books correction can
  still be caught and re-flagged as "corrected, needs resend"** — which is a policy call for
  whoever owns the treasury workflow, not something to pick unilaterally inside a performance fix.
  Needs Phase 1 (analyst) before implementation: what's an acceptable correction-detection window
  in practice, and does it ever need to be reopened wider (e.g. during an audit)?

  **Forcing function (added 2026-09-25, on analyst's Phase 6 recommendation):** this item has a
  *deadline*, not just a priority. Act on it when the walked range reaches **~6 months past
  `CUTOFF_MONTH` (i.e. by 2026-03)**, not when a slowdown becomes visible — by then the admin area
  is already degraded for every `ledger.report_send` holder. **The 30-day Code review must check
  this item explicitly each cycle** and report the current walked-month count. This forcing
  function exists because 2026-09-25 produced six same-shaped defects whose common thread was a
  correct diagnosis sitting in a document nobody re-opened on schedule; a well-specified backlog
  entry alone was judged insufficient for this one.

- [x] **B-70 — No type/lint enforcement that a durable-claim caller checks `SendEmailResult.blocked`.**
  (added 2026-09-25, resolved 2026-09-25 — see DECISION-103, `docs/work-log/2026-09-25-send-result-type.md`,
  Phase 6: SHIP WITH NOTES) DECISION-102
  requires any caller writing a durable, hard-to-reverse "this was sent" claim to branch on
  `sendEmail()`'s full three-way outcome (delivered / failed / blocked), not on the boolean
  `success` field alone — `blocked` is optional on `SendEmailResult` and nothing today stops a new
  caller from reading `success` alone and repeating the financial-report false-claim defect
  (fixed 2026-09-25) or the still-open B-67. Candidate fixes, in order of preference: (a) a
  discriminated-union return type that removes `success` as a shortcut and forces every caller to
  handle three cases; (b) a second, narrower helper (`sendEmailForDurableClaim()`, or similar)
  with no bare `success` field, reserved for durable-claim callers; (c) a lint rule flagging a
  `.success` read on a `SendEmailResult`-typed value outside `sendEmail()`/`sendBulkMemberEmail()`
  themselves. Until this lands, catching a new violation is review-only — flag it explicitly in
  any future architect/tech-lead review of a feature that persists a "sent" outcome.

  **Extended 2026-09-25 (after the B-67 fix):** a fifth instance of this class was found while
  fixing B-67 — `SendBulkMemberEmailResult` in `src/lib/email.ts` **does not propagate `blocked`
  at all**, so every durable-claim caller routed through `sendBulkMemberEmail()` is structurally
  unable to obey DECISION-102's caller rule even if it wants to. B-67's fix had to work around
  this by reading back each message's persisted `email_queue.status` — correct, and it avoided
  duplicating the guard predicate, but indirect. Propagating `blocked` through
  `SendBulkMemberEmailResult` belongs in this item's scope: the point of the discriminated-union
  redesign is that a caller *cannot* fail to handle the third outcome, and a wrapper type that
  silently drops it defeats that at the first hop.

  **Phase 3 design complete 2026-09-25 — `docs/work-log/2026-09-25-send-result-type.md`,
  DECISION-103.** Chose option (b): a second, narrower helper pair
  (`sendEmailForDurableClaim()` / `sendBulkMemberEmailForDurableClaim()`, new file
  `src/lib/email-durable-claim.ts`) whose return type has no bare `success` field at all, rather
  than rewriting `SendEmailResult` everywhere. `sendEmail()`/`sendBulkMemberEmail()` keep their
  exact existing contract (DECISION-085 holds, the 17+4 guardrail tests are untouched); the other
  ~16 call sites see zero churn. `SendBulkMemberEmailResult` gains the `blocked` propagation this
  extension asked for, plus a further fix found during design: a `notAttempted` field for the
  `dev_no_api_key` path, a sixth latent instance of the same defect shape that neither `blocked`
  nor B-67's read-back workaround covered. The two known durable-claim callers migrate to the new
  functions; the ack-letter DB read-back workaround is deleted, not just pinned. Implementer:
  api-developer. Does not absorb B-68 (separate layer, separately filed).

- [x] **B-67 — A blocked (non-production) send still satisfies the acknowledgment-letter claim.**
  (added 2026-09-25, found while fixing the same defect in `financial-report-send.ts`; priority: should-do)
  `emailAcknowledgmentLetters()` in `src/lib/ledger-acknowledgment-letter-queries.ts` claims the
  acknowledgment atomically **before** sending and reverts only when every address genuinely fails. A
  merely *blocked* address (non-production, per DECISION-085) returns `success: true` from `sendEmail()`,
  so `anySucceeded` stays true and the claim sticks — the row records a donor receipt as sent that was
  never delivered, and because the claim is deliberately permanent ("a donor must never receive one
  receipt twice") nobody can re-send it. Same defect class as the financial-report false claim fixed on
  2026-09-25, but with the timing inverted and higher stakes, since the subject is a donor receipt.
  `sendEmail()` now exposes a `blocked?: true` field for exactly this — the fix is to consult it.
  Needs a short design pass first: what *should* "blocked, not delivered, not failed" mean for an
  acknowledgment? Lower-severity cousins: the per-recipient `event_announcements` and `dues_reminders`
  writes record the same inaccuracy but carry no durable claim, so nothing becomes un-resendable.
  **Closed 2026-09-25 — `docs/work-log/2026-09-25-ack-letter-blocked-claim.md` (bug-fix variant, Phases
  1–3 skipped per DECISION-102's existing diagnosis).** `emailAcknowledgmentLetters()` now branches on the
  full three-way outcome: any address genuinely delivered keeps the claim (`emailed`), zero delivered with
  a real rejection reports `failed` and reverts, zero delivered with everything blocked reports a new
  `blocked` status and reverts. Because `sendBulkMemberEmail()` doesn't forward `sendEmail()`'s `blocked`
  field, the fix reads back `email_queue.status` for the batch's own queued rows — a documented,
  caller-specific workaround, not a new general pattern. Analyst Phase 6: **SHIP WITH NOTES** — both halves
  of the invariant hold (verified independently, not just re-read from qa's report); two follow-ups filed
  (soften the `"blocked"` reason copy for a non-technical reader; add a pinning test for the read-back
  workaround's reachability assumption, since nothing today would catch it silently breaking if
  `sendBulkMemberEmail()`'s bulk-guard behavior ever changes). See that work-log's Phase 6 section for the
  analyst's position that B-70 should now gate any *new* durable-claim email caller.

- [x] **B-65 — `sendEmail()` discards the Resend SDK's returned `error` and records the send as `sent`.**
  (added 2026-09-25, from `docs/work-log/2026-09-25-email-silent-success.md`; priority: **high — this is the
  bug that caused the 2026-08-28 → 2026-09-25 outage**) Resend's SDK v6 returns `{ data, error }` and does
  **not throw** on API errors. `src/lib/email.ts`'s primary send path does `await resend.emails.send(...)`
  and discards the result, then unconditionally writes `status: 'sent'`. So a revoked key (401), an
  unverified domain, an exceeded quota, or a suppressed recipient all resolve normally, `catch` never fires,
  and the queue records a delivery that never happened. This is exactly how ~34 real messages were lost for
  a month with zero failed rows to show for it. The **retry** path was fixed (it now inspects `error`); the
  primary path was deliberately left out of that scope. Fix = check `error` and treat non-null as a failure,
  mirroring what `handleTargetedRetry()` already does.
  **Closed 2026-09-25 — `docs/work-log/2026-09-25-sendemail-unchecked-error.md` (bug-fix variant, Phases
  1–3 skipped, root cause already diagnosed by the task brief).** `sendEmail()`'s primary send loop now
  inspects `result?.error`, classifies it permanent-vs-retryable against Resend's `RESEND_ERROR_CODE_KEY`
  enum, and lands `status: 'failed'` with the real message on any unresolved error — never `sent`. QA
  independently reproduced the pre-fix failure (5/7 new regression tests fail against the stashed pre-fix
  code) and confirmed the fix on the two highest-stakes call sites (acknowledgment-letter claim,
  event-announcement per-recipient rows). See B-68 below for the one follow-up this shipped with.

- [x] **B-68 — Extract a shared `attemptResendSend()` helper for `sendEmail()` and the email-queue retry
  route.** (added 2026-09-25, follow-up from closing B-65, `docs/work-log/2026-09-25-sendemail-unchecked-error.md`;
  priority: should-do) `sendEmail()`'s send loop (`src/lib/email.ts`) and `attemptSend()` in
  `src/app/api/admin/email-queue/retry/route.ts` both now independently implement "a resolved `{ error }`
  from `resend.emails.send()` is a failure, never a success" — the exact decision CLAUDE.md's duplication
  rule targets when the same decision lives in more than one place. The two are not fully identical
  (`sendEmail()` additionally classifies permanent-vs-retryable Resend error codes; the retry route treats
  every failure as retryable-by-admin-click, which is a defensible but undocumented-as-permanent
  divergence) and are currently kept in sync only by hand-written, two-way pointer comments in both files —
  not a build-time guarantee. Proposed: a small `attemptResendSend(resend, params): Promise<{success:true} |
  {success:false, error:string, retryable:boolean}>` in `src/lib/email-guard.ts` or a new
  `src/lib/resend-send.ts`, used by both call sites, folding the permanent/retryable classification in for
  both. Not a correctness bug today (both paths are independently verified correct), so this doesn't block
  anything currently in flight — but the pointer-comment mitigation is exactly the "protected only by
  someone remembering" pattern that let the original B-65/B-66/B-67-class bugs survive.

- [x] **B-66 — A retry stranded at `retrying` is invisible and un-retryable.**
  (added 2026-09-25, from `docs/work-log/2026-09-25-email-silent-success.md` Phase 5 re-verification;
  priority: should-do) The duplicate-send fix claims a row atomically via
  `UPDATE ... SET status='retrying' WHERE id=$1 AND status='failed' RETURNING id` before sending, and
  `settleClaim()` always writes a terminal status. But a JS `try/catch` cannot survive a hard process death
  — a Vercel function timeout, an instance kill, or a deploy landing mid-request. A row left at `retrying`
  is then invisible to **both** retry paths (both require `status='failed'`), to all three sections of
  `/admin/email-queue`, and to the failed-count nav badge: permanently un-retryable and silently uncounted.
  Narrow and low-probability, and strictly better than the duplicate-send hazard it replaced, but it is the
  same *shape* as the bug this whole work-log exists to fix. Proposed fix (from qa): add a `retrying_at`
  timestamp column and fold a staleness reset (`retrying` older than N minutes → back to `failed`) into the
  existing bulk sweep — no new cron infrastructure required, which matters given this project deliberately
  has none.
  **Closed 2026-09-25 — `docs/work-log/2026-09-25-retry-stranding.md` (bug-fix variant, Phase 2 skipped and
  documented).** Added `email_queue.retrying_at`, `RETRY_STALE_MINUTES = 5` (a 30x margin over Vercel
  Hobby's 10-second function cap, verified absent any `vercel.json`/`maxDuration`), and
  `resetStaleRetryingEmails()` called from both the bulk sweep and the `/admin/email-queue` page load, plus
  a read-only fold-in on the failed-count badge — no new cron infrastructure. A stranded row is now visible
  within 5 minutes and self-heals with no manual SQL. Analyst Phase 6: **SHIP WITH NOTES** — invisibility is
  genuinely cured (traced independently); two follow-ups filed (cross-reference the hosting-tier assumption
  from a location a future plan/timeout change would actually touch, not only from `RETRY_STALE_MINUTES`'s
  own file; watch the failed-count badge's independent staleness predicate if a third caller ever needs the
  same check). See that work-log's Phase 6 section for detail.

- [x] **B-69 — No nav-level signal that a financial statement is ready to send to the board.**
  (added 2026-09-25, Phase 6 follow-up from `docs/work-log/2026-09-25-financial-report-auto-send.md`;
  priority: should-do) The board-send feature is deliberately one-click, not literal autosend — the
  treasurer must reconcile (on `/admin/ledger/[fundSlug]`), then separately visit `/admin/ledger/reports`
  and click "Send to Board." Nothing prompts that second visit: no nav badge, no toast on reconciliation
  close, no reminder if a month sits `never_sent` or `corrected` for a week. The admin sidebar already
  grew exactly this kind of signal today for a different silent-state problem
  (`failedEmailCount` in `src/components/admin/admin-sidebar.tsx`, wired in
  `src/app/(dashboard)/admin/layout.tsx`) — the same pattern (a cheap count query, gated on the same
  permission that gates the action, `formatBadgeCount`-capped) would close this gap: a small "N ready to
  send" badge on the Ledger/Reports nav entry, visible only to `LEDGER_REPORT_SEND` holders, computed from
  `listReadyToSendReports()`'s existing `never_sent`/`corrected` count. Without it, the honest risk is that
  the treasurer reconciles monthly but doesn't habitually revisit the Reports page afterward, and the
  board simply doesn't get statements — the exact failure mode "autosend" was meant to prevent, now
  reintroduced one layer up as "remember to click."

- [ ] **B-64 — Persist `replyTo` on `email_queue` so a retried send keeps it.**
  (added 2026-09-25, from `docs/work-log/2026-09-25-proposal-board-email.md` Phase 5;
  priority: should-do) `SendEmailOptions` accepts `replyTo` and passes it to Resend on the
  first attempt, but `email_queue` has no `reply_to` column and `sendEmail()`'s insert never
  stores it. The retry route (`src/app/api/admin/email-queue/retry/route.ts`) re-sends the
  persisted row directly, bypassing `sendEmail()` — so a retried message silently loses its
  Reply-To and lands back at `noreply@`. This is the same failure shape DECISION-092 fixed for
  attachments (persisted in `email_queue.attachments` precisely because the retry path bypasses
  `sendEmail()`); `replyTo` was never given the same treatment. Pre-existing and shared: at least
  6 `sendEmail()` callers set `replyTo` today, including the proposal board notification, and all
  of them inherit the gap. Fix = add a `reply_to` column (idempotent migration + `schema.ts`),
  persist it on insert, and forward it from the retry route.

- [ ] **B-13 — Centralize the ledger payment-method list + labels.**
  (added 2026-07-22, priority: should-do) The expense/ledger payment-method set
  (`check/cash/zeffy/debit_card/bill_pay/other`) is duplicated across three API validators
  (`transactions`, `transactions/[id]`, reconciliation `create-from-bank-line`) and two
  `METHOD_LABELS` dropdown maps — adding "Bill Pay" (2026-07-22) meant editing six places, and the
  reimbursement pay set drifted to a smaller `check/cash/other` list. Hoist one shared const +
  label map into `src/lib/` and import everywhere. While there: the register/fund-detail cell
  (`[fundSlug]/page.tsx` ~L455) renders the raw stored value with CSS `capitalize`, so `debit_card`
  and `bill_pay` show as "Debit_card" / "Bill_pay" — route it through the shared label map too.
  **Priority note (2026-09-05):** re-checked — still duplicated (`transaction-form.tsx`,
  `reconciliation-create-from-bank-line-dialog.tsx`, `pay-reimbursement-dialog.tsx`, `dues.ts`, and
  others still hold their own copies; no shared `PAYMENT_METHODS`/`METHOD_LABELS` constant exists).
  CLAUDE.md's own "Duplication Is a Review Finding" rule names exactly this shape of problem.

- [ ] **B-27 — Increment 2: soft-delete/restore-until-finalize for budget
  lines.**
  (added 2026-07-28, deferred from `docs/work-log/2026-07-28-budgeting-page-redesign.md`
  Phase 1's recommended two-increment split; priority: medium) The treasurer's
  original request item #4 — removing a budget line marks it "deleted" with a
  visible restore toggle instead of immediately hard-deleting it, and the
  deletion only takes effect when the budget is finalized (approve & lock).
  Phase 1 spec'd this as a persisted `pending_delete_at` nullable timestamp on
  `ledger_budgets` (schema.ts:772), excluded from the live balance calc
  immediately, committed (rows hard-deleted) in the same transaction as the
  finalize/lock write, gated identically to today's `showRemoveControl`
  (`canManage && !locked`). Cause-line-grain removal (`ledgerBudgetLines`,
  `BudgetCauseEditor`) stays hard-delete — out of scope, unchanged. This is a
  genuine new persisted state machine interacting with the existing lock
  invariant (`assertBudgetUnlocked`) and needs its own architect + tech-lead
  pass (Phase 2/3), not a continuation of Increment 1's accelerated pipeline.
  See Phase 1's "Gaps"/"Open Questions" sections in that work-log for the
  resolved design questions (implicit-restore-on-edit, confirm-dialog removal,
  balance-calc exclusion) to carry into Phase 3.

- [ ] **B-32 — Post-changes budget analysis pass.**
  (added 2026-07-29, priority: medium — process) Once B-29/B-30/B-31 and the
  star/notes feature land, Chris wants a **round of analysis** over the budgeting
  surface end-to-end: does budget → transaction → report trace cleanly, are the new
  add/remove flows actually meeting-usable, did the explicit link improve
  budget-vs-actual, is the mailed PDF review-ready. Run this as an analyst-led review
  (Phase 6-style shipped-vs-intent across the whole program, not one feature), and
  feed anything it surfaces back here as new B-items.
  **Priority note (2026-09-05):** B-29, B-30, B-31, and the star/notes feature have all since
  shipped (see the "Likely obsolete" tier below for evidence) — this analysis pass is now ripe to
  run and shouldn't wait much longer, since the context for what changed will only get staler.

- [ ] **B-46 — Consolidate the copy-pasted scaffolding around every email send.**
  *(Raised 2026-08-12 by the treasurer, after the guardrail incident.)*

  Not the send sites themselves: ~18 features legitimately send different messages. It is the
  boilerplate repeated around each one, counted 2026-08-12:

  | Duplicated | 2026-08-12 | 2026-09-10 |
  |---|---|---|
  | `process.env.RESEND_FROM_EMAIL ?? "noreply@westervillelions.org"` | 12 | **15** |
  | Hand-rolled HTML escaper | 6 | **4 implementations in 2 disagreeing shapes** |
  | `NEXTAUTH_URL` fallback for building links into emails | 8 | **19** |

  **This is growing while the item sits open.** Re-counted by the 2026-09-10 code review:
  the from-address is up 12 → 15 and the app-URL fallback 8 → 19, in a month. The escaper
  count fell only because a shared module was built to absorb them — and then four copies
  survived it, in two shapes that disagree with each other.

  **It has already produced one real defect.** Of those 19 app-URL sites,
  `src/app/api/auth/forgot-password/route.ts` had *no fallback at all* — a bare
  `${process.env.NEXTAUTH_URL}`. With the env var unset, the password-reset email would
  have carried a literal `undefined/reset-password?token=…` link, locking the recipient out
  with nothing to explain why. Fixed in place 2026-09-10, but that is the second time this
  cluster has produced a bug caught by luck rather than structure (the first being the
  omitted escaper below). The remaining 18 sites still use at least three different shapes,
  including `?? ""`, which yields a relative URL that is broken inside an email.

  Adjacent, same root cause, found by the same review: **37 files carry a local date
  formatter, 13 of them byte-identical** — several written specifically to work around the
  naive-timestamp-as-UTC bug this project has now hit four times (DECISION-001,
  DECISION-015, the 2026-08 meeting-schedule import, and `ack-queue.tsx` on 2026-09-10).
  Thirteen independent copies of the same correct workaround is thirteen chances to write
  the incorrect one, and it happened at least once.

  **Why it matters beyond tidiness.** A rule that lives in twelve places is twelve places to
  get it wrong, and no place to change it. The 2026-08-12 incident turned on exactly this
  class of problem: behaviour that should have been decided once, centrally, was instead
  scattered and therefore unreviewable. The escaper is worse than untidy — one copy was
  missing entirely from the proposal emails until it was caught in review, which meant
  member-supplied text going unescaped into a mail sent to the whole board.

  **Shape of the fix:** a small `src/lib/email-compose.ts` owning the from-address, the app
  URL, and escaping, so a send site supplies only its recipient, subject and body. Mechanical
  and well covered by tests, but touches ~18 files, so it wants its own pass rather than being
  smuggled into a feature.

- [ ] **B-48 — Route-level automated test for the treasury CC rule at the five existing ledger
  send sites.** *(Raised 2026-08-12, Phase 6 of Dues Reminder Emails.)*

  The treasury CC rule (`resolveTreasurer()` CC'd onto every treasury email) is applied
  correctly at all five existing send sites — three in
  `src/app/api/admin/ledger/reimbursements/[id]/route.ts` (approved/rejected/paid) and two in
  `src/app/api/admin/ledger/transactions/route.ts` (the `LEDGER_APPROVE`-approver-loop
  notifications) — confirmed by direct code review during Phase 6. But that review is the only
  coverage: `resolveTreasurer()` itself is unit-tested, and the dues-reminder path is
  unit-tested, but no test exercises the CC behavior at these five specific call sites. QA
  deliberately declined to live-trigger them, correctly, given that doing exactly that mid-build
  is what mailed 16 real board members (see the `ff613f1` incident). A future refactor of the
  ledger routes could silently drop the CC and nothing would fail red.

  **Shape of the fix:** mock `resolveTreasurer()` and `sendEmail()` the way
  `dues-reminders.test.ts` mocks its own dependencies (no live transaction, no live send) and
  assert the `cc` field is present when `resolveTreasurer()` resolves and absent — not thrown —
  when it doesn't. `src/app/api/admin/ledger/reimbursements/[id]/route.ts` has no `route.test.ts`
  at all today; this is also the first coverage of that file.
  **Priority note (2026-09-05):** re-confirmed still true — no `route.test.ts` exists for
  `reimbursements/[id]/route.ts`. Treasurer-facing email correctness during 990 filing season is
  a reasonable nudge to do this one sooner rather than later.

  **Update 2026-10-01 (DECISION-106):** the reimbursement-route half is folded into
  `docs/work-log/2026-10-01-reimbursements-no-board-approval.md` Phase 3 (a new `route.test.ts` for the admin
  reimbursement `[id]` route asserts the CC on rejected/paid and the tolerant no-CC path, and the submit route gets
  its own test). The reimbursement `approve` CC site no longer exists, so the existing-site count is **four**, not
  five: two in the reimbursement route (rejected/paid) and the two `LEDGER_APPROVE`-approver-loop notifications in
  `src/app/api/admin/ledger/transactions/route.ts`. The two transactions-route sites remain open under this item.

- [ ] **B-53 — Six e2e specs are red on `main` outside the feature that surfaced them (dev-DB
  fixture/date drift, not a code regression).**
  *(Raised 2026-09-03, Phase 6 of Social Media Post Requests; QA's Phase 5 full
  `pnpm test:e2e` run.)*

  A full-suite run (145 tests, 24 spec files) showed 7 failures — all in
  `budget-star-notes.spec.ts`, `budgeting-restructure.spec.ts`, `cancel-occurrence.spec.ts`,
  `ledger-search.spec.ts`, `prior-year-cause-line-reconcile.spec.ts`, and
  `transaction-budget-line-link.spec.ts` — none referencing `social_requests` or any file
  the Social Media Post Requests feature touched. QA's read of the failure messages points to
  dev-DB fixture/category drift (a missing "Community & Civic" budget category, a
  cancelled-occurrence error-string mismatch, a stale fiscal-year-filter assumption) rather
  than a product regression. `cancel-occurrence.spec.ts` specifically failed on the same
  hardcoded-date-rot class the 2026-06-24 test-coverage review already fixed once
  (`CANCEL_DATE`/`SIGNUP_BLOCKED_DATE` advancing past "today" again) — the earlier fix was a
  one-time date bump, not a structural fix, so it has now rotted a second time. A red
  full-suite run is a real signal worth closing even when the change under review is
  unrelated and green.

  **Shape of the fix:** re-anchor `cancel-occurrence.spec.ts`'s hardcoded dates relative to
  the current date (or compute them at runtime) so this class of rot can't recur; refresh or
  seed the dev DB's "Community & Civic" budget category fixture; re-run the other four specs
  individually to isolate whether each is a fixture gap or an actual assertion drift, and fix
  or re-anchor each at the next 7-day test-coverage review.

  **Update (2026-09-04, pre-push full-suite re-run):** re-ran the full suite a few hours after
  QA's pass, immediately before pushing this feature — 8 failures this time, same six spec
  files plus a new one, `recurring-signup-rollup.spec.ts` ("admin events list shows sum of
  RSVPs across two occurrences"). Consistent with the drift theory above (the fixture state
  keeps moving under a shared dev DB), not a regression from this push — the new
  `social-requests-flow.spec.ts` suite was isolated and re-run separately: 8/8 green. Raising
  the failure count and file list here rather than opening a duplicate item.

  **Update (2026-09-04, QA Phase 5 of Event Announcement Emails):** full-suite re-run showed 9
  failures — `cancel-occurrence.spec.ts` (2, confirmed via isolated re-run to be the same
  hardcoded-date-rot class already named above: `CANCEL_DATE`/`SIGNUP_BLOCKED_DATE` have drifted
  into the past again), plus the same six ledger/budgeting/rollup files already listed here
  (`budget-star-notes`, `budgeting-restructure`, `ledger-search`,
  `prior-year-cause-line-reconcile`, `recurring-signup-rollup`, `transaction-budget-line-link`) —
  no new spec files, picture unchanged from the pre-push update above. One additional failure,
  `write-in-signups.spec.ts`, appeared only in the full-parallel run and passed clean in
  isolation — concurrent-worker interference (`fullyParallel: true`, shared dev DB), not a fixture
  regression, and not added to the file list above since it isn't reproducible standalone. None of
  the 9 reference `event_announcements`, `email.ts`, or any file Event Announcement Emails
  touched. Confirms this item is still an accurate, current picture as of 2026-09-04 — no scope
  change needed.
  **Priority note (2026-09-05):** this has now been re-confirmed stale across at least three
  separate feature passes without being fixed — the CI signal on the whole suite degrades a
  little further each time. Worth fixing at the very next 7-day test-coverage review rather than
  deferring again.

- [ ] **B-57 — Receipt-proxy download routes carry the same buffered-response exposure Club
  Files' download route was built to avoid.**
  *(Raised 2026-09-04, Phase 2/3 of Club Files; flagged again by analyst at Phase 6 for the
  30-day code review.)*

  Club Files' download route (`GET /api/club-files/[id]/download`) builds a genuinely streamed
  `Response` (`ReadableStream`, 256KB slices) specifically because Vercel Functions cap a
  *buffered* response body at 4.5MB — a single large `Uint8Array` body does not bypass that cap,
  only a true stream does. The existing `ledger_receipt_files` download routes still use the
  older `receiptBytesToBodyInit()` buffered-`Uint8Array`-as-body pattern at their 10MB cap, which
  is close enough to the 4.5MB ceiling to be a real latent risk on a large receipt image, not
  just a theoretical one. **Shape of the fix:** port the receipt-proxy download route(s) to the
  same `ReadableStream` pattern Club Files now uses (`src/app/api/club-files/[id]/download/
  route.ts` is the reference implementation) — no new dependency, contained change. Owner: the
  30-day code review (architect) per CLAUDE.md's cadence, or api-developer as a standalone fix
  whenever the receipt-proxy routes are next touched.
  **Priority note (2026-09-05):** ranked by real-world likelihood, not the theoretical
  worst-case framing above — a receipt photo landing close enough to 4.5MB to actually trip this
  requires a fairly large phone photo upload, which happens but isn't the common case. Real and
  worth fixing at the next code review pass; not urgent enough to jump to Now.

- [ ] **B-59 — Event type field + public calendar badges.** *(Raised 2026-09-04, site review.)*
  The public calendar lists ~14 internal General/Activities meetings alongside genuine community
  events with no distinction — it reads "closed club" on the site's main recruiting surface. The
  `events` table has no type/category field, so this needs schema (database-admin) + UI
  (ux-developer): a `kind` or similar column, badges ("Open to everyone" vs "Club meeting —
  visitors welcome"), and optionally a default public-view filter. Do not infer type from titles.
  **Priority note (2026-09-05):** public-site trust/conversion follow-up in the same family as
  B-58/B-60, which shipped in v1.75.0 — confirmed still fully unbuilt (`events` table has no
  `kind`/`type`/`category` column in `schema.ts`).

- [ ] **B-155 — Password reset drops the sign-in callback.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 1 side finding N3 and Phase 2 R4; priority: should-do, medium; needs the auth-email review)
  The chain `/signin` (links to `/forgot-password` with no `callbackUrl`) → `/api/auth/forgot-password` (builds the reset link in the email, no `callbackUrl`) → `/reset-password` (`router.push("/signin")`, `reset-password/page.tsx` ~line 105) → `/signin` never carries `callbackUrl`, so a member who followed an email deep link and had to reset their password lands on `/members` instead of the page they were sent to. `/register` has the same drop after account creation (`router.push("/signin")`). Fix: `/signin` passes `callbackUrl` to `/forgot-password`; the forgot-password API accepts it, validates it with `safeCallbackPath()` (introduced by the approvals pipeline, `src/lib/safe-callback-path.ts`, same-origin path only), and embeds it in the reset link; `/reset-password` forwards it to `/signin`; `/register` forwards it too. Must not widen the reset token's scope, must never log the callback alongside the token, and the queued reset-link body is a credential already redacted by `redactQueuedEmailHtml()` (DECISION-115). Changing an auth email and its token flow is why this is its own item with its own security review.

---

## Later

- [ ] **B-249 — Suggested matches do not count rows of a month that has no session yet.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`; low) Next month's rows in a download are stored as out of period, so an entry meant for one of them can be suggested for this month's row of the same amount. The 30/3 pre-tick limits it. Unmeasured.

- [ ] **B-250 — Let an exact check number outrank a numberless row of the same amount.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`; low) Under the strict rule a card or fee row of the same amount stops a check row's exact-number entry from being suggested; the treasurer matches it by hand. Do only if the replay or live use shows it happens. Unmeasured.

- [ ] **B-251 — `overflow-x` on `html` and `body` stops `position: sticky` against the window.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`; low) Consider `overflow-x: clip` on `body`, and check every page.

- [ ] **B-252 — Suggested matches polish.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`; low) (a) After a confirm that leaves pairs in the panel, or a failed confirm, move keyboard focus to the panel heading or the result. (b) Order same-day pairs like the bank table (`joinSuggestions` by `bankLines`).

- [ ] **B-241 — Move a match from a replaced bank row to its replacement in one step.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; low) Today: Remove the flagged row, then match again. Matters mostly for batch matches.

- [ ] **B-243 — One upload feeds every open reconciliation session on the account.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; low) A download spanning two open months is uploaded twice today.

- [ ] **B-244 — Upload history and a "new since last upload" marker on bank rows.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; low)

- [ ] **B-245 — Serialize the "later month already closed" rule between Reopen and Close.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; low) Each locks only its own session row, so closing April while reopening March can leave March open under a closed April. Measured 2026-12-25: a Reopen sent up to 400 ms after a Close got through every time on the dev setup; one at a time it is refused. A per-account lock would fix it.

- [ ] **B-247 — A month-end download can be read as an older file when the bank re-dates its newest row backwards.**
  (added 2026-12-25 from Phase 5 of `docs/work-log/2026-12-25-month-long-reconciliation.md`; low) If the newest loaded row moves to an earlier date and the file holds nothing later, the file ends before what is loaded: the stale row is not flagged and Close still asks for an upload made after month end. Workaround: unmatch and remove the old row, then upload again. Pending rows, the usual re-dated ones, are never stored, so this should be rare. `reconciliation-upload.ts` (`olderFile`).

- [ ] **B-246 — Transfer-pair delete and `PATCH ?both` lock the two rows out of id order.**
  (added 2026-12-25 from `docs/work-log/2026-12-25-month-long-reconciliation.md`; low) Either can deadlock with Close or Reopen when both legs sit in one session; Postgres aborts one side with nothing partly written. The session routes answer 409 "try again"; the ledger route returns 500. Lock both legs in ascending id, or map 40P01. Believed, unmeasured (LC7).

- [ ] **B-170 — White Cane page after the campaign: where-it-went line, roll forward, optional `/donate` card.**
  (added 2026-10-11 from `docs/work-log/2026-10-11-white-cane-page.md`, Phase 3; priority: after Oct 31, 2026)
  When the window closes, add a "where it went" line to `/white-cane` with the total and the funded projects (board facts, not ours). (Updated 2026-10-12: the page already rolls forward on its own each September; next year needs only a new Zeffy share link in `campaign-facts.ts` if the form changes.) Optionally add a `campaigns` row so `/donate` lists the White Cane card during the window (deactivate Nov 1); the page itself stays DB-free by design.

- [ ] **B-167 — Santa's Workshop family tracking and volunteer check-in (event phase 2).**
  (added 2026-10-11 from `docs/work-log/2026-10-11-santas-workshop-signup.md`, Phase 6 follow-up; priority: only if the chair says yes to the tracking card; depends on B-166)
  Design note from the outside review (2026-10-11): the identifying tag must be visible to the photographer but kept out of the finished frame; a photo attached to the wrong stuffy is hard to detect afterward. Pickup confirms the parent's name on the order in addition to the card; the card is not the sole pickup authorization.
  Per-family capability link (opaque high-entropy token, identical response for unknown and expired, rate limited), conductor roster with search and check-in that tolerates a weak signal in a restaurant lobby, photo station, a volunteer gate decided by whether volunteers have accounts (a new `FEATURES` key via `/add-permission`, or a short-lived link or PIN for non-members, rejected server-side not by hiding links), care-note text escaped and length-capped, retention of any family data decided up front. No email from the site unless a separate durable-send pipeline is opened.
  **Blocked on the chair's answers (work-log section 4):** whether to hand each family a QR tracking card at check-in with no email, and whether photos go live during Saturday or all at once that evening (5); who may collect on Sunday (6); and whether the conductor and photo helpers have club accounts or include spouses and youth who do not (7).
  **Note (2026-10-12, Phase 6 of increment 1):** when this ships, set `collagePath` and the closed-state collage link together; the sign-up page's static head reads the `WORKSHOP_2026` constant and must stay state-independent if `getPublicWorkshopFacts()` is ever flipped to a session row. Design: `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 3 complete, DECISION-121 to 125).
  **Slice 1 shipped 2026-10-12 (v1.94.0; Phase 6 SHIP WITH NOTES).** Carried into Slice 2 as a hard condition (N4): manual add registrant (admin, phone-usable, flagged `manual`, reason required, in history), refund Keep/Withdraw, per-stuffy attention dismissal, status buttons (draft/active/paused/closed), the worker code card and Test storage; until then comps and walk-ups are tracked on paper. Target Nov 20, latest the week of Dec 1 when tagging starts. **Measurement gate before Nov 8 (N5):** with a practice purchase of two tickets in one order, confirm the first real delivery verifies (Connect's "Last event of any kind" fills in), `Item.id` is stable and one ticket item per attendee, `status` for paid and refunded orders, the real question strings and answer shapes, and set `CONSENT_AFFIRMATIVE` to the real "yes" text (an unrecognised answer fails safe to no sharing, which would silently under-include opted-in families).
  **Slice 2 shipped 2026-10-12 (v1.95.0; Phase 6 SHIP WITH NOTES).** Carried: **(S2-N5, decide Dec 14)** Slice 5 (family page) stays on the must-ship list for Dec 20; if it has not landed and passed QA by Dec 14, `PickupResponse.familyUrl` becomes `string | null`, the pickup route returns null and the pickup panel hides the QR (a contract change; carrier tests updated); "family QR resolves, or is hidden by decision" is on the dry-run checklist. **(S2-N6, before the event, measurements not code)** `scripts/spike-drive.ts --apply` against the real service account and shared drive (lazy `googleapis` import time, 1 MB upload/download latency, whether permanent delete is allowed under the chosen role, what Test storage reports on the deployed host); a real iPhone and Android pass (camera prompt on the crew path, decode of three real stickers that must differ, whether the stickers encode a vendor URL, `<input capture>` return and reload in iOS Safari, a low-light portrait, the IndexedDB outbox surviving an airplane-mode toggle mid-upload and a closed tab); the deliberate storage-failure drill. `AUTH_SECRET` must not be rotated before Dec 20 (it derives the crew cookie and worker-code keys).
  **Slice 3 shipped 2026-10-13 (v1.96.0; Phase 6 SHIP WITH NOTES).** Orchestrator defaults adopted, chair to confirm (B-173): Santa and Mrs. Claus may appear in public pictures, children never; portraits uploaded after the last publish wait for "Publish late photos" like group photos (S3-N2). **Slice 5 must:** delete the photo bytes, stamp every photo `purged_at`, then set `public_purged_at` (the door does not read the session marker, S3-N7); the Jan 31, 2027 purge is a manual admin action (calendar reminder set). Open for the chair: should the sign-up page link to the collage after photo day (`collagePath` is null today; needs the real token and a deploy); who watches info@ and the contact form Dec 19 to 21 and can hide a photo that weekend.
  **Slice 4 shipped 2026-10-13 (v1.97.0; Phase 6 SHIP WITH NOTES).** Before the dry run: a test print at a photo counter from a practice export (portraits shot vertical and horizontal), the counter's file rules and turnaround recorded, the QR on the print scanned with an iPhone and an Android at arm's length, a 100-plus-frame export timed on the chair's laptop. `NEXTAUTH_URL` on Vercel must be exactly `https://westervillelions.org` or real-session frames are refused. If the chair supplies frame art it must be exactly 1200 x 1800 with the window kept clear.
  **Slice 5 shipped 2026-10-13 (v1.98.0; Phase 6 SHIP WITH NOTES; increment 2 overall SHIP WITH NOTES).** All five slices are in production; what remains is not code. The consolidated dry-run checklist and the dated to-do list for the user and the chair (Oct 30 Drive + practice form + chair decisions; Nov 5 Connect the real campaign; Nov 8 registration opens; Dec 1 tagging and a test print; Dec 7 week dry run; Dec 14 decisions; Dec 17 Test storage then Activate; Dec 18 morning Sync; Dec 19 review/publish/export; Dec 20 pickup; Dec 21 Close; Jan 19 and Jan 31, 2027 purges) are in the work-log's "Phase 6 — Increment 2 overall". Decision kept: the stuffy's name survives both purges as the tombstone (S5-N2) because it is not personal data and the February page needs a heading. The weakest links, in the analyst's order: Drive delete permission; the real Zeffy payload and consent wording; a printed frame's QR from a counter; real phones and stickers; the two purge dates.

- [ ] **B-168 — Santa's Workshop family-page delivery by email.**
  (added 2026-10-11; re-scoped 2026-10-12: the decided plan is a printed 4x6 frame carrying a QR to the day collage, not a memory book, and the per-stuffy family page ships inside B-167; priority: only after B-167, and only if the chair wants an email)
  What is left is emailing a family their page link. The site has no email path to non-member families, and an email that records "sent" is a durable-claim path: it must use `sendEmailForDurableClaim()` / `sendBulkMemberEmailForDurableClaim()` (DECISION-102/103) with an exhaustive outcome switch, and Phase 2 confirms that before design. A per-stuffy multi-scene book, a PDF and print-on-request are not planned (spec decisions 10 and 20).
- [ ] **B-148 — Pin the aged-fund loader SQL.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P4; priority: should-do, medium; the loader is the actual input behind the 2026-10-01 aged-fund bug report)
  `getOverview()` lines ~3170-3250 of `ledger-queries.ts`, including Query A2 (`COALESCE(SUM(CASE WHEN txn_date >= cutoff ...))` per public fund, `status = 'posted'`, `flow IN ('income','expense')`), are 0 of 22 statements covered and no e2e references the flag. The pure function `computeAgedPublicFunds` is 100% covered, but a one-character change in the loader (`>=` to `>`, dropping the `posted` filter, mis-handling the cutoff) would pass all unit tests and ship a wrong compliance flag. Extract the Query A2 block into a small function (or test it in place) and cover: SQL shape rendered through `PgDialect` (posted-only, income and expense, `txn_date >= cutoff::date`, grouped by fund and flow), the row-to-facts mapping (income window vs total, missing fund defaults to 0), and that the cutoff comes from `agedPublicFundCutoffDate(settings.holdingPeriodWarnDays)`.

- [ ] **B-149 — Reimbursement lifecycle e2e, including Mark Paid under deny-by-default email.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P5; priority: should-do, medium)
  The only reimbursement e2e is `ledger-reimbursement-correct.spec.ts`, which seeds paid rows by DB and states in its header that it "NEVER drives Mark Paid (it emails the member)". That premise predates deny-by-default outbound email: with a fixture member on `example.invalid` and `EMAIL_DEV_ALLOWLIST` unset, `sendEmail()` queues `blocked_non_production` and nothing leaves the machine. Seed a fixture member and a submitted request; as the e2e admin open Mark Paid, assert bank account is required and preselected, the check number field appears for Check only, submit, assert the posted transaction exists with the account and number and is locked against edit/delete, the Paid tab shows payer and fund, and the member and treasurer emails land as `blocked_non_production` rows. Second test: reject twice, second is 409. Update the spec header comment. Also untested at any layer: `GET admin/ledger/reimbursements/route.ts`, `members/reimbursements/page.tsx`, `reimbursement-form.tsx`.

- [ ] **B-150 — Commit e2e for the discard-session and close/match account-mismatch guards.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P6; priority: should-do, medium)
  Both are verified only by throwaway scripts. (a) Close and match refuse an off-account matched transaction (F1 fix, v1.87.0): seed a Club row matched by direct SQL into an open Foundation session; `POST .../close` must return 400 `transaction_account_mismatch` and leave the row unreconciled; `POST .../match` of an off-account row must return 409. (b) Discard an open session end to end through the `ConfirmDialog`: session/lines/matches gone, transactions untouched and unreconciled, a closed session answers 409 byte-identical, and the same period can be re-created. Reuse `cleanupMoveTransactionFixtures()`. The `FOR UPDATE` contention, parallel-POST races and `BEFORE UPDATE ... RETURN NULL` fault injection stay mock/static-pinned: they cannot be a CI test.

- [ ] **B-151 — `provisionUserForMember` existing-user branches have no tests.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, gap P7; carry-over of 2026-09-25 finding #3; priority: small, medium)
  `members.ts` lines 149-166 (existing user found; `EMAIL_CONFLICT` when `existingUser.memberId` is set and differs; otherwise relink and return `wasExisting: true`) and line 184 (missing `member` role warning) are 0%. Route tests mock `provisionUserForMember` and test how they handle `EMAIL_CONFLICT`, not whether it is raised. Add three tests beside `members-welcome-email.test.ts` (the mock surface already exists): existing unlinked user (case-insensitive email) is linked with no welcome email; existing user linked to the same member is re-affirmed; existing user linked to a different member throws `EMAIL_CONFLICT` and writes nothing. An active member without a linked user is a defect, per project memory.

- [ ] **B-153 — `user_roles` has no `UNIQUE (user_id, role_id)`.**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, P11; priority: low; schema change goes to database-admin; production not checked, never read by QA)
  Only `user_roles_pkey` on `id` exists (`schema.ts:82-87`), so `scripts/create-test-user.mjs`'s `ON CONFLICT DO NOTHING` has nothing to conflict on and the e2e admin now has 10 `user_roles` rows for 2 roles (5 copies each). Harmless today because `getUserFeatures` uses `selectDistinct`, but a role-removal path that deletes by `(user_id, role_id)` would remove every copy, and any other assignment path can duplicate. Add `UNIQUE (user_id, role_id)` via an idempotent migration that first de-duplicates (and mirror it in `schema.ts`), or make the script check-then-insert; also sweep the two leaked dev fixtures (event "E2E QA Cancel Occurrence Fixture ..." of 2026-09-11 and one `qa-...@example.invalid` user of 2026-09-18). Someone with production access should check production for duplicate `user_roles` rows (orchestrator read, Workflow Rule 10).

- [ ] **B-154 — e2e fixtures date with a UTC date, not the Eastern wall clock (latent rot).**
  (added 2026-10-02 from the 7-day test-coverage review, `docs/reviews/2026-10-02-test-coverage.md`, "Date-anchored fixtures"; priority: low; fold into B-152's helper cleanup)
  `todayIso()` in `e2e/ledger-move-transaction.spec.ts:74` and `e2e/helpers/cross-entity-move-fixtures.ts:51` is `new Date().toISOString().slice(0, 10)`, a UTC date, while the app uses the Eastern wall clock. Between 8 PM and midnight Eastern it returns tomorrow. Harmless this month; on the evening of 2027-06-30 it would date the fixture 2027-07-01, the next fiscal year, and the tier tests (prior-year vs current-year needs `ledger.manage`) would flip. `ledger-reimbursement-correct.spec.ts:77-90` uses the machine-local date, correct only on an Eastern-time machine. Use one Eastern-date helper in e2e fixtures (same source as the app's `nowEastern()`).

- [ ] **B-156 — Approve dialog does not link the receipt.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 1 N12 / Phase 3 ruling 7; priority: low-medium)
  Increment 1 of the approvals pipeline moves both dialogs onto `LedgerDialogShell` and shows memo, fund (with Transfer/Sweep from → to) and who recorded the entry inside them, because on a phone the dialog covers the card that carries that context. What remains is the receipt: an approver of a large disbursement cannot open the receipt from the dialog. Link it when the pending row has `receiptStorageKey`, through the existing receipt-proxy download route (never a raw storage URL), and say "No receipt attached" or the waiver reason otherwise.

- [ ] **B-157 — Approve and reject leave no audit row.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 2; priority: low)
  The decision columns on `ledger_transactions` hold only the latest state. A lost race (now a 409), a later Delete of an approved row, or a corrected board minute leaves no record that a decision happened or who made it. Consider a decision row in `ledger_audit_log` (new action types, an id/pair snapshot, no free text beyond the existing minute and reason) once the compliance reader can show them; B-132 tracks that the log has no general reader, so fold this into B-115. Deliberately not in the approvals pipeline (`recordLedgerAudit()` is a corrections vocabulary, DECISION-116 item 2).

- [ ] **B-161 — The pending-approval email goes to the person who recorded the entry.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 6 of Increment 1; priority: low)
  `getEmailsForFeature(LEDGER_APPROVE)` has no recorder exclusion, so a recorder who also holds `ledger.approve` (an admin, or the treasurer through Board membership) is told something is "pending your approval" that they are not allowed to decide — the decide helper refuses it with 403. Exclude the recorder from the recipient list (keep the treasurer CC rule, DECISION-086, unchanged), or word the email for that case.

- [ ] **B-159 — Audited removal of a wrongly added co-signature.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, Phase 2 addendum and DECISION-117; priority: low; build only on demand)
  Co-signatures (`ledger_txn_cosigns`, Increment 2b of the approvals pipeline) are append-only with no in-app removal, by design: a record that can be quietly removed is not a record. If a mistaken or unauthorized one ever needs to come off, add a `ledger.manage`-gated removal that requires a reason and writes a `ledger_audit_log` row (a new action in the corrections vocabulary, parsed by the compliance reader, B-132/B-115), never hand SQL (Workflow Rule 10). A co-sign changes no figure, so this is cosmetic unless someone's name is on an entry they did not approve. Do not build a soft-withdraw marker on the table itself; the removal is a hard delete plus the audit row.

- [ ] **B-163 — `e2e/ledger-approvals-mobile.spec.ts` leaves "New portal user needs member record review" `email_queue` rows.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, qa 2a observation 2 and the 2b cleanup note; priority: trivial)
  Two to four rows per run, all `blocked_non_production`. Delete them in `afterAll`, as `ledger-approvals-history.spec.ts` and `ledger-approvals-cosign.spec.ts` already do.

- [ ] **B-164 — Approvals copy pass.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, 2a note N4, 2b ux deviation 2 and qa 2b observation 5; priority: low; take together if the club asks)
  Four strings the club may want tuned: "Approved by You" (capital Y mid-sentence on the History label and the co-signer list); the per-name co-sign date having no year (an entry decided in December and co-signed in January reads "Dec ... Jan 3"); the decided-tab description "The most recent board decisions, newest first."; and the "Try again" link. No behaviour change.

- [ ] **B-165 — `drizzle-kit push` is interactive because `ledger_entities` has a unique constraint named `ledger_entities_slug_unique` in `schema.ts` and `ledger_entities_slug_key` in the database.**
  (added 2026-10-10 from `docs/work-log/2026-10-10-approvals-mobile-and-history.md`, database-admin 2a and 2b reports; priority: low; owner database-admin)
  `pnpm build` runs push with `--force`, which answers the prompt, so deploys are unaffected. A plain `pnpm db:push` aborts at the prompt before printing any diff, so it cannot be used to prove that a new migration leaves no drift (it blocked that proof for migrations 0111 and 0112). Make the name agree in one direction (a guarded rename in a migration, or a rename in `schema.ts`) and confirm `drizzle-kit push` reports no changes. Count: 1 constraint.
  **Addendum (2026-10-12, database-admin, Santa's Workshop schema step):** `drizzle-kit push` also prompts on `dues_settings_fiscal_year_unique` and proposes dropping and re-adding ten foreign keys whose names Postgres truncates at 63 characters; it also re-emits a no-op `SET DEFAULT '{}'` for every `text[]` column (`ledger_donors.emails`, `social_requests.platforms`, two new `sw_` columns). Every prompt was answered with the non-destructive default. Fix shape: rename the drifted constraints in one idempotent migration and give the long FKs explicit short names in `schema.ts`.

- [ ] **B-141 — Own-request paid-reimbursement rows on the register still show Correct / Add bank account.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; DECISION-114)
  The register shows the buttons for a row whose reimbursement the viewer submitted; the dialog then refuses with the self-action reason. The Paid tab already hides them. Load the reimbursement's submitter on the register page (one join) and show the "Submitted by you" line with the buttons hidden or disabled, so both surfaces agree. Priority: low.

- [ ] **B-142 — After "Add bank account" from the match-picker hint, the picker closes.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; DECISION-114)
  Both dialogs close after Done, so the treasurer reopens Match. The grid path already reopens the picker filtered to the amount; make the hint path do the same. Priority: low.

- [ ] **B-143 — Pin match absence in `correctWhere` for date and bank-account changes.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; DECISION-114)
  The correct route re-pins both reconciled marks but not "no open-session match" for a date or bank-account change; both race orders were proven live under FOR UPDATE, so this is cheap hardening, not a defect. Priority: low.

- [ ] **B-144 — The `approved` lock copy still says "Record a refund entry" for expense rows.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; DECISION-114)
  For a board-approved disbursement the advice is wrong (a refund entry is income). Decide the right instruction for an approved expense row and fix `LOCK_COPY.approved`. Priority: low; take with B-140.

- [ ] **B-136 — Remove `ADMIN_USERS` from the Email Queue gate.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 items 3 and 8)
  v1.88.0 lets the Email Queue accept `email_queue.manage` or `admin.users` (`EMAIL_QUEUE_FEATURES`) so existing administrators are not bounced. Remove `admin.users` from that gate. Change all five sites together: the nav entry (ideally make it use the constant), the page, the retry route, the admin layout and the sidebar (the last four already share `EMAIL_QUEUE_FEATURES`), flip the e2e "transitional" case to expect `/access-pending`, and decide inherit-or-explicit-bind at that time (production check on 2026-10-02: only `admin` holds `admin.users`, and `admin` holds the new key by migration). **Sequencing hazard: do not land this until B-131 ships or 30 days have passed since the v1.88.0 deploy** (JWTs live 30 days), otherwise an administrator who signed in before migration 0110 has no `email_queue.manage` in the token and the bounce v1.88.0 avoided comes back.

- [ ] **B-138 — Create-category dialog shows two manage-only fields to a `budget.edit`-only user.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 item 6)
  `POST /categories` now accepts `budget.edit`, but refuses `countsAsGiving: false` and a non-blank `form990Line` without `ledger.manage`, with a plain-language 403. The create dialog still shows "Counts toward reported community giving" and "Form 990 line" to a `budget.edit`-only user, who learns only on submit. Disable or hide both when the user lacks `ledger.manage` (pass a second boolean from the budgeting pages) so the 403 is a backstop, not the primary signal. Small.

- [ ] **B-139 — Sticky mobile admin header covers an eyebrow-less first heading at 360px.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`)
  At 360px the sticky header overlaps the first heading on an admin page that has no eyebrow line (Email Queue reads as "ueue"). Pre-existing, not caused by B-111. Audit the other eyebrow-less admin pages for the same overlap in the same pass. Small ux item.

- [ ] **B-140 — Plain-language 403 sweep for UI-reachable ledger routes.**
  (added 2026-10-02 from Phase 6 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; Phase 2 suggestion 2)
  The Email Queue retry route and the other UI-reachable ledger routes still return the bare word "Forbidden". With nav-to-page parity restored a 403 now means a stale session or a bug, so this is low priority; replace the bare word with a sentence a person can act on (for example, sign out and back in).

- [x] **B-134 — Convert the nine `[LEDGER_MANAGE, BUDGET_EDIT]` literals to `BUDGET_WRITE_FEATURES`.**
  **Shipped v1.88.0 (2026-10-02) inside B-111 (`2026-10-02-treasurer-permission-baseline`); the sweep was mechanical and nothing was deferred.**
  (added 2026-10-02 from Phase 2 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 item 6)
  **Scheduled inside B-111 Phase 4** (the sweep is mechanical: `budget-notes`, `budgets`, `budgets/seed`, `budgets/annotations`, `budgets/cause-lines` twice, `.../group`, `.../collapse`, `.../cause-lines/annotations`, plus the two budgeting pages' `canManage`, guarded by a source-scan test). This entry stays open only if the implementer finds a non-mechanical site and defers it; check it off with the work-log slug when B-111 ships the sweep.

- [ ] **B-133 — Migration description versus `FEATURE_DESCRIPTIONS` parity sweep.**
  (added 2026-10-02 from Phase 2 of `docs/work-log/2026-10-02-treasurer-permission-baseline.md`; DECISION-115 item 5)
  Many migration comments claim the description literal is "byte-identical" to `FEATURE_DESCRIPTIONS`, and it is enforced by hand. B-111 asserts it only for its own two strings (and found that production still carries the 0045 text for `ledger.manage`). Reuse the migration-parsing helper from `src/lib/default-role-bundles.test.ts` to compare every `INSERT INTO features` / `UPDATE features SET description` literal with the TS map, expecting historical drift; triage it before asserting, with a reasoned allowlist for strings intentionally left behind. Priority: low.

- [ ] **B-130 — Void or reissue a lost or stale reimbursement check.**
  (added 2026-10-02 from the Phase 2 ruling of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; audit row M17)
  A reimbursement cannot return from `paid` today, so a lost, voided or stale check has no path: the ledger row is
  approved and locked, and the reimbursement stays `paid`. Explicitly out of scope for B-108 (DECISION-114), which only
  corrects classification and bank account. Needs its own DECISION: how a reversal of an approved row interacts with
  DECISION-110 item 5 (no `voided` status, no reversal pairs), and whether the reimbursement returns to a payable state
  or a new one is raised. Priority: low until a check is actually lost.

- [ ] **B-129 — Make the reimbursement-to-transaction link provably 1:1 with a partial unique index.**
  (added 2026-10-02 from the Phase 2 ruling of `docs/work-log/2026-10-02-reimbursement-reconcilable.md`; DECISION-114)
  Add a partial UNIQUE index on `ledger_reimbursements.ledger_transaction_id WHERE ledger_transaction_id IS NOT NULL`, so
  the `EXISTS` join that defines "paid reimbursement" in DECISION-114 can never match two reimbursements to one row. The FK
  is `ON DELETE SET NULL` with no unique index today. Needs a production duplicate check first and an idempotent guarded
  `DO $$` migration (migrations re-run every deploy). Not required for B-108 (the self-action check already covers every
  linked reimbursement). Priority: low.

- [ ] **B-128 — Consider retiring the aged public-fund guardrail entirely.**
  (added 2026-10-02 from the treasurer's sign-off on DECISION-105)
  On signing off the oldest-first reading the treasurer said the check "can probably just go away". It now only fires
  for money genuinely parked past the holding period (e.g. a dormant opening-balance-only fund), which the Treasury
  guide already tells the treasurer to sweep. Decide at the next ledger touch: delete the flag, the `holdingPeriodWarnDays`
  setting and its guide rows, or keep it as info-severity. If deleted, DECISION-027/028/105 get a superseding note and
  B-79/B-80 close as moot. Priority: low.

- [ ] **B-127 — Bank-account PATCH re-verifies "not matched" under a lock.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md`; DECISION-112)
  The match route (v1.87.0, B-105) re-verifies under `FOR UPDATE`, but the bank-account PATCH still has a read-then-write
  against reconciliation; the close-time refusal is the only backstop. Re-select the row `FOR UPDATE` inside the PATCH
  transaction and re-check "not matched in an open session" before writing. Optional with it: make the close-refusal toast
  list the offending entries, not only the message. Priority: low.

- [ ] **B-114 — Fiscal-year close.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-7; audit priority P2; audit top-10 rank 9)
  An explicit "close FY" that soft-locks prior-year transactions (edits and deletes then need `ledger.manage` plus a reason, audited), gated on a checklist (all months reconciled, all statements sent, acknowledgments sent). Reversible by a manager with a reason. Today there is no concept of "FY2026 is done": prior-year rows stay editable by `ledger.record`, and the only lock is the budget approve-and-lock. Resolves B-97's inconsistent record-versus-manage gate for prior-year deletes. Pairs with B-123 (the archive export) and B-113 (the start-of-year flow checks it). Audit rows E2, C4.

- [ ] **B-123 — Complete read-only year export.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-15; audit priority P2)
  A CSV or ZIP per fiscal year with every ledger column (check number, bank account, donor, budget line, receipt reference, reconciliation session), the donor and acknowledgment list, receipts, and sent letters, for the audit committee and the successor. Fixes the current transactions CSV's omissions (no donor, check number or bank-account columns; no donor-level export for Schedule B). Pairs with B-114. Audit rows D6, E3, C4.

- [ ] **B-118 — Donor merge.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-11a; audit priority P2)
  Pick a survivor, re-point transactions and acknowledgments, union emails, audit it; refuse if both donors have sent letters unless the treasurer confirms. Today merging is impossible: the only option is hard delete (manage), which sets transaction and acknowledgment FKs to NULL, and re-linking is manual. Audit row D3.

- [ ] **B-119 — Undo "Mark sent" on an acknowledgment letter.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-11b; audit priority P2)
  With a reason, audited, using the durable-claim helpers (DECISION-102/103); **never a bare `sentAt = null`**. Today there is no unmark action and regenerate is refused after `sentAt`, so a wrongly marked letter is fixed in SQL. Because it reverses a durable "this was sent" claim, it falls under the Bug-Fix Variant's durable-claim exception: no Phase 2 skip and no abbreviated Phase 3, and it must not ride along with an unrelated change. Related: B-70, B-73, B-47 (no bounce visibility; the UI must keep saying "Emailed", never "Delivered"). Audit row D4.

- [ ] **B-121 — Roster import UI.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-13; audit priority P2; the broken-scripts half is filed separately as B-125)
  Upload the LCI roster CSV, show a dry-run diff (add, update, deactivate), then apply; replaces `sync-roster.ts` and `import-roster.ts`. Dues cohorts depend on an accurate roster, and today the annual refresh is a script run by a developer. Do not build this on the existing scripts' linkage logic (see B-125). Must route through the same `isActive`/`membershipStatus` derivation as the rest of `src/lib/members.ts`, and must not write personal data into the repo. Audit row Y12.

- [ ] **B-116 — Reconciliation input flexibility.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-9; audit priority P2)
  Edit an open session's period and balances (no PATCH exists; today a typo means Discard and recreate, and a closed session needs Reopen then Discard under manage); replace the CSV in an open session (one upload per session today); make the bank-statement parser pluggable. Chase format is the only parser, so a bank change is a developer task: this moves from "fine" to "blocker" if the club changes banks (audit open question 3). Related: B-22 (batch-match correction), B-23 (auto-suggest a batch match). Audit rows M11, M13.
  **Update 2026-12-25 (DECISION-135):** editing balances and additive re-upload are in that feature (shipped in v1.110.0). What remains here: editing a session's period and a pluggable parser.

- [ ] **B-124 — Compliance filing editing.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-16; audit priority P3)
  A UI for the existing filing-metadata PATCH (agency, title, due date; the API exists with no UI caller) and the `N/A` status, which cannot be set today. Audit row C2.

- [ ] **B-117 — Dues "Mark Paid" should ask the payment method.**
  (added 2026-10-01 from `docs/reviews/2026-10-01-treasurer-self-sufficiency.md`, NEW-10; audit priority P3)
  The Mark Paid button hard-codes method `zeffy` even for a check. Ask the method, or default from the member's last payment. Small. Related: B-97 (deleting through the register orphans the dues link). Audit row M18.

- [ ] **B-100 — "Moved from Administrative" marker (and optional History) in the register.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109/110/111)
  Phase 1 Flow 1 step 8 promised the Activity register would show the moved gift with a note; only the compliance page shows it today. Needs a batched lookup on `ix_ledger_audit_log_transaction` for the rows on the page; a moved row later deleted detaches (FK is `ON DELETE SET NULL`), which is acceptable. Suggestion-grade, not a defect.

- [ ] **B-101 — Sent-statement warning covers only the row's own month.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109/110/111)
  The One-Month column buckets reconciled rows by bank-cleared date and the Twelve-Month column by `txnDate`, so a move or delete can change a sent statement for a different month (the bank-clear month, or any later month whose twelve-month window includes the entry). The "Resend Corrected Statement" panel is read-side and still flips correctly, so nothing drifts silently; only the up-front warning under-reports. Either widen `findSentStatementMonth()` to "any successful send whose window includes this entry" or soften the sentence to "statements already sent that include this entry will read as changed." Low.

- [ ] **B-102 — Sweep prefill memo date.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109/110/111)
  The prefilled memo says "moved from Administrative on <date>" using the UTC date of the page load (`nowIso.slice(0, 10)`), which can read as tomorrow after about 8 pm Eastern, and it says "moved" even if a hand-built `sweepFrom` link names a row that was never moved. Use the move's audit date (or drop the date). Very low; the treasurer edits the memo anyway.
  **Update (2026-10-01, Phase 3 of the cross-entity work-log):** addressed by the cross-entity increment (DECISION-113 item 7): the memo takes its source label and date from the move's audit row and makes no "moved" claim when there is none. Close this item when that increment ships.

- [ ] **B-103 — DOM component-test harness.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-109/110/111)
  The dialogs' state machines (stay open on a failed delete, refresh only on Done) are asserted through pure helpers and source checks. A jsdom plus testing-library setup would be a dependency decision; only worth it if more dialog-heavy features follow.

- [ ] **B-104 — Club-to-Foundation move (the mirror direction as a move).**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md` as B-next-B; DECISION-112)
  Deferred. The cell is denied as its own branch (`club_to_foundation_not_supported`). Today's answer is delete the Club entry and enter the gift on the Foundation's register (B-98). Revisit only if the treasurer hits a case delete-and-re-enter cannot serve. Conditions if it is ever enabled: it lands in the Foundation's Charitable fund on a **picked Foundation account**; `LEDGER_MANAGE`; a **board-minute reference required** (otherwise it bypasses the sweep's gate); a new Foundation acknowledgment becomes available on the moved row; and the mutual-exclusion test needs one named, tested exemption for that single cell (it would put one pair in both policies). Extends B-96.

- [ ] **B-106 — Tighten the acknowledgment issuer column.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md` as B-next-D; DECISION-112)
  After one release (the migration and the move have stamped every row), set `ledger_acknowledgments.donee_entity_id NOT NULL` and drop the COALESCE fallback in `ackDoneeEntityId`; assert in a test that every acknowledgment writer sets it. Optional: show "Receipt issued by <issuer>" in the donor giving history (`getDonor()`).
  **Amendment (2026-10-01, Phase 6 of the cross-entity work-log):** Enumerate every writer of `ledger_acknowledgments`, including `scripts/*.ts` and raw SQL (today `scripts/close-out-historical-acknowledgments.ts` inserts without `donee_entity_id`), and either stamp it or delete the script, before setting `NOT NULL`.

- [ ] **B-107 — Duplicate-candidate warning cannot see a bundled deposit.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-cross-entity-transaction-move.md` as B-next-E; reworded by the Phase 3 design, ruling X12; DECISION-112)
  The cross-entity move's advisory (same amount, income, posted, within 30 days in the destination entity, cap 5) ships in the first increment. What remains is the case it cannot detect: a Foundation gift that was deposited **together with other money** in one Club deposit, or recorded on the Club side as a lump, has no single row of the same amount. Revisit if the treasurer reports a double count; options are a matched-deposit lookup through the Club's reconciliation bank lines or a manual "this was already recorded" acknowledgment in the dialog. If the advisory is cut from the first increment for size, this item becomes the whole feature.

- [ ] **B-97 — Dues-synced row deletion and the fiscal-year delete gate.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-110)
  Deleting a dues-synced ledger row through the register orphans the dues payment's ledger link, `syncDuesDelete`
  hard-deletes with no audit row, and a prior-fiscal-year DELETE is gated at `LEDGER_RECORD` (the move requires
  `LEDGER_MANAGE` for the same row). The new delete snapshot at least records `duesPaymentId`. Priority: low.

- [ ] **B-95 — Migrate the seven existing `insert(ledgerAuditLog)` sites to `recordLedgerAudit()`.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; DECISION-110)
  Two in the transaction PATCH route, and one each in the acknowledge route, `reconciliation-queries.ts`,
  `ledger-category-queries.ts` (two) and `ledger-acknowledgment-letter-queries.ts`. DECISION-110 introduces the
  helper for the new move and delete writers only; widening its typed action map to cover the existing actions
  removes the last hand-rolled inserts. Pure refactor. Priority: low.

- [ ] **B-94 — Consolidate duplicated ledger transaction guards.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-move-or-cancel-transaction.md`; duplication rule)
  (a) Category-versus-fund-kind-and-flow validation has three inline copies (`transactions/route.ts` regular POST and
  `handleTransfer`, and `[id]/route.ts` PATCH); the move uses the shared helper in
  `src/lib/ledger-transaction-validation.ts`, and these three should migrate onto it (the helper already carries
  each copy's exact message and status). (b) The approved / rejected / reconciled / transfer guard set, repeated in
  PATCH, DELETE, split and move, should sit on the classifier in `src/lib/ledger-transaction-lock.ts`, preserving
  DECISION-099 item 4's ordering for the donor-link carve-out. (c) The Radix Dialog chrome in
  `split-transaction-dialog.tsx` and `transaction-form-dialog.tsx` should move onto `LedgerDialogShell`. Priority: low.

- [ ] **B-88 — Reimbursements admin page does not clamp an out-of-range `?page=`.**
  (added 2026-10-01, Phase 6 of `docs/work-log/2026-10-01-reimbursements-no-board-approval.md`; DECISION-106)
  `/admin/ledger/reimbursements?tab=paid&page=99` shows "No paid reimbursements yet." and "Showing 4901–56 of 56
  requests." with a Previous link to page 98. Fix: when `total > 0` and `offset >= total`, redirect to the last page
  (`ceil(total / 50)`). Reachable only by editing the URL, or by paying the last row of a second page on an Awaiting
  queue larger than 50. Priority: low.

- [ ] **B-90 — The UUID-shape check is defined three times.**
  (added 2026-10-01 from Phase 6 of `docs/work-log/2026-10-01-discard-reconciliation-session.md`; duplication rule)
  `isUuid()` in `src/lib/utils.ts` (added for the discard route) duplicates `UUID_RE` in `src/lib/ledger-queries.ts`
  and in `src/app/api/admin/ledger/budget-context/route.ts`. Migrate the two older copies to `isUuid()` and delete
  them; then grep `src/` for any other inline `[0-9a-f]{8}-[0-9a-f]{4}` pattern. Pure refactor, no behaviour change.
  Priority: low; take it with the next Ledger touch.

- [ ] **B-84 — Consolidate the reimbursement $10,000 ceiling into one exported constant.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-reimbursements-no-board-approval.md`; DECISION-106)
  `AMOUNT_MAX = 1_000_000` (cents) is copied in `src/app/api/members/reimbursements/route.ts`,
  `src/app/api/members/reimbursements/[id]/route.ts`, and the client form (`max="10000"` plus two copy strings).
  Three copies of one rule; export a single `REIMBURSEMENT_MAX_CENTS` (client-safe home, e.g. `src/lib/ledger.ts`)
  and derive the form copy from it. Priority: low. Note it is a typo guard, not a policy threshold; whether the
  board wants a real ceiling is a separate decision (DECISION-106, accepted risk).

- [ ] **B-85 — Ledger transactions created by a reimbursement carry no marker back to it.**
  (added 2026-10-01, Phase 2 of `docs/work-log/2026-10-01-reimbursements-no-board-approval.md`; DECISION-106)
  The link only runs reimbursement -> transaction (`ledger_reimbursements.ledger_transaction_id`); a reimbursement's
  posted expense is indistinguishable in the register from any other expense. If the board wants to filter or
  flag reimbursements in the register, add a reverse marker (column or derived join). Priority: low; revisit
  after B-83 ships and the board says whether the Paid tab and report are enough.
  **Narrowed 2026-10-02 by B-108 / DECISION-114 (not closed):** reimbursement-derived rows are now identified by a
  server-side `EXISTS` join on `ledger_reimbursements.ledger_transaction_id` (status `paid`), and the register shows them as a
  `paid_reimbursement` lock kind with Correct / Add bank account actions. Remaining scope: any other surface that needs the
  fact, and whether a marker column is ever warranted. See B-129 for making the join provably 1:1.

- [ ] **B-86 — Transactions created from a reconciliation bank line carry no marker back to it.**
  (added 2026-10-01, Phase 1 and 3 of `docs/work-log/2026-10-01-discard-reconciliation-session.md`; DECISION-108;
  same family as B-85) `create-from-bank-line` inserts a real `status = 'posted'` row into `ledger_transactions`
  plus a match link, and nothing on the transaction records that it came from a bank line. When a reconciliation
  session is discarded the match link is deleted with it, so such a transaction becomes indistinguishable from any
  other posted row, and the discard dialog can only warn generically ("any transaction you created from a bank
  line stays in your books") rather than say "3 transactions you created will stay" and link them. In the
  treasurer's own scenario (a session opened against the wrong account) those rows are on the **wrong** bank
  account and must be found and deleted by hand, because a transaction's bank account is not editable after
  creation. Idea: a nullable marker on `ledger_transactions` (for example `created_from_bank_line_id`, or a
  `source` value) set by that route, so the dialog can count and list them and the register can filter them.
  Priority: low; revisit if a discard on a session with created transactions is ever done by mistake, and decide
  alongside B-85 so the two transaction-provenance markers share one shape.

- [ ] **B-81 — Stranded `pending` email-queue rows are invisible on the Email Queue page and the nav badge.**
  (added 2026-10-01, from Phase 1 of `docs/work-log/2026-10-01-email-queue-retention.md`; DECISION-107)
  `sendEmail()` inserts a row at `status = 'pending'` and later writes a terminal status; if the process dies
  between the two (a Vercel timeout, an instance kill, a deploy landing mid-request) the row stays `pending`
  forever. `/admin/email-queue` shows only `failed`, `blocked_non_production` / `dev_no_api_key` and `sent`;
  the sidebar badge (`getFailedEmailCount()`) counts only `failed` and stale `retrying`; both retry paths
  require `status = 'failed'`. A stranded `pending` row is therefore invisible and un-retryable, the same shape
  as the `retrying` stranding fixed under B-66 (`resetStaleRetryingEmails()`). DECISION-107's purge cleans such
  rows at six months, but one stranded for an hour is as invisible as one stranded for a year. Fix shape to
  decide in a Phase 1: a "Stuck pending" section and/or fold stale `pending` (older than a threshold, comfortably
  longer than a request can live, cf. `RETRY_STALE_MINUTES`) into the badge count; and whether such a row should
  be recoverable (reset to `failed` so the existing retry paths can pick it up) or merely surfaced, which matters
  because a `pending` row may in fact have been sent (the process may have died after the Resend call), so a
  blind retry could duplicate a delivery. Same family as B-66 and B-74.

- [ ] **B-79 — Let the treasurer record an earmark on a public fund so a deliberate multi-year hold stops tripping the aged-fund warning.**
  (added 2026-10-01, Phase 1 of `docs/work-log/2026-10-01-aged-public-fund-fifo.md`; DECISION-105)
  The aged public-fund guardrail (after the FIFO fix) only ever tells the treasurer to "document the
  project and expected disbursement date in the board minutes", and that documentation lives nowhere the
  guardrail can see. Add a per-fund (or per-amount) earmark: project name, earmarked amount, expected
  disbursement date, optional minutes citation. The guardrail would then subtract the earmarked amount from
  the aged portion, and show earmarked-but-overdue holds distinctly. Needs a Phase 1 of its own: who may
  create one (board action vs treasurer), whether it expires, and how it interacts with the audit log.

- [ ] **B-78 — Time-of-day / duration fan-out for same-title sibling events (bulk-edit).**
  (added 2026-09-29, deferred from Phase 1 of
  `docs/work-log/2026-09-29-bulk-edit-same-title-events.md`, carried through Phases 2–5 as an
  explicit "must not be silently dropped" note without ever being filed here — filed now in
  Phase 6; priority: fast-follow, only once actually needed) The shipped "apply to other
  upcoming same-title events" fan-out (`EVENT_SIBLING_FAN_OUT_FIELDS` in `src/lib/events.ts`)
  deliberately excludes start time-of-day and duration/end-time. `events.startDate`/`endDate`
  are single naive wall-clock timestamp strings with no separate time-of-day column
  (DECISION-005), so fanning out "the new start time" is not a flat `SET col = value` —
  per sibling row it means keep that row's own calendar date and replace only its time
  component, then reapply the edited event's new duration to derive a new end time. That is
  real per-row decompose/recompose logic, and this project has a recorded incident of exactly
  this class of bug (`project_naive_timestamp_tz_bug` — a naive timestamp read as UTC, meetings
  displaying hours off). Build this only when an admin actually needs to retime a whole
  schedule at once (e.g. "Board Meeting moves from 7:00 PM to 7:30 PM starting next month"),
  and design the per-row date-preserving time replacement explicitly, reusing
  `parseWallClock()`/`nowEastern()` rather than inventing new date math. Not urgent today — the
  shipped v1 flat-field allowlist (`location`, `description`, `isPublic`, `requiresRsvp`,
  `maxAttendees`, `allowGuestCount`, `extraQuestion`, `extraQuestionType`,
  `extraQuestionOptions`, `extraQuestionRequired`) already covers the incident that motivated
  this feature (an admin's "Requires RSVP" edit not propagating across the meeting schedule).

- [ ] **B-02 — No Playwright auth fixture for a signed-in member (only admin).**
  (added 2026-07-21, priority: nice-to-have) `e2e/helpers/auth.ts` only has
  `signInAsAdmin()`, and the e2e admin account (`E2E_ADMIN_EMAIL`) has no
  linked `member_id` locally — so any e2e spec that needs to exercise a
  member-portal page gated on "must have a linked member" (e.g.
  `/members/impact`) cannot run automated without manually linking/unlinking
  a member row first. Surfaced during Phase 5/6 of
  `2026-07-21-impact-cause-drilldown.md` (qa deferred the browser
  click-through for exactly this reason; analyst closed it manually via a
  temporary dev-DB linkage + revert rather than fixing the fixture). Fix:
  add a dedicated e2e member fixture (a `signInAsMember()` helper backed by
  its own permanently-linked test member row, separate from the admin
  account) so future member-portal features get real Playwright coverage
  instead of a manual click-through every time.

- [ ] **B-03 — No e2e fixture for an authenticated user lacking a specific
  admin sub-permission (only a full-Admin account exists).** (added
  2026-07-21, priority: nice-to-have) `e2e/helpers/auth.ts`'s only signed-in
  fixture (`signInAsAdmin()`) is bound to every `FEATURES.*` key via the
  `admin` role. There is no fixture for "authenticated, can reach
  `/admin`, but lacks one specific sub-permission" — so any admin sub-page's
  `hasFeature()` redirect (e.g. `/admin/security`'s redirect to `/admin` for
  a session without `admin.security_view`) can only be verified by reading
  the page's source, never by driving a real denied request through the
  browser. Surfaced during Phase 6 of
  `2026-07-21-failed-login-visibility.md` (qa verified the gate via code
  read, not a live test, for exactly this reason). Related to B-02 (which
  covers the member-portal fixture gap) but distinct: this is about
  *admin-side* permission variance, not member-linkage. Fix: add a second
  admin-ish e2e test account/role bound to a strict subset of `admin.*`
  features (or a helper that temporarily revokes one feature from the e2e
  admin account and restores it after), so permission-gate redirects on
  admin sub-pages get real browser coverage instead of a standing code-read
  exception.
  Also surfaced during Phase 6 of `2026-07-21-transaction-receipts.md`: the
  receipt-waiver control's `LEDGER_MANAGE`-vs-`LEDGER_VIEW` distinction (waive
  button hidden client-side, and the waive/un-waive routes' server-side
  `hasFeature(LEDGER_MANAGE)` gate) was verified live only against the
  all-permissions e2e admin; a `LEDGER_VIEW`-only denied request was confirmed
  by reading the route source, not by driving a live request from a
  restricted session. Same root gap as above.

- [ ] **B-04 — Receipt/reimbursement upload routes' oversized-file error
  message is unreachable in practice.** (added 2026-07-21, priority:
  nice-to-have) Both `POST /api/admin/ledger/transactions/upload` and
  `POST /api/members/reimbursements/upload` intend to return
  `"File exceeds the 10 MB size limit"` for a file over the 10MB cap, but
  `request.formData()` throws first for bodies at/above roughly that size, so
  the response falls back to the routes' generic `try/catch`
  `"Invalid multipart form data"` 400 instead — confirmed via `curl`-based
  binary search (9MB parses and hits the real size check; 10MB does not) in
  QA's Phase 5 pass of `2026-07-21-transaction-receipts.md`. Not a crash or a
  500 — both routes already return a human-readable 400 either way — just a
  copy-precision gap: the specific size-limit message never actually shows.
  Fix (scope TBD in Phase 1): likely an explicit body-size limit configured
  upstream of `request.formData()` (e.g., checking `Content-Length` before
  parsing, or a route-level body-size config) so oversized uploads are
  rejected with the intended message before multipart parsing begins. Same
  fix should apply to both upload routes since they share the pattern.

- [x] **B-06 — No repair path for a mis-uploaded reconciliation-session
  CSV.** (added 2026-07-21, priority: nice-to-have; **picked up 2026-10-01** →
  `docs/work-log/2026-10-01-discard-reconciliation-session.md`, DECISION-108: the real-world pain arrived
  when the treasurer opened a session against the wrong bank account. **Closed out by a "Discard session"
  action, which is a hard delete of an open session. The blocking rule below ("blocked once any match
  exists") was deliberately NOT adopted:** the treasurer's actual case, a mistake found after upload and
  possibly after matching, is exactly when matches exist, and a match is only a link, so forcing a
  line-by-line unmatch first would recreate the pain this removes. What replaces it is a pin on
  `status = 'open'` inside the DELETE, because `ledger_transactions.reconciled_session_id` is
  `ON DELETE SET NULL` and deleting a closed session would silently orphan the provenance of every
  transaction it cleared. The other half of this item, a "replace statement" / re-upload action, was not
  built; discard-and-recreate covers the pain, so it stays unbuilt unless someone asks.) Original text
  follows. Surfaced during Phase 6 of
  `2026-07-21-ledger-reconciliation-sessions.md` (bank-reconciliation inc2),
  named in that increment's own Phase 3 design doc as a real, if narrow, gap
  rather than an oversight. inc2 enforces one CSV upload per session
  (`uploadedAt` one-shot gate, intentional — the primary duplicate-upload
  defense) with no replace/re-upload affordance. If a treasurer uploads the
  wrong file (wrong account's export, wrong period, or a corrupted file that
  still happens to pass header validation), the only recourse in the current
  UI is to abandon that session — there is no delete-session or
  clear-and-re-upload action anywhere in the product. A `DELETE
  /api/admin/ledger/reconciliation/sessions/[sessionId]` route (blocked once
  any match exists, mirroring the guard patterns already used elsewhere in
  this feature) plus a matching UI affordance would close this. Deferred
  intentionally at design time pending real-world pain; worth revisiting once
  the treasurer works a few live months and this either comes up or doesn't.

- [ ] **B-07 — Print support for the Treasury User's Guide.** (added 2026-07-21, priority:
  nice-to-have) The guide page hides its own breadcrumb/TOC when printing, but the shared admin
  sidebar/layout chrome still prints — a `print:hidden` pass on the shared admin layout would let
  the treasurer print the guide cleanly as a handoff document. Small PR touching the shared
  layout; flagged during `2026-07-21-treasury-users-guide.md` Phase 6 (footprint restriction kept
  it out of the feature). Related: the same Phase 6 recommended the next 7-day test-coverage
  review add a seeded narrow-permission test account (e.g., LEDGER_APPROVE-only) — same root gap
  as B-03; noted there rather than duplicated.

- [ ] **B-08 — Member reimbursement upload has no HEIC support at all.**
  (added 2026-07-21, priority: nice-to-have) Flagged during Phase 1 of
  `docs/work-log/2026-07-21-receipt-heic-wasm-fallback.md` and confirmed
  out of scope for that increment. `src/components/members/reimbursement-form.tsx`
  (`accept=".pdf,.jpg,.jpeg,.png"`, no HEIC in the accept list, no
  client-side resize/decode step) is a fully separate implementation from
  the admin Ledger's `receipt-file-input.tsx` — it doesn't share code, so
  the WASM HEIC decode fallback landing there does nothing for members. A
  member picking a `.heic` file today is either blocked by the OS picker's
  extension filter or uploads raw HEIC bytes the server's magic-bytes check
  rejects. Lower urgency than the admin flow: members mostly upload from
  the same phone that took the photo, and iOS Safari's picker already
  re-encodes to JPEG in that case. Fix (scope TBD in Phase 1): likely reuse
  the same native-decode-then-WASM-fallback approach and `heic-decode.ts`
  helper this increment introduces, once there's a resize pipeline on this
  surface to plug it into (there isn't one today).

- [ ] **B-09 — Member profile picture upload has no HEIC-specific handling.**
  (added 2026-07-21, priority: nice-to-have) Same source as B-08.
  `src/components/members/profile-picture-uploader.tsx` (`accept="image/*"`)
  has no HEIC-specific handling and wasn't touched by the receipt HEIC WASM
  fallback work. Confirmed out of scope for that increment; flagging so the
  gap has a record rather than being silently left. Lower priority than
  B-08 — profile pictures are a smaller, more discretionary upload than a
  reimbursement receipt.

- [ ] **B-10 — CI-repeatable fixture for modern iPhone HEIC (10-bit `heix` + HDR gain-map `tmap`).**
  (added 2026-07-21, priority: should-do) The `2026-07-21-heic-modern-iphone-decode.md` defect —
  heic2any's stale libheif rejecting modern iPhone photos — was only catchable with a real 48 MP
  `heix`/`tmap` file, and the only such file available is the user's personal photo, which exists
  on one machine and must never be committed. Source or generate a small non-personal fixture in
  that format (e.g., a downscaled photo taken specifically for this purpose, or ffmpeg/libheif-cli
  generated 10-bit output) and add it to `e2e/fixtures/heic/` with a decode e2e case, so a future
  decoder regression on modern files fails in CI instead of in production.

- [ ] **B-11 — Live HTTP round-trip test for the acknowledgment-letter view route's byte guard.**
  (added 2026-07-21, priority: nice-to-have) In `2026-07-21-receipt-storage-in-database.md`, the
  `receiptBytesToBodyInit()` fix on `acknowledgments/[id]/letter` GET was verified only by
  code-identity argument (same two-line change already proven live on two other routes), not a
  live authenticated HTTP round-trip — it needs an ack-gift + letter-upload fixture. Low risk;
  close it when the ack-acknowledgment e2e fixtures exist.

- [ ] **B-12 — CI tripwire for "storage adapter silently wrong in production."**
  (added 2026-07-21, priority: should-do) The Vercel-Blob-token bug (and its DB replacement) both
  hinge on `getReceiptStorage()` picking the right adapter by environment. There's no automated
  guard that a production-mode build actually round-trips a receipt through the intended backend —
  the class of bug that reached production twice now (missing token → read-only FS write). Consider
  a smoke test that boots the app under `NODE_ENV=production` against an ephemeral DB and asserts an
  upload→view→delete cycle, so an adapter-selection regression fails in CI, not in production.

- [ ] **B-15 — Consolidated entity-level budget-vs-actual rollup + mid-year YTD pacing.**
  (added 2026-07-27, priority: nice-to-have) Flagged in Phase 1 of
  `docs/work-log/2026-07-27-ledger-guided-budgeting.md` and reconfirmed
  untouched at Phase 6: `getEntityReport()` (`src/lib/ledger-queries.ts`,
  currently hardcodes `budgetCents: null` at the per-category-rollup level)
  has no budget story at the Club-wide or Foundation-wide level — a
  treasurer can see per-fund budget-vs-actual today (`getFundReport()`) but
  not "does the whole Club balance" or "does the whole Foundation balance,"
  which is the actual Lions-Way self-balancing unit (Administrative+Activity
  pair; Charitable+Scholarship pair). Also bundles the separately-deferred
  mid-year YTD/prorated budget pacing (targets are annual-only today).
  Recommend a small new aggregation on top of already-fetched fund reports
  rather than a rebuild of `getEntityReport` (per architect's Phase 2 note
  on the guided-budgeting increment).

- [ ] **B-18 — Structured cause on transactions & reimbursements (promote free-text `beneficiaryCause` to a controlled type).**
  (added 2026-07-27, priority: nice-to-have — split out of B-17 Increment A's Phase 1;
  **reshaped by B-30's Phase 1 (2026-07-30)** — kept, but no longer a budget-vs-actual
  prerequisite: `/members/impact`'s giving-by-cause bucketing reads `beneficiaryCause`
  directly and stays independent of B-30's explicit link, so B-18's remaining value is
  narrower — un-linked transactions' fallback-match quality and the impact dashboard's
  buckets. See `docs/work-log/2026-07-30-transaction-budget-line-link.md`.)
  Today `ledgerTransactions.beneficiaryCause` and `ledgerReimbursements.beneficiaryCause`
  are free `text` with no enum/FK; cause is only ever *derived* at Quicken-import time
  by `deriveCause` (`scripts/import-quicken-ledger.ts`), a controlled ~9-value taxonomy
  that lives nowhere as a shared app type. Promote that taxonomy to a shared app-level
  constant, add a constrained cause picker to the transaction and reimbursement forms,
  and backfill existing free-text values. Independently valuable: it also tightens the
  `/members/impact` "giving by cause" buckets (which currently collapse anything
  null/blank to "Other community support"). **Prerequisite for B-19.** Note the taxonomy
  warts reconciled in B-17 Increment A (drop "Fundraising event costs"; fold "Scholarships"
  into "Youth & Education") and the open question of whether Scholarship Fund
  (`ledgerFunds.kind='scholarship'`) expenses get cause-tagged going forward.
  **Priority note (2026-09-05):** B-19 (its stated prerequisite target) has since shipped via
  B-30's superseding approach instead — see the obsolete tier. B-18's remaining value is
  real but narrower than originally scoped, as its own text already says.

- [ ] **B-20 — Playwright e2e coverage for the Ledger budgeting module (currently zero specs).**
  (added 2026-07-27, priority: nice-to-have — surfaced in `docs/work-log/2026-07-27-ledger-cause-budget-lines.md`
  Phase 5/6; widened 2026-07-28 per `docs/work-log/2026-07-28-ledger-labeled-cause-lines.md`
  Phase 6) qa's Phase 5 passes on B-17 Increment A and on the Labeled Cause Lines
  follow-up both had no browser-automation tool available and could not reach
  client-only flows. Combined list still needing Playwright coverage:
  navigate-away-without-committing a breakdown pre-fill, `ConfirmDialog` gating on
  cause-line remove, guided-seed confirm-dialogs/toast copy, 360px row stacking,
  **grouped-by-cause display (cause header → per-cause subtotal → nested labeled
  lines → category total)**, **`<datalist>` label autocomplete (entity-scoped,
  cross-fund)**, **in-place label edit with no visible row flicker (independent
  amount/label dirty-tracking)**, **locked-budget UI disabling + the two distinct
  toast copies (`locked` vs `duplicate_cause_label`)**, and **the "+ Add line"
  cause `<select>` offering an already-used cause without exclusion**. (The old
  "live dropdown rename of a committed cause line" item is dropped — that flow no
  longer exists; see B-21.) `e2e/` today covers events/donate/admin-security/
  receipts/signups — none of it touches Ledger/budgeting at all. Add Playwright
  specs for all of the above (and the existing `BudgetEditor`/guided-budgeting
  flows they sit alongside) during the next 7-day test-coverage review.
  **Priority note (2026-09-05):** the premise has partly changed since this was written —
  `e2e/budget-star-notes.spec.ts`, `e2e/budgeting-restructure.spec.ts`,
  `e2e/prior-year-cause-line-reconcile.spec.ts`, and `e2e/transaction-budget-line-link.spec.ts`
  now exist, so "currently zero specs" is no longer accurate. Whether the *specific* scenarios
  named above (grouped-by-cause display, datalist autocomplete, dirty-tracking, etc.) are
  actually covered by those newer specs wasn't verified line-by-line in this pass — re-scope
  against what those specs actually assert before assuming either "fully covered" or "still all
  missing."

- [ ] **B-22 — Batch-match correction fast-follow: allow adding to an
  already-matched-but-still-short line, instead of unmatch-to-zero-then-re-pick.**
  (added 2026-07-28, priority: nice-to-have) Surfaced during Phase 3/6 of
  `docs/work-log/2026-07-28-zeffy-batch-reconciliation.md` (DECISION-051 item
  4). Today, once a bank line has any match at all, `POST .../match` 409s
  unconditionally (architect §4's "matched once, as a complete set" rule) —
  so fixing one wrong pick inside a 6-row batch means unmatching every
  remaining row down to zero and re-selecting the corrected full set, not
  adding the one missing transaction back in isolation. Accepted as bounded
  v1 friction (Phase 1's binding per-row-only-unmatch answer), but named as a
  reversible fast-follow if real usage makes it painful: relax the
  bank-line-already-matched gate in `match/route.ts` from "reject whenever
  any match exists" to "reject only when the line is already balanced" (sum
  of existing matches equals the bank line amount), so a partially-unmatched,
  still-short line can accept an additional POST instead of requiring a full
  re-pick.

- [ ] **B-23 — Auto-suggest a batch match (sum a week of same-payment-method
  rows against a deposit automatically).**
  (added 2026-07-28, priority: nice-to-have) Named out of scope in Phase 1 of
  `docs/work-log/2026-07-28-zeffy-batch-reconciliation.md` and in the
  Bank-Reconciliation guide's own "Coming soon" callout (`reconciliation-section.tsx`
  §10) — an existing schema-index comment (`ix_ledger_bank_lines_check_slip`,
  "shape inc3's auto-match will need") already anticipated this as a later
  increment. v1 (shipped 2026-07-28) is manual multi-select only; this item
  is the auto-clustering/auto-suggestion layer on top — propose a likely set
  of candidate rows (e.g. same payment method, adjacent dates, summing near
  the bank line's amount) instead of requiring the treasurer to hand-pick
  every row.
  (Annotated 2026-12-25, DECISION-136: single-entry suggestions with a confirm step are being built in `docs/work-log/2026-12-25-smarter-reconciliation-matching.md`. Several-entry suggestions stay here and open: only 1 of 9 past combined deposits had a single possible combination.)

- [ ] **B-24 — Unmatch's `<ConfirmDialog>` uses `destructive` (red) styling
  despite being a fully reversible action.**
  (added 2026-07-21, carried forward from B-05 2026-07-28, priority:
  nice-to-have) Originally noted alongside B-05 during Phase 6 of
  `2026-07-21-ledger-reconciliation-sessions.md`; B-05 itself was resolved by
  `docs/work-log/2026-07-28-zeffy-batch-reconciliation.md` but this cosmetic
  nit was out of scope for that pass and remains open. Unmatch (both the
  legacy single-match button and the new per-row batch Unmatch action in
  `reconciliation-matching-grid.tsx`) is a low-stakes, one-click-reversible
  action — re-matching costs nothing — yet its `<ConfirmDialog>` renders with
  `destructive` (red) styling, which overstates the risk. Recommend softening
  to the non-destructive style next time this component is touched.

- [ ] **B-28 — Delete the unreachable seed API route and dead seed-computation
  code.**
  (added 2026-07-28, priority: nice-to-have — flagged in Phase 4/6 of
  `docs/work-log/2026-07-28-budgeting-page-redesign.md`) Increment 1 removed
  every UI path to "seed from last year" (both `ProposedLinesList` and the
  seed action itself, per the treasurer's Human Answer), but left
  `POST /api/admin/ledger/budgets/seed` and `computeSeedFromPriorYear`/
  `SeedProposedLine` in `ledger-queries.ts`/`ledger.ts` in place — unreachable
  from the UI, harmless to the build, but dead code. Delete the route file and
  the now-unused exports once confirmed nothing else imports them (grep first
  — `guided-budget-setup.tsx` no longer references either). Also check
  `/admin/ledger/guide#budgeting` (the in-app Treasury User's Guide) for stale
  "seed from last year" instructional copy describing the removed flow.

- [ ] **B-36 — Posted Sweep shows a generic "Transfer" label in the fund register.**
  (added 2026-07-29, found in Phase 6 of the account-transfers feature; priority: low — cosmetic, no
  data/amount/category/reconciliation impact) In `src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx`
  the per-row partner lookup is entity-scoped, so a **posted** cross-entity Sweep's Club-side leg can't
  resolve its Foundation partner and falls back to a generic "Transfer" label instead of "Sweep." Fix:
  widen the partner lookup to be entity-unscoped (mirror `getPendingApprovals`, which already resolves
  cross-entity partners). Confirmed cosmetic by code trace in the Phase 6 review.
  **Priority note (2026-09-05):** re-checked, no clear evidence in `[fundSlug]/page.tsx` that the
  partner lookup has been widened to entity-unscoped yet — treat as still open; low priority per its
  own text (cosmetic, no functional impact).

- [ ] **B-37 — Carry forward last year's causes AND cause line-items as a budget starting point.**
  (added 2026-07-30, from Chris; Phase 1 done 2026-07-30 →
  `docs/work-log/2026-07-30-prior-year-line-items.md`, READY WITH NOTES) When building a new fiscal
  year's budget, pre-populate not just the categories but the prior year's **cause breakdowns and
  their line items** (labels + amounts) as an editable starting point. **Scope correction from Phase
  1:** prior-budget-per-line and prior-actuals-per-line (the reference *display*) are NOT part of this
  — they already shipped in v1.45.0 (`2026-07-28-causeline-prior-year-reference.md`); B-37 is
  carry-forward only. Phase 1 also found (a) a real, confirmed **bug** where a newly-added cause line
  never picks up its prior reference values in the same browser session even when a match exists (see
  work-log "Bug Finding" — routed as a loop-back to Phase 4 of the 2026-07-28 work-log, recommended
  fixed before B-37), and (b) a confirmed real label/party drift case ("Pilot Dogs" vs "Pilot Dogs,
  Inc.") breaking today's exact-match Prior Actual — tracked separately, not a B-30 prerequisite.
  Builds on the existing `budgets/seed` category-grain machinery and the B-17/DECISION-047/048
  cause-line model, but needs a **new** seed function at `(cause, label)` grain — neither existing
  seed helper (`deriveSeedLinesForFund` nor `computeCauseSeedForCategory`/`deriveCauseSeedLines`)
  carries forward individual labeled line items today. Pairs with B-31 (printable budget) and the
  guided-budget-setup flow.
  **Priority note (2026-09-05):** Phase 1 only — no Phase 2/3/4 work exists for this item
  (`docs/work-log/2026-07-30-prior-year-line-items.md` ends at Phase 1's open questions). Genuinely
  useful but tied to the next annual budget-building cycle, not urgent right now.

- [ ] **B-43 — 360px mobile-viewport pass never run for the proposal form's conditional
  fields.** (added 2026-08-09, Phase 6 of `docs/work-log/2026-08-09-project-proposal-form.md`,
  priority: should-do — the club's members are mostly older adults and already use the
  reimbursement flow from phones) ux-developer flagged this as unverified beyond
  "correct by construction," and qa explicitly did not reach it this pass. A code read
  in Phase 6 found no multi-column layout in the interactive form itself (the one
  `sm:grid-cols-2` block is the read-only proposer-info summary, which collapses to one
  column below 640px) and full-width inputs/stacked radios throughout — low risk, but
  the conditional-field reveal (cost field under the money radio, income field under the
  fundraising type) is exactly the kind of thing that can silently break at narrow
  widths and was never actually looked at on a real 360px viewport. Recommend a real pass
  before or shortly after the club starts using this in earnest.
  **Priority note (2026-09-05):** the 2026-09-04 site-review mobile audit (Batch 4) did a broad
  390×844 pass across the public site but did not specifically name the proposal form (a
  member-portal surface) among the pages it audited — this item is likely still un-addressed.

- [ ] **B-44 — Unlinked-account PATCH/DELETE on `/api/members/proposals/[id]` returns a
  uniform 403 instead of the id-specific 404.** (added 2026-08-09, Phase 6 of
  `docs/work-log/2026-08-09-project-proposal-form.md`, priority: nice-to-have — low
  severity, rare account state) Flagged by qa in Phase 5 as a non-blocking defect: the
  member routes gate on `session.user.memberId` before the ownership check, so an account
  whose member link was cleared *after* it already owned proposals gets a uniform 403 on
  every request, real id or fake, rather than reaching the id-specific 404. Not an
  enumeration leak (response doesn't vary by target id for an unlinked account), just a
  narrow edge case Phase 3's Edge Cases section didn't cover. Confirmed via code read,
  not re-tested independently in Phase 6.

- [ ] **B-49 — Named regression test confirming the deny-by-default email guard blocks a
  single, non-bulk `sendEmail()` call, not just `sendBulkMemberEmail()`.**
  *(Raised 2026-08-12, Phase 6 of Dues Reminder Emails.)*

  `ff613f1` moved the non-production guard to deny-by-default at the `sendEmail()` chokepoint
  itself, which is the reason the guard now covers every call site rather than just the ones a
  feature author remembered to route through `sendBulkMemberEmail()`. `email-guardrail.test.ts`
  has direct coverage for the club-distribution-list guard and for `sendBulkMemberEmail()`'s
  unconditional block, but no test explicitly asserts the shape that actually caused the second
  2026-08-12 incident: a `for` loop calling plain `sendEmail()` once per recipient (the
  `LEDGER_APPROVE`-approver notification), not routed through `sendBulkMemberEmail()` at all.
  Reading the guard condition shows it covers this shape correctly today — but the incident that
  motivated the rewrite deserves a test in that exact shape, not just a read-through.

  **Shape of the fix:** add a test asserting a single, non-bulk `sendEmail({ to: <fabricated,
  never-allowlisted address> })` call is blocked outside production with `RESEND_API_KEY` unset
  or set — mirroring the loop shape in `transactions/route.ts`'s approver notification, not the
  bulk shape already covered.
  **Priority note (2026-09-05):** `src/lib/email-guardrail.test.ts:106-113` ("does NOT deliver to
  an ordinary individual recipient outside production") already asserts the core claim this item
  wants — a single, non-bulk `sendEmail()` call to a non-allowlisted address is blocked outside
  production. What's still missing is a test literally shaped like the `transactions/route.ts`
  approver-loop call site; lower priority than the title suggests given the substantially
  overlapping coverage that already exists.

- [ ] **B-50 — Commit a Playwright spec for the acknowledgment-letter email-send UI flow.**
  *(Raised 2026-08-12, Phase 6 of Emailing the Donor Acknowledgment Letter.)*

  QA passed the feature on independently-reproduced API/DB-layer proof (the atomic claim, the
  permission gate, the deny-by-default guard, all driven live against a real dev DB and a real
  route) plus a direct read of the unit tests for the two paths that can't be driven live under
  this codebase's own testing constraints (revert-on-total-failure, the shared-address zip). The
  existing `acknowledgment-letter-generation.spec.ts` Playwright spec still passes with no
  regression from this feature's changes to the shared PATCH mark-sent route and selector
  component. But no *new* committed Playwright spec exists for the email-send flow itself — the
  Send by Email button, the non-destructive confirm dialog's donor/address-count wording, the
  results panel's "Emailed never Delivered" copy, and dedup-on-a-second-click **at the UI layer**
  (as opposed to the already-proven server-side atomic claim). The implementer's own Phase 4 (UI)
  verification drove this exact flow live via a throwaway Playwright script, but that script was
  discarded after use rather than committed.

  **Shape of the fix:** a new `e2e/acknowledgment-letter-email.spec.ts`, sibling to the existing
  generation spec, covering: the Email column's per-row states (address count, "No email on
  file," and the em-dash for no donor linked), the Send-by-Email button's disabled-with-reason
  state when nothing is eligible, the confirm dialog's non-red button and count-based copy, the
  results panel's summary + disclaimer + per-row detail, and a deliberate rapid-double-click on
  the confirm button to prove the UI-level race lands on the same "second call skipped" outcome
  already proven at the API layer.
  **Priority note (2026-09-05):** re-checked, no `e2e/acknowledgment-letter-email.spec.ts` (or
  similarly named spec) exists yet — still fully open.

- [ ] **B-51 — Aggregate "N donors in this batch have no email on file" summary on the
  acknowledgment-letter selector, not just the per-row amber badge.**
  *(Raised 2026-08-12, Phase 6 of Emailing the Donor Acknowledgment Letter.)*

  Not a gap against what Phase 1 asked for — Phase 1's "at a glance" requirement is satisfied
  literally by the per-row amber "No email on file" badge, which deliberately mirrors the
  already-trusted "Missing address" pattern on the same table. But the specific failure mode
  Phase 1 was written to prevent — "a donor silently gets neither a print nor an email" — is
  best guarded by a signal a treasurer cannot scroll past, and a batch of 30+ generated letters
  makes a single amber cell among many rows easier to miss than an aggregate count would be.
  Low priority: this is an enhancement to an already-correct, already-shipped pattern, not a
  defect.

  **Shape of the fix:** a one-line summary above or beside the Send-by-Email button — e.g. "3 of
  22 donors in this batch have no email on file — they'll need a printed letter" — computed from
  the same `rows` the Email column and eligibility check already read, no new data fetch
  required.
  **Priority note (2026-09-05):** re-checked, `acknowledgment-letter-selector.tsx` has no such
  aggregate summary string yet — still open, low priority per its own text.

- [ ] **B-52 — `src/lib/members.ts` unit test coverage is well under the project's 80% target.**
  *(Raised 2026-09-03, Phase 6 of Social Media Post Requests; the gap itself is older —
  first logged in the 2026-05-20 and 2026-06-24 test-coverage reviews as "pre-existing,
  e2e-covered" and never tracked past the review log.)*

  `src/lib/members.ts` sits at 35.89% statement coverage against this project's 80% target
  (QA's Phase 5 run, 2026-09-03; earlier reviews recorded it at 0%). No feature to date has
  touched this file directly enough to justify closing the gap as a side effect, so it has
  been re-observed cold at least three times across four months without ever becoming a
  tracked, assignable item — this entry exists so the next coverage review has something to
  check off instead of rediscovering it.

  **Shape of the fix:** a `src/lib/members.ts` Vitest suite covering its exported functions
  directly (not just via e2e), sized to bring statement coverage to 80%+; qa to scope the
  exact function list at the next 7-day test-coverage review.
  **Priority note (2026-09-05):** `src/lib/members.test.ts` currently exists at 275 lines — not
  obviously closed against an 80% target without re-running coverage; treat the gap as still
  open until confirmed otherwise at the next test-coverage review.

- [ ] **B-54 — `sendEmail()`'s `_bulkMemberSend` option is dead code; its doc comment overclaims
  what it does.**
  *(Raised 2026-09-04, Phase 5 of Event Announcement Emails; QA's Feature-Gate Audit.)*

  `SendEmailOptions._bulkMemberSend` (`src/lib/email.ts:70`, added 2026-08-12 in commit
  `ff613f1`, unrelated to this feature) is documented as widening the non-production email guard
  "unconditionally (no address matching)" for bulk-member sends. It is destructured at line 98
  but never referenced anywhere in the actual guard (`isDevAllowedRecipient(to)` at line 142 is
  the only check applied, identical for bulk and single sends) — confirmed by direct grep, not
  inferred. The real deny-by-default behavior is correct and was independently observed working
  live during this feature's QA pass (`blocked_non_production` on every queued row, nothing sent
  to Resend); this is not a regression and does not loosen the guard. It means the comment's
  stronger claim is simply unimplemented, and both `sendBulkMemberEmail()` consumers to date
  (Dues Reminders and now Event Announcement Emails) share the same dead parameter.

  **Shape of the fix:** either wire `_bulkMemberSend` into `isDevAllowedRecipient()` to match
  what the comment promises, or delete the parameter and comment entirely if the extra guard was
  never actually wanted. Small, contained to `src/lib/email.ts` — a natural pickup for the next
  30-day security review (also flagged there independently) or as a standalone one-line fix
  whenever `email.ts` is next touched.

- [ ] **B-55 — `src/lib/club-files-queries.ts` is under the 70%+ unit-coverage floor (58.33%
  statements).**
  *(Raised 2026-09-04, Phase 5 of Club Files; QA's coverage sweep; confirmed by analyst at Phase 6.)*

  `updateClubFileMetadata`, `listAllClubFilesForMembers`, `getClubFileById`, and
  `getClubFileForDownload` have no unit test exercising the real function body — the route tests
  that call them mock the queries module. All four are exercised live by
  `e2e/club-files-flow.spec.ts` against a real DB (genuine end-to-end evidence they work), but
  that's not a substitute for a fast isolated unit test, and the metadata-update path
  (`updateClubFileMetadata`) isn't even directly hit by the e2e spec. QA estimated this at under
  an hour of work: add cases to `src/lib/club-files-queries.test.ts` mirroring the existing
  attachment/deletion tests already in that file. Small and contained — a natural pickup
  whenever `club-files-queries.ts` is next touched, or the next test-coverage review.
  **Priority note (2026-09-05):** `src/lib/club-files-queries.test.ts` currently exists at 228
  lines; QA estimated under an hour of work here — a good quick pickup at the next test-coverage
  review.

- [ ] **B-61 — Newsletter self-service unsubscribe.** *(Raised 2026-09-04, site review.)*
  Unsubscribe is currently "contact us." Add a tokenized one-click unsubscribe link to
  newsletter sends and an unsubscribe confirmation page; update the /privacy wording once live.

- [ ] **B-228 — Reimbursements: per-receipt amounts, partial payment, and a post-submit "Add a receipt" screen.**
  (reserved 2026-12-21, from `docs/work-log/2026-12-21-reimbursement-multiple-receipts.md`; priority: low, only if the treasurer asks)
  v1 pays one total against 1 to 20 receipts and rejects the whole request when one receipt is not reimbursable. Per-receipt amounts would add a line table, a sum-must-equal-total rule, per-line editing and a decision about paying a reduced amount. A member who forgot a receipt after submitting can only withdraw and resubmit; the member PATCH already replaces the receipt set (status-conditioned, row-locked), so an "Add a receipt" button needs no new contract.

- [ ] **B-230 — Orphan receipt-bytes sweep.**
  (added 2026-12-21 from the same work-log; priority: low)
  Rows in `ledger_receipt_files` referenced by nothing accumulate: files removed in the member form, abandoned forms, withdrawn requests, failed submits, replaced transaction receipts. Write a read-only report first (keys referenced by no `ledger_reimbursement_receipts` row, no legacy `ledger_reimbursements.receipt_storage_key`, no `ledger_transactions.receipt_storage_key` and no acknowledgment), then an audited admin action with an age threshold; never hand SQL. Do not delete on in-form removal: the client holds a key, not a right to delete.

---

## Watching / needs info

- [ ] **B-56 — Club Files admin list shows "Uploaded {date}" with no uploader name.**
  *(Raised 2026-09-04, Phase 4c of Club Files; confirmed by analyst at Phase 6.)*

  Phase 3's design doc asked the admin list to show "attached events, uploaded when/by."
  `club_files.uploaded_by_user_id` exists on the row (Phase 4a's schema) but was never selected
  into `AdminClubFileSummary` (`src/lib/club-files-queries.ts`), so
  `src/app/(dashboard)/admin/club-files/page.tsx` can only render the date, not "by {name}."
  ux-developer deliberately did not join `users` from the UI layer to avoid a query-layer bypass.
  **Shape of the fix:** add `uploadedByName` to `AdminClubFileSummary` via a small `users` join in
  `listClubFilesForAdmin()`, then render it on the admin list row. Confirm with the club first
  whether the date alone is actually sufficient in practice before spending the time — it may not
  be worth fixing.
  **Priority note (2026-09-05):** this item explicitly asks for a club decision before any work
  starts ("confirm ... before spending the time — it may not be worth fixing") — filed here rather
  than in a work tier until that confirmation happens.

- [ ] **B-76 — Live public-form spam guard can't protect membership applications from a
  burst-leading/isolated bot submission.**
  *(Raised 2026-09-28, DECISION-104 Revision 2; confirmed as an accepted, tracked residual gap by
  analyst at Phase 6, `docs/work-log/2026-09-28-public-form-spam.md`.)*

  The public-form spam defense (honeypot, timing floor, two-field content-gibberish agreement, and a
  cross-form per-email cooldown) reaches 15 of 16 known-incident junk rows via a combination of
  content detection and a cooldown-reorder that lets an earlier same-email submission protect a
  later one. That reorder structurally cannot help `membership_applications`: in every observed run
  of this bot, membership is submitted *first*, with no earlier same-email sibling in
  `contact_submissions`/`newsletter_subscriptions` to draw cooldown protection from. Content alone
  (the four-signal `isGibberishToken()` score, two independent fields required to agree) catches
  only 1 of 4 known membership junk rows live; an exhaustive threshold search (tech-lead, Phase 3
  Revision 2) could not close the gap further without reopening a real false-positive risk against
  unusual-but-real names. The retroactive purge script *can* recover most of these after the fact
  (cross-table timing correlation, using hindsight the live guard doesn't have), but going forward, a
  repeat of this exact attack pattern will see roughly 3 of every 4 bot membership submissions sail
  through the live guard uncaught, every time — not a one-time historical shortfall.

  **Why this is "Watching," not "Now":** Phase 1's own harm ranking (confirmed by analyst at Phase 6)
  makes this the least-harmful of the three forms to miss — a missed row is one junk `pending`
  application an admin reviews and rejects by hand at `/admin/membership`, the same existing workflow
  used for every application, real or bot. It does not email a harvested stranger (contact's harm,
  now fully closed) and does not add an unwanted newsletter subscriber (newsletter's harm, also fully
  closed). No safe fix exists today without reopening the false-positive risk the whole feature was
  built to avoid.

  **Revisit when:** this residual pattern (bot sends membership-only, no contact/newsletter
  follow-up) becomes the bot's dominant remaining attack shape — e.g., IP-based rate limiting
  (explicitly out of scope for the original feature, Vercel Pro-only) becomes worth revisiting, or a
  new signal specific to the membership form's field shape is found that doesn't compound the
  stress-test false-positive risk already documented in DECISION-104.

- [ ] **B-80 — Aged-fund guardrail resets the clock on inter-fund transfers.** (added 2026-10-01,
  DECISION-105) Old money swept from one fund to another is consumed in the sender and arrives as fresh
  income in the receiver, so the aged-fund warning never sees it; true age-carrying needs lot tracking
  across transfers. Pinned by a unit test; revisit only if the treasurer reports a missed hold.

---

## Likely obsolete — verify and close

- [x] **B-01 — Ledger user's guide built into the treasury page.** (graduated 2026-07-21 →
  `docs/work-log/2026-07-21-treasury-users-guide.md`; user supplied a content outline — bank
  transition, 990 calendar, compliance/reports, Zeffy/Activity Fund routing, settings review;
  donors doc explicitly excluded from v1.) (added
  2026-07-21, priority: soon) An in-app user's guide for The Ledger, embedded in
  the treasury/admin ledger surface — how the books are organized (two entities,
  funds, categories), how to record income/expenses/transfers, dues tracking,
  reimbursements, reconciliation, the compliance guardrails and what their
  warnings mean, and month/year-end routines. Audience: the treasurer (and a
  future successor — this doubles as treasurer-succession documentation, the
  same motivation as v1.27.0's treasurer books onboarding). Shape TBD in Phase 1
  (e.g., a help page under `/admin/ledger` with sections, or contextual help
  panels per surface). Should reflect whatever reconciliation ships from
  `2026-07-21-bank-reconciliation.md` — sequence this after that feature lands,
  or write the guide's reconciliation section against the shipped behavior.
  **Evidence:** already marked delivered in its own text, work-log exists with SHIP WITH NOTES verdict.

- [x] **B-05 — Reconciliation matching grid shows no preview of what a bank
  line is matched to.**
  (resolved 2026-07-28 → `docs/work-log/2026-07-28-zeffy-batch-reconciliation.md`;
  SHIP WITH NOTES — the expandable "Matched · N" list built for batch
  reconciliation, sourced from `getMatchedTransactionsForSession()`, now shows
  every matched row's date/party/amount inline, superseding the plain
  "Matched" badge this item was filed against. See B-23 below for the
  companion destructive-styling nit noted in the same original review, which
  this pass did not touch and remains open.)
  (added 2026-07-21, priority: nice-to-have) Surfaced
  during Phase 6 of `2026-07-21-ledger-reconciliation-sessions.md`
  (bank-reconciliation inc2). `BankLineWithMatch` (the session-detail API
  response) only carries `matchedTransactionId` — a bare UUID — so the
  matching grid can only show a plain "Matched" badge + Unmatch button, not
  the counterpart transaction's date/amount/party. A treasurer who wants to
  double-check a match must Unmatch first (reverting the decision) to see
  what it was matched to. Not a functional defect — ux-developer and qa both
  flagged it as an intentional, disclosed gap, not a bug — but a real
  workflow friction point once inc3's auto-match increases match volume. Fix:
  extend the session-detail query (`reconciliation-queries.ts`) to join the
  matched transaction's `date`/`amountCents`/`party` alongside
  `matchedTransactionId`, and render a small inline summary instead of the
  bare badge. Natural to bundle with inc3 (auto-match/Zeffy batch matching)
  since that increment already touches this same query path.
  **Evidence:** already marked resolved in its own text, citing the shipped work-log.

- [x] **B-14 — Board-adoption capture for Ledger budgets (date + board-minute reference).**
  (delivered 2026-07-27 → `docs/work-log/2026-07-27-ledger-budget-approve.md`; SHIP WITH NOTES —
  see that work-log's Phase 6 for the live-click-through and migration-apply follow-ups.)
  (added 2026-07-27, priority: nice-to-have) Flagged in Phase 1 of
  `docs/work-log/2026-07-27-ledger-guided-budgeting.md` as a real, named ask
  from Chuck ("the board formally ADOPTS the budget") but explicitly deferred
  out of the guided-budgeting increment — `ledger_budgets` today is
  upsert-in-place with no draft/final state and no board-minute reference,
  in contrast to `ledgerTransactions.boardMinute`, which already exists for
  approved disbursements. Shape reached for when picked up: a new
  `ledger_budget_approvals` table, one row per `(entityId, fiscalYear)`,
  carrying an adopted date + board-minute reference string (plus a logged
  unlock reason/date/user), mirroring the existing `ledgerTransactions.boardMinute`
  column. Enforced server-side (`assertBudgetUnlocked()`, called from inside
  `upsertBudgetLine` and explicitly from `POST /categories`) — a locked
  `(entity, fiscalYear)` cannot be edited via any write path, not just a
  UI-disabled control.
  **Evidence:** already marked delivered in its own text.

- [ ] **B-16 — Standalone ledger-category management surface (edit, deactivate, reorder).**
  (added 2026-07-27, priority: nice-to-have) Flagged in Phase 1/2 of
  `docs/work-log/2026-07-27-ledger-budget-approve.md` and deliberately deferred:
  that increment shipped the *first-ever runtime category-creation path*
  (`POST /api/admin/ledger/categories`), but only the minimal inline
  "name + flow, everything else defaulted" form, scoped to the fund card
  being budgeted. There is still no surface anywhere in the app to edit a
  category's name, `form990Line`, `sortOrder`, or `countsAsGiving` after
  creation, or to deactivate one — those remain SQL-migration-only edits.
  Architect Ruling 4 (same work-log) explicitly recommended not over-building
  this speculatively; pick it up once real usage of the inline create shows
  what full category CRUD actually needs.
  **Evidence this shipped (found in analyst's own review, not in the automated pass above):**
  `docs/work-log/2026-08-07-ledger-category-management.md` records a full Phase 1–6 pipeline
  (database-admin → api-developer → ux-developer implementation, qa PASS, analyst **SHIP WITH
  NOTES**, all dated 2026-08-07) for exactly this surface — edit, deactivate, and manage
  categories outside the inline create path. Confirmed live via
  `e2e/ledger-category-management.spec.ts`.

- [ ] **B-17 — Cause-level budget detail: cause-tagged line items under a category.**
  (picked up 2026-07-27 → `docs/work-log/2026-07-27-ledger-cause-budget-lines.md`;
  Phase 1 READY WITH NOTES split B-17 into three increments — **Increment A**
  (planning-only cause budget line items) is the one now in the pipeline; the
  actuals-matching and vs-actual halves are split out as **B-18** and **B-19** below.)
  (added 2026-07-28, priority: idea — needs Phase 1) Chuck's model, raised while
  reviewing whether the budget can hit the `/members/impact` "giving by cause"
  grain. Shape: a budget **category** target can be built up from **line items**,
  each assigned a **cause** + amount, where the category total = sum of its cause
  line items — OR the treasurer just enters a lump sum for the category and skips
  the breakdown (both modes supported). Cause becomes a **structured field on a
  budget line item** (not free text). Because a line item lives *under* a category
  (which is per-fund), the same cause can appear under several categories/funds as
  separate line items — which matches the historical data exactly.
  **Why this shape (vs. the two alternatives explored 2026-07-28):**
  the Quicken import already derives category and cause via *two different*
  functions (`mapFoundation`/`mapClub` → categoryName; `deriveCause` → a controlled
  9-value cause taxonomy on every charitable/activity EXPENSE row — see
  `scripts/import-quicken-ledger.ts:213-292,525-529`). Causes genuinely **cross**
  categories and funds (e.g. "Youth & Education" spans `Scholarships` +
  `Charitable donation out`; generic buckets like `Grant out` hold many causes),
  so (A) "make each cause a category" would force a category re-org + per-fund
  cause duplication, and (B) a fully independent cause axis is a much bigger build.
  This category→cause **two-level** model keeps categories as the top grain (what
  v1.39.0 shipped), needs no category re-org, and adds cause as sub-detail.
  **Seeding:** pull the past ~2 FYs of cause-tagged transactions, group by
  (category, cause), present those as starting line items under each category.
  **Open questions for Phase 1:** (1) null-cause giving rows need an "Other
  community support" line item — get the live count (read-only analysis was
  staged this session but the prod query was not run); (2) taxonomy warts to
  reconcile — "Disaster Relief" already exists as both a cause *and* a category;
  "Fundraising event costs" is in the cause list but isn't beneficiary giving;
  "Scholarships" folds into Youth or stays a finer cause; (3) how a cause line
  item's actuals are matched — actuals key on `categoryId` today, so cause-level
  budget-vs-actual needs the transaction's `beneficiary_cause` to become a
  structured, pickable value too (not free text) for the match to be reliable;
  (4) schema: a `ledger_budget_lines` child of `ledger_budgets` (or a nullable
  `cause` on a revised budget row) + how it interacts with the v1.39.0
  `ledger_budget_approvals` lock.
  **Evidence Increment A shipped:** `ledgerBudgetLines` exists in `schema.ts` and is exercised
  throughout `src/components/admin/ledger/budget-cause-editor.tsx`; the subsequent Labeled Cause
  Lines increment (DECISION-047/048, referenced by B-21 below) explicitly describes replacing
  in-place cause editing *on top of* this feature, confirming it was live and in production use by
  2026-07-28. Increment A's B-18/B-19 successors are tracked separately (see Later / obsolete).

- [x] **B-19 — Cause-level budget-vs-actual (reach the `/members/impact` giving-by-cause grain).**
  (added 2026-07-27, priority: nice-to-have — split out of B-17 Increment A's Phase 1;
  **depends on B-17 Increment A + B-18**) The piece that actually delivers B-17's original
  motivation: compare each cause budget line item (from Increment A) against actuals.
  Actuals key on `categoryId` today, so a reliable cause-grain match needs the
  transaction's cause to be structured (B-18) — it cannot be built correctly on free text.
  **SUPERSEDED by B-30 (2026-07-30):** B-30 delivers this directly, at a finer
  (line-item, not just cause) grain, via an explicit FK instead of a structured-cause
  dependency — B-18 is no longer needed as this item's prerequisite. See
  `docs/work-log/2026-07-30-transaction-budget-line-link.md`.
  **Evidence:** already marked superseded in its own text; B-30 (also in this tier) confirms
  the FK (`budgetLineId`) actually shipped — `src/lib/db/schema.ts:916`.

- [x] **B-21 — Dedicated rename endpoint for cause-line budget rows — SUPERSEDED, closed 2026-07-28.**
  (added 2026-07-27, closed 2026-07-28 — see `docs/work-log/2026-07-28-ledger-labeled-cause-lines.md`
  DECISION-047/048) The DELETE+PATCH rename window this item worried about no
  longer exists: the Labeled Cause Lines increment removed in-place cause editing
  entirely (a line's cause is fixed at creation; moving it to a different cause is
  now an explicit DELETE + CREATE, a deliberate, user-confirmed scope cut, not a
  workaround). Amount and label edits both go through a single `PATCH { id, ... }`
  with no delete-then-recreate step at all. Nothing left to build here.
  **Evidence:** already marked closed in its own text.

- [x] **B-25 — Enter the approved FY2025 budget so "Prior Budget" isn't blank.**
  (added 2026-07-28, priority: high — meeting-critical follow-up from
  `docs/work-log/2026-07-28-budgeting-page-redesign.md` Phase 5/6) The new
  Prior Budget reference column is correct code (`formatBudgetReferenceCents(null)`
  → "—") but renders blank for every category because last year's *approved*
  budget was never entered into `ledger_budgets` for FY2025 — only FY2026's
  actuals-seeded budget exists, and `ledger_budgets` has zero rows at any
  fiscal year on the local DB per qa's direct query. Prior Actual populates
  fine (it's a live sum of `ledger_transactions`, not dependent on a stored
  budget row). Not an Increment 1 code defect — the feature is doing exactly
  what it should with the data that exists — but the reference column is
  half as useful as intended until FY2025's adopted numbers are typed in.
  Action: have the treasurer (or whoever holds the original paper/spreadsheet
  budget) enter FY2025's approved budget line-by-line using the existing
  `BudgetEditor` at `?fy=2025`, once, per entity/fund.
  **RESOLVED 2026-07-28** — `scripts/enter-fy2025-approved-budget.ts` (dry-run
  reconciled to the penny, then `--apply`'d to production): 28 `ledger_budgets`
  category-grain rows entered at fiscal_year=2025 across Club Administrative
  and Foundation Charitable, matching the approved-budget PDF totals
  exactly. No `ledger_budget_lines` (cause/beneficiary) detail was entered for
  FY2025 — category grain only, per the treasurer-approved scope.
  **Evidence:** already marked resolved in its own text.

- [x] **B-26 — Club/Administrative fund budget: missing rows + missing
  categories entirely, vs. the approved budget.**
  (added 2026-07-28, priority: high — surfaced by a separate budget audit,
  filed here per Phase 6 of `docs/work-log/2026-07-28-budgeting-page-redesign.md`)
  The Club (Administrative) fund currently has no budget rows at all, and is
  also missing categories the approved budget actually itemizes: New Member
  Fee, 4th of July Parade, Awards, Contingency, Lion L Support, Membership —
  plus District dues and International dues are not split (today likely one
  combined "dues" category, if any). This is a data-completeness gap, not a
  code defect in Increment 1's reference-column or print work. Needs a
  category-inventory pass against the club's approved budget before the next
  budget cycle, then the corresponding `ledger_budgets` rows entered.
  **RESOLVED 2026-07-28** — same script as B-25 above. Created the 6 missing
  Club/Administrative categories (New Member Fee, 4th of July Parade, Awards,
  Contingency, Lion L Support, Membership) plus 3 Foundation/Charitable
  categories (White Cane, Restaurant fundraisers, Miscellaneous) — 9 total —
  and entered all 13 Club/Administrative expense + 3 income budget rows for
  FY2025. District dues + International dues + Intl new-member fee were
  combined onto the existing "Per-capita tax" category per the
  treasurer-approved mapping, rather than split into separate categories.
  **Evidence:** already marked resolved in its own text.

- [ ] **B-29 — Budgeting page restructure: Income/Expense sections + inline add/remove at every grain.**
  (added 2026-07-29, priority: high — live meeting pain; needs Phase 1) During the
  FY2026 budget meeting the treasurer struggled to add and remove lines. Agreed shape:
  under each fund, split the flat interleaved list into an **Income** section and an
  **Expense** section, each with a header. `+` affordances at each grain: **section
  header → add category** (moved up from the bottom, where it was hard to find);
  **category row → add cause** (giving-eligible expense categories only —
  `isCauseEligibleCategory`); **cause row → add line item** (inherits that cause, so
  the per-line cause `<select>` in `budget-cause-editor.tsx` goes away entirely).
  **Removes must be explicit at every level** (line item / cause / category) and
  **reliable on the first click** — today there is no cause-level or (in breakdown
  mode) category-level remove, and the existing trash controls need multiple clicks
  to register. Root-cause hypothesis for the multi-click bug: a focused amount
  input's `onBlur` fires a commit + `router.refresh()` that re-renders the trash
  button out from under the cursor before the click lands ("blur eats the first
  click") — confirm in Phase 3; fix via mouse-down arming or a non-disruptive
  commit. Decisions taken with Chris: line-item removal is immediate + Undo; cause
  and category removal **confirm** (each takes multiple lines with it). Model is
  **unchanged** — line items always live under a cause. Touches
  `guided-budget-setup.tsx`, `budget-editor.tsx`, `budget-cause-editor.tsx`, and
  (per B-31) `budget-print-worksheet.tsx`. Note the label=party autocomplete idea
  raised mid-discussion is **dropped** if B-30 lands (see B-30).
  **Evidence this shipped:** `docs/work-log/2026-07-29-budgeting-restructure.md:1831` —
  "This closes the last open note — B-29 is now effectively SHIP IT." Phase 6 verdict
  recorded as SHIP WITH NOTES (line 1706). `src/components/admin/ledger/budget-editor.tsx:172`
  references rendering "one BudgetEditor per Income/Expense section."

- [ ] **B-30 — Explicit transaction → budget-line link (retire the fuzzy string-match reconciliation).**
  (added 2026-07-29, priority: high — redefines what a "line item" is; **Phase 1
  complete 2026-07-30 (READY WITH NOTES), Phase 2 fast-tracked/approved 2026-07-30
  (trivial footprint — no new dir/dependency), Phase 3 complete 2026-07-30** — full
  design in `docs/work-log/2026-07-30-transaction-budget-line-link.md`. **Locked by
  Chris (2026-07-30):** reimbursements in scope now (mark-paid gains a required
  category + optional link picker); collapse-with-links warns via `<ConfirmDialog>`
  with a real linked-transaction count; backfill runs against all historical FYs in
  one pass, dry-run first. **Named implementer sequence:** database-admin (schema +
  migration `0072`) → api-developer (pure helpers, report-query exact/fuzzy split,
  route handlers, backfill script) → ux-developer (shared `<BudgetLinePicker>`, both
  forms, both report surfaces) → qa. **Subsumes**
  `docs/work-log/2026-07-30-fiscal-report-cause-breakdown.md`'s Phase 1 in full — that
  work-log's design (member Statement scope, all-zero omission rule, "Other"
  catch-all) stands, and now ALSO covers the admin Fund Report as a peer surface
  (not just a fast-follow); its accuracy-caveat footnote narrows to only the rows
  still resolved via the fuzzy fallback, footnoted and visually distinct, once
  B-30's link exists.
  **Reshapes B-18/B-19:** B-18 (structured cause taxonomy) is **kept**, but at
  lower urgency — `/members/impact`'s giving-by-cause bucketing reads
  `beneficiaryCause` directly and stays independent of the link, so B-18 still
  matters for un-linked transactions and the impact dashboard, just no longer
  as a budget-vs-actual prerequisite. B-19 (cause-level budget-vs-actual) is
  **superseded** — B-30 delivers it directly, at a finer (line-item) grain, via
  an FK instead of a structured-cause dependency. Reimbursement mark-paid
  transactions were found to carry no `categoryId`/`beneficiaryCause` at all
  today (confirmed in code) — **now in scope, resolved**: mark-paid gains a
  required category select + optional budget-line picker; `beneficiaryCause`
  (already member-supplied at submission) is carried onto the created
  transaction, which it wasn't before.
  Today budget lines reconcile to actuals by a **soft join on `(category, cause,
  label==party)`** at report time (`causeLineReferenceKey` in `ledger.ts` —
  `${categoryId}::${cause}::${normalizedLabel}`; there is NO FK). Chris's insight:
  the payee is often a poor **description** of the budgeted intent and **drifts year
  to year**, so string-matching label→party is fragile. Proposed: a **nullable
  `budget_line_id` FK on `ledger_transactions`**; the transaction entry form gets an
  optional "applies to budget line" picker that can auto-fill category+cause from the
  chosen line. Frees the budget **label to be purely descriptive** (this retires
  B-29's label=party autocomplete). Load-bearing design questions to resolve in
  Phase 1/2: (1) **hybrid vs replace** — historical books (FY2025/26, Quicken seed)
  have no links, so prior-year **Actual** columns need the string-match as a
  fallback; a linked txn must never *also* string-match (double-count). (2) **Not
  everything has a line** — cause lines exist only under broken-down giving-eligible
  expense categories; lump-sum categories and all income have no line to point at.
  (3) **Line lifecycle** — a label edit keeps the line `id` (link survives, the
  desired win), but collapsing a breakdown deletes lines (`ON DELETE SET NULL`
  orphans links) — decide whether collapse is even allowed once txns are attached.
  (4) **Backfill** — forward-only vs a one-time hand-reviewed backfill. (5)
  **Per-FY scoping** of the picker. Grain confirmed with Chris: link is at the
  **line-item** grain, transaction → one line, optional.
  **Evidence this shipped:** `src/lib/db/schema.ts:916` — `budgetLineId: uuid("budget_line_id").references(...)`
  with a matching index at line 930; `e2e/transaction-budget-line-link.spec.ts` exists.

- [ ] **B-31 — Printable budget as a mailed review document (not just a meeting worksheet).**
  (added 2026-07-29, priority: high; **Phase 1 complete 2026-07-30, verdict READY WITH
  NOTES** — see `docs/work-log/2026-07-30-printable-budget-b31.md`) `budget-print-worksheet.tsx`
  now renders cause/line-item detail and star/notes (shipped alongside the Budgeting
  Page Restructure), but still has **no fund/section totals, no net surplus/(deficit),
  no beginning/ending balances, no fund-level page breaks, and no draft-vs-approved
  status** — all required now that Chris is escalating this as **the document used for
  board presentation**, mailed to people who never see the screen. Phase 1 resolved the
  July-1 balance source (`getFundReport(fund.id, targetFY).openingCents` — already
  fetched, no new query, same rolled-forward balance the Statement of Financial
  Condition treats as canonical) and cited 6 nonprofit board-budget-presentation
  conventions (income/expense subtotals + net line, prior-year comparison columns,
  balances as reference-only rather than folded into budget math, fund/functional
  separation matching Lions' own Administrative/Activities split, notes/assumptions,
  and formal approval status). Six open questions for Chris before Phase 2 (single vs.
  dual print mode re: hand-annotation lines, reconciliation caveat on the balance,
  consolidated all-funds summary page, empty-fund handling, mail audience/PII check,
  notes roll-up). Pairs with T-25 (category cleanup/traceability).
  **Evidence this shipped (verify before closing):** this work-log's own header
  (`docs/work-log/2026-07-30-printable-budget-b31.md:1-9`) declares it **SUPERSEDED**
  — the Phase 1-3 design was implemented inside
  `docs/work-log/2026-07-30-budgeting-overview-restructure.md` Phase 4 (marked Complete),
  with `DECISION-060` logging the `printFundSums`→`computeFundPlanSums` relocation, and
  `e2e/budgeting-overview-restructure.spec.ts` exists. **Caveat:** the host work-log's
  own Phase 5/6 sections are still literally written as "Pending" in the file — the code
  appears shipped but the formal QA/analyst sign-off paperwork looks unfinished. Confirm
  the print output actually has totals/balances/status in the live app before checking
  this off; if it does, the missing paperwork is a documentation gap, not a shipping gap.

- [ ] **B-35 — Cause-line label lost when amount then label are committed back-to-back.**
  (added 2026-07-29, found by QA's e2e suite during B-29 verification; priority: medium — real
  data-loss bug, pre-existing) In `budget-cause-editor.tsx`, filling a new cause line's **amount then
  label** in natural typing order can **lose the label**: each field commits independently on blur,
  and the first commit's success handler unconditionally overwrites local row state from the server
  response, clobbering the label the user typed second. Predates B-29 — originates in B-17 /
  DECISION-047/048 (Labeled Cause Budget Lines), untouched by the restructure. Fix: on commit-response
  reconciliation, don't overwrite a field the user has edited since the request fired (track per-field
  dirty state, or merge rather than replace). Add the e2e case QA already has the harness for.
  **Evidence this shipped:** `src/components/admin/ledger/budget-cause-editor.tsx:372-373` has
  `dirtyAmountRef`/`dirtyLabelRef`, with the commit-reconciliation logic at lines 663-771 checking
  per-field dirty state before overwriting — exactly the fix this item describes.

- [x] **B-39 — [**Resolved 2026-08-09** — `destructive` added to the adopt confirm dialog.]  Adopt-version confirm dialog should render as destructive.** (added 2026-08-09,
  Phase 6 of `docs/work-log/2026-08-09-governance-document-versioning.md`, priority: quick fix)
  `src/components/admin/documents/pending-versions-panel.tsx`'s `<ConfirmDialog>` for "Adopt Version
  N" doesn't pass `destructive`, even though its own description text says "It cannot be undone" and
  a nearby code comment calls adoption out as qualifying. CLAUDE.md: "Use the `destructive` prop for
  irreversible actions." One-line fix.
  **Evidence:** already marked resolved in its own title/text.

- [x] **B-40 — [**Resolved 2026-08-09** — the member-facing document view now states it is the club's governing text of record.]  State authoritative status on the member-facing governing-document page itself.**
  (added 2026-08-09, Phase 6 of `docs/work-log/2026-08-09-governance-document-versioning.md`,
  priority: nice-to-have) The treasurer's Decision 1 (2026-08-09) was "the website version becomes
  AUTHORITATIVE once live" — but that framing only exists in `docs/club-constitution-and-bylaws.md`
  (a git file) and the seed script's console banner, neither of which any member ever sees. The
  member-facing `/members/records/documents/[slug]` page (`document-view.tsx`) only says "Current —
  the club's operative text." That's a reasonable practical signal but never states the document
  supersedes the 1998 print/scan. For a page whose entire job is being the club's legal governing
  text, add one sentence making the supersession explicit and member-visible, not just recorded in
  a file developers read.
  **Evidence:** already marked resolved in its own title/text.

- [x] **B-42 — Proposal decision email shows a raw status enum instead of a human label.**
  **RESOLVED 2026-08-09, before launch.** `decisionEmailHtml()` now calls `proposalStatusLabel()`.
  Locked by regression tests in `src/lib/proposals.test.ts` asserting no status label ever
  contains an underscore. Fixing it surfaced a second, unlogged defect — see the note below.
  **Evidence:** already marked resolved in its own text.

  **Related, no separate ID (fixed the same hour, kept here for the record):** *Proposal emails
  did not escape member-supplied HTML.* All three proposal email builders interpolated free text —
  project name, need description, chair name, the board's decision note — straight into HTML. The
  board notification is delivered to `board@westervillelions.org`, i.e. every board member at once,
  so an unescaped `<` silently swallowed the rest of a line in an HTML mail client and a deliberate
  `<a href>` would have put an arbitrary link inside an email that looks like it came from the club.
  Fixed by lifting the `esc()` pattern already used by `src/app/api/suggestions/route.ts` into
  `escapeProposalHtml()` in the pure `src/lib/proposals.ts`, applied at every interpolation of
  member-supplied text. Enum- and number-derived values (status labels, money/date summaries) are
  generated by this codebase and are deliberately NOT escaped, to avoid double-encoding. Covered by
  four new tests. (added 2026-08-09, Phase 6 of `docs/work-log/2026-08-09-project-proposal-form.md`,
  priority: quick fix — treat as pre-launch, before this feature is used for a real board decision)

- [ ] **B-45 — Email the donor acknowledgment letter, instead of only printing it.**
  *(Raised 2026-08-12 by the treasurer, on discovering the send path was never built.)*

  **What exists already.** v1.61.0 shipped the whole letter: `ledgerAcknowledgments` rows,
  IRS Pub. 1771-compliant composition (written-ack ≥$250 and quid-pro-quo ≥$75, including the
  DESCRIPTION of goods received per DECISION-073), an editable club-wording template whose
  writable surface is only the four "warmth" slots, batch generation, and `sentAt` to mark a
  letter sent. Donor email addresses were deliberately captured then — a donor can hold
  several — with the release note saying they "will be used when emailing arrives." This item
  is that arrival.

  **What is missing.** There is no `sendEmail` call anywhere under the donors surface. Every
  letter is printed and handed or posted.

  **Depends on** the `cc`/`bcc` work in `docs/work-log/2026-08-12-dues-reminder-emails.md`,
  which adds those fields to `sendEmail()` and `email_queue`, and establishes the single
  Board-position resolver for "who is the treasurer". Build this AFTER that lands, and inherit
  both: the treasury CC rule, and one definition of the treasurer.

  **Things the design will have to decide, noted now so they are not rediscovered:**
  - A donor with several addresses: all of them, or a nominated primary? The club's very first
    donor asked for two, which is why multiple addresses exist at all.
  - A donor with NO email address still needs a printed letter. The two paths must coexist,
    and the treasurer needs to see at a glance which donors fall on which side.
  - `sentAt` currently means "the treasurer says this went". If some letters are emailed and
    some printed, the record should say WHICH, or the audit trail quietly loses that.
  - An emailed acknowledgment is a tax document. A bounce is not a cosmetic failure — it means
    a donor has no valid receipt. Bounces need to be visible, not swallowed.
  - "A letter, once sent, is fixed" is already the rule. Emailing must not create a second way
    to regenerate a sent letter.
  - Attachment or inline HTML? Minutes email inline by deliberate choice; a tax receipt a donor
    may need to keep for their records is a different case, and worth deciding rather than
    defaulting.
  **Evidence this shipped:** `src/app/api/admin/ledger/acknowledgments/letters/email/route.ts`
  exists with a matching `route.test.ts`; UI lives at
  `src/app/(dashboard)/admin/ledger/donors/letters/page.tsx`. CLAUDE.md's own "Key Features"
  section documents this as a shipped feature ("Acknowledgment Letter Email... atomic on
  purpose... UI must say 'Emailed', never 'Delivered'"). Its own Phase 6 follow-ups (bounce
  visibility, CC test, UI e2e spec, aggregate no-email summary) are tracked separately as
  B-47, B-48, B-50, B-51 — those remain open even though B-45 itself is done.
