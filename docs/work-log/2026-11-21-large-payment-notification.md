# Large payments notify the board instead of needing approval — Work Log

> **Slug:** `2026-11-21-large-payment-notification`
> **Surface:** (dashboard) admin (The Ledger)
> **Permission(s):** none new; `ledger.approve` stays (budget approve/unlock still use it) but loses its disbursement consumers (Phase 1 correction)
> **Estimated complexity:** medium
> **Pipeline mode:** Full (removes a financial control; touches an outbound-email path)
> **Reserved IDs:** DECISION-130
> **Approved by:** Chris Henson, 2026-11-21 (no board vote or minute to reference). Scope defaults confirmed the same day: paid reimbursements over the threshold notify board@; bank-line expenses, splits and post-hoc amount edits do not.

## Request (user, 2026-11-21)

"can we change the approval functionality for large payments?  don't require approvals, instead just send out notifications that a large payment was made to the board google group.  board@westervillelions.org."

Answers (AskUserQuestion, 2026-11-21): expenses, transfers AND sweeps all stop going pending; remove the Approvals page, buttons and nav entry now; recipients board@ only.

Follow-up from the user: "note that there is an approval out there that needs approved or accounted for as part of this change" — at least one row is pending in production today.

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-11-21 |
| 2 — Architectural review | architect | Complete | Approved with suggestions | 2026-11-21 |
| 3 — Technical design | tech-lead | Complete | Design complete; implementer named (api-developer then ux-developer) | 2026-11-21 |
| 4 — Implementation | api-developer, then ux-developer | Complete | Server and UI done; QA loop-back fix (income guard) applied | 2026-11-21 |
| 5 — Verification | qa | Complete | PASS (second pass) | 2026-11-21 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES | 2026-11-21 |

---

# Phase 1 — Functional Refinement (analyst)

**Owner:** analyst · **Date:** 2026-11-21 · **Status:** complete

## VERDICT

**READY WITH NOTES.** One deploy gate (leftover pending rows, Q1) and two user questions (board minute reference; reimbursement/bank-line scope) are listed below. None of them blocks Phase 2.

## ONE-LINE TAKE

> Replace a board-approval control with a board-notification: every Ledger path that can push money out posts at once, and an entry over the threshold sends one "large payment recorded" email to `board@`, which means the Approvals page, approve/reject, co-sign and the per-approver email all go, while the data they wrote stays.

## Corrections to the request and header (read first)

1. **`ledger.approve` does NOT lose its only consumers.** The header of this work-log is wrong on that. `FEATURES.LEDGER_APPROVE` still gates **budget approve/unlock** (`/api/admin/ledger/budget-approvals` and `/unlock`, the Budgeting pages and `budget-approval-panel`). It also admits the reimbursements page, the guide page and the sweep-batch detail GET. It stays, bound exactly as today. What changes is its description string in `permissions.ts` ("Approve and reject pending disbursements, and approve or unlock budgets" becomes budgets only) and the removal of its disbursement consumers (nav entry, approve, reject, cosign routes, Approvals page, `canApprove` pending fetch on `/admin/ledger`).
2. **The threshold today is strictly "greater than"** (`amountCents > disbApprovalThresholdCents`, transactions route, Transfer branch and `ledger-sweep-batch.ts`), but the settings form and guide say "at or above". Existing copy bug. The notification keeps the code's meaning ("more than"), and the copy is corrected in the same change.
3. **Reimbursements never hit the threshold** (the `reimbursements/[id]` route only mentions it in a comment; DECISION-106). Create-from-bank-line, split, dues sync and the Quicken-style paths also never read it. So "every entry over the threshold" needs a scope ruling (Q2b) rather than being read as "everything".

## User Verbs

| Surface | Verb | Cadence |
|---------|------|---------|
| Admin (`ledger.record` holder, usually the treasurer) | Records an expense, a Transfer, or an itemized sweep of any size; it posts and shows in the register and reports immediately | on demand |
| Admin (`ledger.record`) | Pays a member reimbursement of any size (already posts immediately) | on demand |
| Board member (a `board@` group member, who may hold no Ledger key at all) | Reads one email per large payment; decides for themselves whether to ask the treasurer a question | per large payment |
| Admin (`ledger.manage`) | Sets the notice threshold in Ledger settings | rare |
| Admin (`ledger.approve` holder) | Approves or unlocks a **budget** (unchanged) | annual |
| Admin (a non-recorder `ledger.approve` holder) | **Approves or rejects the leftover pending row(s) in the current app, before deploy** (deploy gate, Q1) | one-time |
| Anonymous / member / access-pending | none; this feature has no surface for them | n/a |

## Flows

**Flow 1 — Expense over the threshold.** `/admin/ledger/<fund>` Add transaction (or the transaction form) → fill and submit → POST `/api/admin/ledger/transactions` inserts `status = 'posted'` → the response is 201 → toast "Posted" → **after** the insert, one notice is composed and handed to `sendEmail()` addressed to `BOARD_EMAIL` → row is in the register and reports the same minute.
- Failure (email): the write still succeeded; the failure is `console.error`ed and the recorder is told on the toast that the board notice could not be sent (see Q2). Failure (write): unchanged 500 "Failed to create transaction", and **no** email (the email is composed only after the insert commits).

**Flow 2 — Transfer / Sweep pair over the threshold.** Same entry (Transfer dialog) → one pair inserted `posted` → **one** email for the pair, not one per leg. Wording says "transfer"; names source and destination funds; no payee.

**Flow 3 — Itemized sweep batch over the threshold.** `/admin/ledger/sweep` builder → confirm → batch created `posted` (leg and Foundation copies) → one email stating the number of gifts, total, sweep date, source and destination fund. **No donor, party or memo ever appears** (the A8 rule from the pending-approval email carries over: the board list gets a count only). The builder's "Sent to the board for approval" result card becomes "Sweep posted".

**Flow 4 — Reimbursement paid over the threshold (recommended, confirm; Q2b).** `/admin/ledger/reimbursements` Mark Paid → expense posts (stamped, as today) → one notice with the member's name as payee (the Paid tab shows the board the same name today).

**Flow 5 — Under or at the threshold.** No email. Nothing else changes from today.

**Flow 6 — The board member's inbox.** From the club's domain, subject `Large payment recorded - $1,234.56` (amount only; no payee or memo in the subject, so a newline or emoji in free text can never reach a header). Body: what, how much, date, payee (expense only), memo (if any), fund (via `FundLabels`, never the literals "Activity" or "Public Funds" — `fund-name-literal-scan.test.ts`), who recorded it (display name, never an email address), and one link. The link goes to the fund register (sign-in required; `callbackUrl` handled by the existing `safeCallbackPath()` consumers). The body says plainly: **"Recorded and posted. No approval is needed."** and "If this looks wrong, contact the treasurer." Word it "recorded", never "approved" or "delivered".

**Flow 7 — Old links.** An old "pending your approval" email (or the email-queue retry of one) opens `/admin/ledger/approvals?txn=...`. Keep a 307 redirect (not 308; browsers cache 308 indefinitely, same lesson as `/whitecane`) from `/admin/ledger/approvals` to `/admin/ledger` in `next.config.ts`. Never a bare 404 for a link the club itself emailed.

**Flow 8 — Settings.** `/admin/ledger/settings` shows the field as **"Large payment notice threshold (dollars)"**: "The board is emailed whenever a payment of more than this amount is recorded. Nothing waits for approval. Set to 0 to email the board about every payment." Treasury guide settings section and the guide's other approval mentions (books-register, reimbursements, guardrails card, itemized-sweep "Board approval" subsection) are rewritten the same way.

## Permissions

- **No new key.** Recording stays on the existing `ledger.record` (expenses/Transfers) and `ledger.manage` tiers; Mark Paid is unchanged; the sweep tier logic is unchanged.
- **`ledger.approve` stays** (budget lock/unlock) with its current bindings (`admin`, `board_member`). `src/lib/default-role-bundles.test.ts` and `permissions.test.ts` keep passing; no migration touches bindings.
- **The nav entry "Approvals" is removed from `ADMIN_NAVIGATION`**; because the proxy derives rules from the nav (DECISION-082), the `/admin/ledger/approvals` proxy rule disappears with it and the redirect in Flow 7 runs before any page.
- **No recipient is configurable.** `board@` is the `BOARD_EMAIL` constant in `src/lib/club-contacts.ts`; the settings route must not accept a recipient (an admin-typed address would be an outbound-email target and a leak path).
- **The only people who lose a capability:** board members who used the Approvals page. They keep their budget approval and gain a read-only inbox notice. They can no longer stop a payment; that is the point of the change.

## Q1 — Existing pending rows (recommendation)

**Recommendation: (a). Approve or reject them in the current app, before deploy, with the deploy gated on a count of 0.** Reasons:
- The audited path already exists and has exactly the history the books need (approver, time, minute, decision row; `decideTransaction()` locks and rejects self-decision). Zero new code, nothing to test, nothing to explain to the treasurer later.
- (b) a one-time "post leftovers" path is a **new write path onto a pending row's decision columns**, which DECISION-116 forbids ("never add a second write path"), and it would post money without the stamped human who normally owns it. It is new code whose only job is to run once, and its test surface exceeds the thing it replaces.
- Hand SQL is excluded by Workflow Rule 10.

**What "accounted for" means is the board's call, not ours:** a stuck row is either approved (posts) or rejected (stays on the books as a rejected record). Either is a deliberate human decision. Someone **other than the recorder** has to do it (self-decision is refused), so the user needs a second `ledger.approve` holder available.

**Race: a row becomes pending between the count and the deploy.** It can only be created by the OLD code while the old deployment is serving. Mitigations, in order:
1. The orchestrator re-reads the count immediately before the push (user-approved push) and again right after the deploy is live.
2. **Phase 3 constraint: this change ships no destructive migration and removes nothing from `schema.ts`.** That keeps an instant Vercel rollback to the previous deployment safe, and rollback restores the Approvals page, so a straggler can be decided and the deploy repeated.
3. Phase 3 constraint: the register must still render a leftover `pending` row legibly (the existing "pending" badge stays; `status` is still `'posted' | 'pending' | 'rejected'` in `schema.ts`). A row that is invisible to posted reports and has no UI is the failure to avoid; a straggler is a rollback-and-retry, never a hand fix.

I do not recommend staging two deploys (creation change first, UI removal second) unless the first count cannot be brought to zero; it removes the race completely but contradicts "remove now". Say so if the board needs time to decide: then split, and it costs nothing extra.

### Verify-First block (orchestrator runs this, read-only, counts only, explicit `branchId`)

```sql
SELECT
  count(*) FILTER (WHERE status = 'pending')                                                        AS pending_rows,
  count(*) FILTER (WHERE status = 'pending' AND transfer_group_id IS NULL AND sweep_leg_txn_id IS NULL) AS pending_standalone_expenses,
  count(*) FILTER (WHERE status = 'pending' AND transfer_group_id IS NOT NULL)                       AS pending_pair_or_batch_leg_rows,
  count(*) FILTER (WHERE status = 'pending' AND sweep_leg_txn_id IS NOT NULL)                        AS pending_sweep_copies
FROM ledger_transactions;
```

**Why it matters:** "at least one" is the user's recollection; the shape decides who must act. A standalone expense needs one decision. A pending pair or batch is one decision on its expense leg (both legs move together; sweep sources stay claimed `inPendingBatch` until decided). Pending rows are excluded from posted balances and financial reports, so leaving one stranded silently understates spending.
**If 0:** deploy as planned. **If N > 0:** the board approves/rejects in the current Approvals page; re-run until 0; then push. **If the number rises after the push:** rollback per the race plan above.
Pasted counts go under a heading "Production facts (orchestrator, 2026-11-21)" directly below this section.

## Q2 — What the notification is

**a. Content, escaping, isolation.** Fields as in Flow 6. `escapeHtml()` on payee, memo, fund names and recorder name (the existing `buildPendingApprovalEmailHtml` does this for payee and memo; the replacement builder must too, one escaper, `src/lib/email-compose.ts`). The replacement for `buildPendingApprovalEmailHtml` and `notifyPendingApprovers` is **one** shared function (name is Phase 3's), called from every site, because the same decision in four places is the exact finding the code review flags. Best effort and isolated, as today: it never throws, runs **after** the write commits, logs with `console.error` (never silent: the 2026-10-10 silent catch hid a dead path from QA). No treasurer CC: the user said `board@` only, and the treasurer is a board member.
- **Not a durable claim. Confirmed.** Nothing records "notified" or "sent": no `notified_at`, no flag on the row, no `event_announcements`-style history. `sendEmail()` (a single queued message to one address) is sufficient; it is not a member bulk send. **If Phase 3 adds any column or row that says the notice went out (for example to dedupe or retry), the durable-claim exception applies: Phase 2 and Phase 3 may not be skipped or abbreviated, and the send must use `sendEmailForDurableClaim()`.** My recommendation is to not add one.
- **The notice is now the only control, so its failure must be visible to the recorder.** Recommend the 201 body carry a non-persistent `boardNotice: "queued" | "failed" | "not_needed"` and the toast says "Posted. The board has been notified of this large payment." only on `queued`, and "Posted. The board notice could not be queued; please tell the board directly." on `failed`. "Queued" is honest (blocked non-production sends are still `success`, which is why the copy says "queued", never "delivered"). This is a preference-level recommendation; tech-lead may simplify.

**b. Scope of "any entry over the threshold" (user question, default shown).**
- Expense, Transfer/Sweep pair, itemized sweep: **in** (the user's answer).
- Reimbursement paid: **recommend in.** It is the same money leaving the same books; the board only sees it today by looking at the Paid tab after the fact. The reimbursement route reads the threshold for this (it does not today).
- **Expense created from a reconciliation bank line (`create-from-bank-line`), split children, dues sync: recommend out of scope for now.** They record money that already left or are not payments; they never went pending either. A $5,000 check that clears and is entered from the bank line will not email the board. Confirm this is acceptable; a one-call addition if not.
- **Editing an amount upward after posting** (a $100 row edited to $5,000) never notified and, before today, never went pending either (the PATCH route has no threshold check). That loophole is pre-existing and unchanged. Flagged, out of scope unless the user says otherwise.

**c. Non-production (Q5).** `board@` is a club distribution list and is refused by `sendEmail()` outside production even if allowlisted. In dev/QA the notice is queued as `blocked_non_production` and nothing is sent. Unit tests mock the sender; QA and e2e assert the `email_queue` row (recipient `board@westervillelions.org`, status `blocked_non_production`, subject, escaped body with a `<script>` payee) and **never a real send**. Do not add `board@` to `EMAIL_DEV_ALLOWLIST`. The existing e2e that asserted approver emails are rewritten, not deleted.

## Q3 — Fate of `ledger.approve`, cosigns, decision columns

- **Keep all data. Drop all disbursement UI/routes.** `ledger_txn_cosigns`, `approved_by_user_id`, `approved_at`, `rejected_by_user_id`, `rejected_at`, `board_minute`, the `rejected` status and every historical decision row stay in the database.
- **Hard rule for Phase 3/4: do not remove `ledgerTxnCosigns` (or any column) from `src/lib/db/schema.ts`.** Deploys run `drizzle-kit push --force`, and anything not in `schema.ts` is dropped; deleting the definition would destroy the co-sign history on the next deploy. Archival or dropping is a separate, board-visible decision (B-159 already tracks "audited removal"); file the follow-up, do not do it here.
- **Remove:** `/admin/ledger/approvals` page and its tabs, history, banner and dialogs; `approve`, `reject` and `cosign` routes; `ledger-approval-decision.ts`, `ledger-cosign.ts`, `ledger-board-decision.ts`, `ledger-approval-queries.ts`, `ledger-approval-notify.ts` and the pure vocabulary file where nothing else imports it; the three approvals e2e specs; the "Approvals" nav entry; the dashboard pending-count badge and its `pendingTxns` fetch; the `?txn=` deep link; the sweep builder's "approvals" link and `pending_use_reject` void block (once the count is 0). Tech-lead decides exactly which files after a consumer grep; anything still imported stays.
- **History visibility is lost with the page.** The Recently decided tab was the only reader of who approved what. The data stays, but nothing shows it afterward except the register's lock labels. Acceptable for now; file a follow-up (a read-only history reader on the compliance page, in the spirit of B-132) if the board wants to look back.
- **Lock state of new rows (the important one).** Today an under-threshold post is `posted` with `approved_at` NULL (editable and deletable by a `ledger.record` holder until reconciled), and an over-threshold approved post is stamped and immutable (DECISION-099 item 4 / 106 guards). After this change **every new row is the first kind**, large ones included. **Recommend: do NOT stamp `approved_at` on creation.** A stamp would write a false "approved by" claim into a column that means a human approved, would be misread by `boardDecisionPredicate` (if it survived) and by the lock labels, and breaks "derive, never mark". The `approved_at` PATCH/DELETE/split guards stay **unconditional and untouched**; existing approved rows and reimbursement-stamped rows stay locked exactly as before; nothing here unlocks a posted row.
- **Consequence the user should know:** a large payment is now editable or deletable by a recorder after the board has been emailed about it, and the board is not re-notified. Delete already writes a `ledger_audit_log` snapshot; amount edits do not. Out of scope here; offered as a follow-up ("notify the board when a notified payment is deleted or its amount changes"), default **no**.

## Q4 — Threshold meaning, labels, CLAUDE.md

- Setting keeps its column and API name (`disbApprovalThresholdCents`; renaming means a migration for cosmetics and breaks rollback safety). Only the labels change (Flow 8). The settings route's test names and the `acknowledge-threshold-consolidation.test.ts` reference stay.
- Meaning: "notify when the amount is **more than** this"; 0 notifies on everything; the default stays $250 (the board's existing number). Fix the "at or above" copy bug.
- CLAUDE.md edits (tech-lead at the doc step): replace the *Disbursement approvals* bullet (v1.89–v1.90) with a short *Large-payment notice* bullet and a pointer to the new DECISION; remove approvals from the admin directory list and the "Disbursement approvals" mentions in the Treasurer baseline paragraph; rewrite the sentence "a working treasurer needs Board-group membership for approvals" — Board-group membership is **still needed** for `admin.dashboard` (the B-137 front-door bounce) and for budget approve/unlock via `ledger.approve`, but no longer for disbursements. Keep the `safeCallbackPath()` sentence generalized (every `callbackUrl` consumer must validate). Keep the statement that `ledger.approve` still binds to `admin` + `board_member` and never `treasurer`.
- `decisions.md`: the new DECISION supersedes DECISION-058's gate, DECISION-116 items 1/3 and DECISION-117 (marked Superseded, not deleted) and amends the itemized-sweep decision's "over threshold waits for approval" clause.

## Gaps the Request Didn't Address

- **A financial control is being removed.** Today one other person must say yes before big money posts; afterward nobody can stop it and the recorder can pay anyone, including themselves, any amount, with only an email as a trace. Reimbursements already work this way (DECISION-106), so there is precedent, but the user should know the self-payment case (a treasurer-initiated expense to themself) is no longer caught by "self-decision refused". See the user question on a board minute.
- **Leftover pending rows (Q1)** are a deploy gate, not an afterthought.
- **Old links and queued emails** to `/admin/ledger/approvals` (Flow 7).
- **Empty/brand-new install:** no pending, no email, no history; the settings field still shows $250 and works. Fresh installs have no `board@` problem (the constant is not configurable).
- **Failure microcopy:** if the notice can't be queued the recorder is told (Q2a); if the settings save fails the existing toast stands.
- **Mobile:** the removed page was the one that shipped as "no permission to approve" at <1280px; nothing new to design. The settings form and sweep builder result card must stay legible at 360px with the changed copy.
- **Brand/UX:** no new surface. The only UI changes are copy, the removal of the nav entry and dashboard badge, and the builder's result card. No `window.confirm`; the existing `ConfirmDialog`s that are being removed with the approve/reject dialogs need no replacement.
- **OAuth vs password / access-pending:** not affected; no new route.
- **Google Group sync:** `board@` membership is whoever Google Group sync/the club maintains; a board member removed from the group stops getting notices. Not our code, but it is now the control's distribution list; mention in the guide: "the notice goes to the board@ group".
- **Structuring:** payments just under the threshold never notify; true before and after (it only ever gated approval). Not addressed; mention only.
- **Adversarial pass:** client-supplied `status` is ignored and now there is nothing to supply; recipients are not user-controllable; payee/memo escaped and kept out of the subject; threshold edit requires `ledger.manage`; the old approve/reject/cosign endpoints must return 404 once removed (never leave a route that still honors a request, and an old tab's POST to a removed route fails with a plain error, not a stack trace); no redirect parameter introduced (the email link is a fixed path; any `callbackUrl` consumer still uses `safeCallbackPath()`); boundary: `amountCents === threshold` does not notify, `threshold + 1` does (pin in a unit test); a threshold of 0 notifies; integer cents only; double-submit creates two rows and two emails exactly as it creates two rows today (not a new problem).

## Out of Scope (confirm with user)

- Notifying on `create-from-bank-line`, split, dues, and on amount-edit-after-post (default out).
- A history reader for past board decisions (follow-up).
- Dropping `ledger_txn_cosigns` / decision columns (separate, later; B-159).
- Per-approver or per-recipient settings, additional recipients, or an admin-editable recipient list (user said `board@` only).
- Any change to budget approval/lock.

## Open Questions

1. **(User, club fact) Does this need a board vote or a minute reference?** The board adopted the approval requirement (DECISION-058 and 116 trace to a board decision). Removing it is a governance change; the repo should record whether a motion authorized it. I have not decided this; tell me the minute/date (or "none, the user's decision") and Phase 3 will cite it in the DECISION. Not blocking design.
2. **(User, deploy gate) Who decides the leftover pending row(s), and approve or reject?** A second `ledger.approve` holder (not the recorder) acts in the current Approvals page before the push. This is the board's call. Not blocking design; blocks the push.
3. **(User, confirm default) Reimbursement payments over the threshold also notify the board: yes (my default).** Bank-line expenses and edits do not: confirm.
4. *(Preference, default adopted)* Subject `Large payment recorded - $X`; no CC; link to the fund register; body says "Recorded and posted. No approval is needed." Tech-lead may reword.
5. *(Preference, default adopted)* Recorder sees "Posted. The board has been notified..." only when the notice was queued, and a plain warning when it was not (Q2a).
6. *(Preference, default adopted)* Keep `disbApprovalThresholdCents`; relabel only; keep the $250 default.

## Handoff notes for Phase 2/3

- Hard constraints: no destructive migration; leave `ledgerTxnCosigns` and every decision column in `schema.ts`; no `approved_at` stamp on new rows; the unconditional `approvedAt` guards untouched; `board@` from `BOARD_EMAIL`, never from input; one shared notice builder/sender for all sites; escape everything; no durable "notified" record (else durable-claim exception).
- Call sites that change: `transactions/route.ts` (expense branch and `handleTransfer`), `ledger-sweep-batch.ts` (the status derivation at ~455, the notify block at ~787, the `pending` branches in the evaluation, `getSweepCandidates` `inPendingBatch`), `reimbursements/[id]/route.ts` (new notify, comment at ~430), `ledger-queries.ts` default settings, settings route/form/guide, `permissions.ts` (nav entry and the `LEDGER_APPROVE` description), `/admin/ledger/page.tsx` and `ledger-entity-detail.tsx` (pending badge), `sweep-batch-builder.tsx` and `sweep-builder-logic.ts` (the "sent for approval" states), `transaction-form.tsx` (the pending toast), `[fundSlug]/page.tsx` (pending row display: keep for leftovers), the guide sections listed in Flow 8, `docs/decisions.md`, CLAUDE.md, release notes.
- Tests that should change with it: `route.test.ts` (transactions, settings), `ledger-sweep-batch.test.ts`, `email-compose.test.ts`, the four approval/cosign unit-test files that go with their modules, `default-role-bundles.test.ts`/`permissions.test.ts` (nav shape), and a new test pinning the threshold boundary, the escaped body, the sweep-count-only body, and "one email per pair".

---

# Phase 2 — Architectural Review (architect)

**Owner:** architect · **Date:** 2026-11-21 · **Status:** complete

## Verdict

**Approved with suggestions.** The shape is right: one outbound notice replaces a human control, nothing new is stored, and the removal is a subtraction of write paths and surfaces, not of data. Four rulings below **change the Phase 1 plan** (marked CHANGE); everything else confirms it. Scope defaults adopted as the orchestrator stated: reimbursement payments over the threshold notify; bank-line-created expenses, split children and post-hoc amount edits do not.

Open user questions carried, not decided here: (1) board minute / motion reference for removing the control; (2) who decides the leftover pending production row(s) and approve vs reject (a second `ledger.approve` holder, before the push). Neither blocks design; (2) blocks the push.

## Rulings

### R1. The notifier is a NEW module; `ledger-approval-notify.ts` is deleted, not renamed (CHANGE from "rename/replace" ambiguity)

- New file `src/lib/ledger-large-payment-notice.ts` (server-only). Delete `ledger-approval-notify.ts` and `ledger-approval-notify.test.ts` in the same change. A rename-in-place would keep a file named "approval" that does the opposite of approving, and the old file's contract (void, bulk, per-approver, treasurer CC) is not the new one.
- **One entry point for all four sites** (expense branch and `handleTransfer` in `transactions/route.ts`, `postSweepBatch` in `ledger-sweep-batch.ts`, Mark Paid in `reimbursements/[id]/route.ts`). The comparison `amountCents > thresholdCents` lives **inside it, once** (strictly greater; 0 notifies on everything). Callers pass `thresholdCents` (the first three already read settings; the reimbursement route adds one `getSettings()`); they do not each write the `>`. This is the "same decision in four places" finding the code review flags, closed at birth.
- Signature shape (Phase 3 names it): takes a discriminated input `{ kind: "expense" | "transfer" | "reimbursement" | "sweep_batch", ... }` plus `thresholdCents`, returns `Promise<"not_needed" | "queued" | "failed">`. **It never throws** and logs with `console.error` (never silent: the 2026-10-10 lesson). It runs only after the write has committed; every call site calls it after the insert/transaction returns, never inside `db.transaction`.
- **Transport: `sendEmail()` to the single address `BOARD_EMAIL` (`src/lib/club-contacts.ts`), `from` from `getFromEmail()`.** Not `sendBulkMemberEmail()` (that is the member-list path; this is one message to one list address). No CC (the user said `board@` only). `BOARD_EMAIL` is imported, never read from the request, settings or env; the settings route must keep rejecting any recipient field. Precedent: proposals and social-request submits already `sendEmail()` to `board@`.
- **Return value, not a stored fact.** `queued` means `sendEmail()` returned `success` (which includes a `blocked_non_production` queue row: copy says "queued", never "delivered"); `failed` means it returned failure or threw. The 201 response body may carry a non-persistent `boardNotice` field so the toast can warn the recorder (Phase 1 Q2a; Phase 3 may simplify). **Nothing writes "notified"**: no column, no flag, no history row. If Phase 3 or 4 adds one, the durable-claim exception fires and `sendEmailForDurableClaim()` plus a Phase 3 revert-outcome statement are mandatory. As specified, DECISION-102/103 do not apply (no durable claim), confirmed.

### R2. The HTML body is built in `src/lib/email-compose.ts`, discriminated, escaped (CONFIRM, tightened)

- Replace `buildPendingApprovalEmailHtml` and `buildApprovalReviewUrl` with one `buildLargePaymentNoticeHtml()` (and a small subject helper beside it). `email-compose.ts` remains the single home of `getFromEmail`, `getAppUrl`, `escapeHtml`; the notice module imports them, it does not redefine them.
- **Escape every free-text field through the one `escapeHtml`**: payee, memo, fund display name, recorder name. Numbers and the date are generated by the caller from integer cents and a validated `YYYY-MM-DD` and are not escaped; the URL is built from `getAppUrl()` + a fixed path + `encodeURIComponent(fundSlug)` and is not HTML-escaped (escaping `&` would corrupt it). Subject carries the amount only, from integer cents through one shared formatter (not four `toFixed(2)` copies); no free text ever reaches a header.
- **The sweep-batch variant must be a distinct union member with no `party`/`memo` fields in its type** (CHANGE: the old builder accepted them and ignored them at runtime; the type should make a donor/memo leak uncompilable). Count, total, sweep date and the two fund names only.
- Recorder is shown through `displayDeciderName()` (blank or `@`-containing names become a fixed phrase; never an email address).
- Fund names come from `FundLabels` (`getFundLabels()`/`FundRef.name`), never the literals "Activity" or "Public Funds"; confirm the builder and notice module do not trip `fund-name-literal-scan.test.ts` (it scans ledger surfaces; if `email-compose.ts` is outside its scan set, keep the labels flowing in as arguments regardless).
- Copy: "recorded", "No approval is needed", "queued"; never "approved" or "delivered". Link is the fund register (sign-in required; any `callbackUrl` consumer still uses `safeCallbackPath()`).

### R3. Removal scope (CONFIRM Phase 1 list; Phase 3 runs the consumer grep and the exact file list)

**Delete, whole:**
- Page `src/app/(dashboard)/admin/ledger/approvals/` (page and tabs).
- Routes `src/app/api/admin/ledger/transactions/[id]/{approve,reject,cosign}/` with their tests (they must 404 afterward: delete the files, do not stub a 410).
- Libs `ledger-approval-decision.ts`, `ledger-cosign.ts`, `ledger-approval-queries.ts`, `ledger-approval-notify.ts` and their tests; `ledger-approval-schema.test.ts` only if it tests removed behaviour (it may pin schema columns that stay: read before deleting).
- Components (the approval UI only): `approval-actions`, `approval-banner`, `approval-card`, `approval-dialog-context`, `approval-dialog-logic`, `approval-fund-label`, `approval-highlight`, `approval-history`, `approval-tabs`, `approve-dialog`, `reject-dialog`, `cosign-dialog` and their tests.
- E2E: `ledger-approvals-cosign`, `-history`, `-mobile` specs; the approver-email assertions elsewhere are rewritten, not deleted (Phase 1 Q2c).
- Callers: the `canApprove` pending fetch and the pending banner/badge on `/admin/ledger` and `ledger-entity-detail`, the sweep builder's "sent for approval" states and approvals link, `transaction-form.tsx`'s pending toast.

**KEEP (trap list, read before any glob-delete): do not delete by the pattern `*approv*`.**
- `budget-approval-panel.tsx`, `/api/admin/ledger/budget-approvals/**`, budgeting pages: budget approve/unlock is live and uses `ledger.approve`.
- `src/lib/ledger-approval.ts` is **trimmed, not deleted**: `BOARD_MINUTE_MAX_LEN` (used by `ledger-sweep.ts` and `budget-approvals`, with a scan that forbids a second definition), `classifyDecisionGroup` and its types and `displayDeciderName` (used by `voidSweepBatch`, and now by the notice) stay. Remove the conflict/cosign/tab/banner/describe-pending vocabulary. Rewrite the header comment (it describes dialogs that no longer exist). Do not rename the file in this change (churn without value); a later rename is optional.
- `ledger-board-decision.ts` is **trimmed**: keep `lockDecisionGroup()` and `GroupLockMode` (the void-batch transaction uses it); delete `boardApprovalPredicate` and `boardDecisionPredicate` once their consumers (queries, cosign) are gone, with the test cases for them. Update the file header: "one lock helper for decisions" no longer describes it; it now serves the void path.
- `src/lib/safe-callback-path.ts` and its consumers (proxy, `/signin`, `/register`): DECISION-116 item 5 is independent of approvals and **stays**. Do not touch.
- `getEmailsForFeature()` (still used by `/api/members/reimbursements`).

### R4. Navigation and proxy (CONFIRM, with a sequencing note)

- Remove the "Approvals" entry from `ADMIN_NAVIGATION` (`permissions.ts`). Proxy rules derive from the nav (DECISION-082), so the `/admin/ledger/approvals` rule disappears with it: **no hand edit in `proxy.ts`**, and none may be added. The Reimbursements nav entry's `requiredFeature` array still lists `LEDGER_APPROVE`; leave it (board members keep that read access; Phase 1 listed it as a remaining consumer) and verify `permissions.test.ts` and `email-queue-gate-parity.test.ts` still pass on the new nav shape.
- Old links: add two 307 entries (`permanent: false`) in `next.config.ts` `redirects()` for `/admin/ledger/approvals` and `/admin/ledger/approvals/:path*` to `/admin/ledger`. Next applies redirects before the proxy, so a stale emailed link lands on a working page rather than a proxy bounce or a 404. (Any `?txn=` query is harmless on the destination; Phase 3 confirms in a dev check.) `admin-page-feature-gates.test.ts` is unaffected by deleting the page; the destination `/admin/ledger` already has its own gate.
- `FEATURES.LEDGER_APPROVE` stays bound exactly as today (`admin`, `board_member`; never `treasurer`); only its description string and the stale comment at `permissions.ts:70` change to say "budgets" only. No migration, no binding change.

### R5. Schema and data: nothing leaves `schema.ts`; `pending` stays legal; no write path produces it (CONFIRM, hard constraint)

- `src/lib/db/schema.ts` is **not edited**. `ledgerTxnCosigns`, `approved_by_user_id`, `approved_at`, `rejected_by_user_id`, `rejected_at`, `board_minute`, the `rejected` and `pending` status values and every existing row stay. `drizzle-kit push --force` drops whatever `schema.ts` omits, so a "tidy-up" deletion of `ledgerTxnCosigns` would silently destroy the co-sign history on the next deploy; `ledger-approval-schema.test.ts` (or an equivalent assertion Phase 3 names) should pin that the table and decision columns remain defined. Dropping them is a separate, board-visible decision under B-159.
- **No migration at all** in this change (stronger than "no destructive migration"): `disbApprovalThresholdCents` keeps its column and API name; labels only. A Vercel instant rollback therefore restores the old Approvals page against an unchanged schema, which is the whole straggler plan (Phase 1 Q1).
- **No write path produces `pending`:** delete the `derivedStatus` threshold derivation in the transactions route (expense and Transfer branches) and the `status = totalCents > thresholdCents ? "pending" : "posted"` line in `ledger-sweep-batch.ts` (~455); all three insert `posted`. A client-supplied `status` was already ignored and stays so.
- **Read paths for `pending` stay** so a leftover (or a rollback straggler) is visible and excluded from posted balances exactly as today: the register's pending badge and `pendingExpenseCents` in `ledger-queries.ts` (~3090), `ledger-budget-context-queries.ts`, `getSweepCandidates`'s `inPendingBatch` (sweep sources stay claimed). Reword the register's pending tooltip (`[fundSlug]/page.tsx` ~608: "pending approval" promises an action that no longer exists) to a neutral "Pending: recorded before approvals were retired".
- `voidSweepBatch` keeps refusing a pending batch (`pending_use_reject`), but the code name and message must stop pointing at a Reject action that is gone; Phase 3 renames the code and copy (e.g. "decided before approvals were retired; roll back or ask the board") and the builder's mapping with it. A stranded pending row on the new deploy is a rollback-and-retry, never hand SQL (Workflow Rule 10).
- **No `approved_at` stamp on new rows** (CONFIRM Phase 1): it would write a false "a human approved this" claim into a column other code reads as a lock and as a decision. The unconditional `approvedAt` guards on PATCH/DELETE/split/move (DECISION-099 item 4, 106, 114) stay exactly as they are. Consequence accepted by Phase 1 and restated for the user: large payments are now editable/deletable by a recorder until reconciled, because they no longer carry the stamp.

### R6. Itemized sweep batch: what is removed vs kept in `ledger-sweep-batch.ts` (CONFIRM, with the one real trap)

- **Remove:** the `pending` status derivation (~455), the `outcome.response.status === "pending"` notify block (~787), the `notifyPendingApprovers` import, and the `"pending"` member of the create-response status (`SweepBatchResponse`/builder states).
- **Replace** the notify block with the one entry point from R1, `kind: "sweep_batch"`, after the transaction commits; it carries the count, total, sweep date and fund names only.
- **Keep:** `classifyDecisionGroup` + `lockDecisionGroup` in `voidSweepBatch` (the lock is the race-safe way to take the leg and its copies in id order; the void path needs it independent of approvals), the approved/reconciled/matched/receipted/prior-year/filed refusals, the `approved` void block (existing approved batches stay immutable), and the `inPendingBatch` candidate read.
- **Trap:** `ledger-sweep-consolidation.test.ts` pins both `await notifyPendingApprovers(` in the batch module and a "no decision column and no second approval path" scan whose premise is "batches post through `decideTransaction`". Both tests must be rewritten to the new truth (batch module imports the one notice entry point; nothing in `src/` writes `approvedAt`/`rejectedAt`/`approvedByUserId`/`rejectedByUserId` except the budget-approval and reimbursement paths already stamping). Do not delete the scan: replace it, so "no second decision path" now reads "no decision write path exists at all outside reimbursement stamping".
- The batch's response contract change is a **client-safe carrier** change (`ledger-sweep.ts`): the builder/dialog branch on it, so the removed `pending` member must break `tsc` in every consumer, not be left as dead UI state.

### R7. Deny-by-default email in non-production (CONFIRM)

`board@` is a club distribution list: `sendEmail()` refuses it outside production even if allowlisted, queues the row as `blocked_non_production`, and still returns `success`. This feature adds **no guard of its own**, never adds `board@` to `EMAIL_DEV_ALLOWLIST`, and no test may send a real message. Unit tests mock `sendEmail`; QA/e2e assert the `email_queue` row (recipient `board@westervillelions.org`, status `blocked_non_production`, subject, escaped body containing an escaped `<script>` payee, no memo/payee in the subject) and never a real send. The old approver-email e2e assertions are rewritten to this. Queued bodies are credentials-adjacent only for reset links; this body has none, but `redactQueuedEmailHtml()` still runs on the page and needs no change.

### R8. Dependencies

None. `sendEmail`, `escapeHtml`, `getFromEmail`, `getAppUrl`, `BOARD_EMAIL`, `FundLabels` already exist.

## Placement

- Directory placement: `src/lib/ledger-large-payment-notice.ts` (new, server-only; sibling of the other `ledger-*.ts` domain modules, matching existing flat `src/lib` convention, no new directory); body builder in `src/lib/email-compose.ts`; no new components; no new routes.
- Server vs Client split: no new `'use client'` file. The only client edits are removals and copy (`transaction-form.tsx` toast, `sweep-batch-builder.tsx`/`sweep-builder-logic.ts` result states, `ledger-settings-form.tsx` label). The request/response type change travels through the client-safe carriers (`ledger-sweep.ts`; any new `boardNotice` type in a pure module with no DB import).
- Dependencies: none new.

## Invariants Touched

- **Deny-by-default outbound email** (CLAUDE.md): respected by routing through `sendEmail()` to a distribution address (blocked outside production). Not weakened.
- **Durable-claim exception:** not triggered, because nothing records a send. Must stay that way (R1).
- **Schema is the source of truth / migrations re-run every deploy:** respected by touching neither; the safest possible posture for rollback (R5).
- **Admin-area protection is derived from the nav (DECISION-082):** respected; the rule goes away with the nav entry, and the redirect precedes the proxy (R4).
- **Permissions are the only gating mechanism / no personal data in the repo:** no new key; no address in code beyond the existing club-domain `BOARD_EMAIL` constant; payee/memo reach only an email body, escaped, never a subject.
- **Approval controls removed (a documented governance change, not a quiet violation):** requires the CLAUDE.md edits Phase 1 listed (replace the *Disbursement approvals* bullet, fix the admin directory list, and the Treasurer baseline sentence: Board-group membership is still needed for `admin.dashboard` and budget approval but no longer for disbursements).
- **The `approvedAt` unconditional guards (DECISION-099/106/114):** untouched.

## Supersession (DECISION-130 below; tech-lead files it)

- **DECISION-117** (co-sign): superseded in full (the table stays; the surface and writer go).
- **DECISION-116**: items 1, 3 and 4 superseded (derived board-decision discriminator, the one decision helper, approver-only visibility). Items 2 (rejections' own columns: the data stays) and **5 (`safeCallbackPath`) remain in force**. Mark the header "Partially superseded by DECISION-130; item 5 in force".
- **DECISION-058**: the over-threshold *approval gate* on expenses and Transfer/Sweep pairs, and the approve/reject pair-awareness, are superseded; the directional allow-list (`checkTransferDirection`) and the board-minute-on-Sweep creation citation are untouched.
- **DECISION-126** (itemized sweep): item 3 ("one decision write path, generalized") and the over-threshold-waits-for-approval clause are superseded; item 10 (rejected batches' copies) survives only for historical rows. Items 1, 2, 4, 5-9 stand.
- **DECISION-106** (reimbursements, no board step) is **extended, not superseded**: a paid reimbursement over the threshold now also notifies the board.
- Not superseded, relied on: DECISION-082, 099 item 4, 102/103, 114.

## Draft DECISION text (placeholder id; the orchestrator reserves the number, the next free id observed is 130; tech-lead files it)

> ## DECISION-130: A large payment notifies the board by email instead of waiting for approval; the approval and co-sign surfaces are removed and their data kept
>
> **Status:** Proposed
> **Date:** 2026-11-21
> **Design:** `docs/work-log/2026-11-21-large-payment-notification.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead).
> **Supersedes:** DECISION-117 (in full); DECISION-116 items 1, 3, 4 (item 5, `safeCallbackPath`, stays); DECISION-058's over-threshold approval gate and approve/reject pair rule; DECISION-126 item 3 and its over-threshold-waits clause. **Extends:** DECISION-106 (a paid reimbursement over the threshold also notifies). **Relies on:** DECISION-082, 099 item 4, 102/103, 114.
>
> **Context:** The board's rule since DECISION-058 was that an expense, Transfer or Sweep over `disbApprovalThresholdCents` sat `pending` until one `ledger.approve` holder posted it, with later co-signs (117) and an itemized-sweep decision group (126). On 2026-11-21 the user asked to drop the approval requirement and instead send a notification to `board@westervillelions.org` when a large payment is made. Answers: expenses, transfers and sweeps all stop going pending; the Approvals page and nav entry go now; recipient is `board@` only. [Board minute / motion reference: <user to supply, or "none; the user's decision">.] Reimbursements already post with no board step (DECISION-106).
>
> **Decision:**
> 1. **No payment waits.** Every expense, Transfer/Sweep pair and itemized sweep batch inserts `posted`; no code path produces `pending`. `pending` remains a legal status that existing rows may hold and the register still renders and excludes from posted balances.
> 2. **One notice.** `ledger-large-payment-notice.ts` is the only code that decides and sends it: when the amount is strictly greater than `disbApprovalThresholdCents` (0 notifies on all), after the write commits, one `sendEmail()` to the `BOARD_EMAIL` constant, never to an address from input. Sites: expense, Transfer/Sweep pair (one message), itemized sweep batch (count and totals only; no donor, party or memo), paid reimbursement. Out of scope: expense created from a bank line, split children, dues, and amount edits after posting.
> 3. **Best effort, isolated, visible.** The notifier never throws and logs with `console.error`; it returns `not_needed | queued | failed` so the recorder's toast can say so. Nothing records that a notice was sent, so this is not a durable-claim path (DECISION-102/103).
> 4. **Escaped, header-safe.** Body built in `email-compose.ts`; every free-text field escaped by the one `escapeHtml`; subject is the amount only. The batch variant has no party or memo in its type. Wording: "recorded", "no approval is needed", "queued", never "approved" or "delivered".
> 5. **Surfaces removed, data kept.** Removed: the Approvals page, approve/reject/cosign routes and libraries, the board-decision predicates, the dashboard pending badge, nav entry (the proxy rule goes with it, DECISION-082) and the approver email. Kept: `ledgerTxnCosigns` and every decision column in `schema.ts` (a push would drop them otherwise), `lockDecisionGroup()` for void, `displayDeciderName`, `classifyDecisionGroup`, `BOARD_MINUTE_MAX_LEN`, `ledger.approve` (budget approve/unlock), `safeCallbackPath()`. No migration; `disbApprovalThresholdCents` keeps its name and is relabelled "Large payment notice threshold". `/admin/ledger/approvals[...]` is a 307 to `/admin/ledger`.
> 6. **New rows carry no `approved_at`.** The stamp means a human approved; the unconditional `approvedAt` guards are unchanged, so existing approved rows stay locked and new large payments are recorder-editable until reconciled.
> 7. **Deploy gate.** Leftover `pending` rows are decided in the current app before the push (a non-recorder `ledger.approve` holder; count must be 0); a straggler after deploy is handled by instant rollback, which is safe because no migration ships.
>
> **Rationale:** The control is replaced by a trace, as the user chose; the cheapest honest way is to stop writing `pending` and send one escaped message, and the cheapest safe removal is to delete write paths and surfaces while leaving the schema alone so rollback and history survive. Keeping the helpers other code still imports (void's lock, the group classifier, the minute length, the callback guard) avoids breaking unrelated paths.
>
> **Consequences:** A recorder can post any amount, including to themselves, with only an email as a trace (self-decision refusal is gone). Payments just under the threshold never notify. There is no reader for past board decisions (follow-up: a read-only history on the compliance page, B-132 style; dropping the table/columns stays B-159). Board members removed from the `board@` Google Group stop receiving notices.
>
> **Impact:** new `ledger-large-payment-notice.ts`; `email-compose.ts` builder replaced; `transactions/route.ts`, `ledger-sweep-batch.ts`, `reimbursements/[id]/route.ts`, `ledger-sweep.ts` carrier, settings route/form/guide, `permissions.ts` (nav entry, `LEDGER_APPROVE` description), `next.config.ts` (307), `[fundSlug]/page.tsx` tooltip, `ledger-dashboard`/`ledger-entity-detail`; deletions per the work-log R3; CLAUDE.md edits per Phase 1 Q4; release notes.

## Notes for Phase 3 (must honor)

1. **No migration, no `schema.ts` edit.** If you believe one is needed, return to Phase 2.
2. Run the consumer grep before deleting each file; the `*approv*` glob is a trap (budget approvals live in the same names). The delete list above is the architect's expectation, not a substitute for the grep.
3. Tests to write or rewrite: threshold boundary (`=` does not, `+1` does, 0 notifies), one email per pair, batch body has no donor/payee/memo, escaped `<script>` payee/memo, subject has no free text, `board@` from the constant (a source scan: no other recipient), failure returns `failed` and logs, the write is not rolled back by a send failure, no write path produces `pending` (source scan on the three insert sites), schema still defines `ledgerTxnCosigns` and the decision columns, removed routes are gone, 307 redirect pinned, the rewritten sweep-consolidation scans (R6).
4. **Sequencing for the deploy:** pre-push `pending` count must be 0 (orchestrator reads, read-only; the board decides the leftover row; user-approved push); re-read after deploy; if non-zero, rollback.
5. Migration numbers are not relevant (none proposed); latest on disk is 0117, and none should be claimed.
6. Optional follow-ups to file (not this change): history reader for past decisions; notify on delete/amount-change of a notified payment (default no); bank-line expense notice if the user wants it; B-159 table drop.

---

# Phase 3 — Technical Design (tech-lead)

**Owner:** tech-lead · **Date:** 2026-11-21 · **Status:** complete · **Reserved ID used:** DECISION-130 (filed `Status: Proposed` at the top of `docs/decisions.md`; promote to `Resolved` at Phase 6 after re-reading each factual sentence against QA's "Established" list)

## Rulings that differ from Phase 1/2 (read first)

The scope defaults the orchestrator confirmed stand (reimbursement payments over the threshold notify `board@`; bank-line expenses, split children and post-hoc amount edits do not). The consumer grep found these differences from the Phase 1/2 text:

1. **`reject-dialog.tsx` is TRIMMED, not deleted (differs from R3's delete list).** The file exports two components: `RejectTransactionDialog` (approvals only, goes) and `RejectReimbursementDialog`, which the live `/admin/ledger/reimbursements` page imports (`reimbursements/page.tsx:15`). Delete `RejectTransactionDialog` and its imports of `approval-dialog-context` / `approval-dialog-logic` / `ApprovalKind`; keep the file name and `RejectReimbursementDialog` untouched (it uses none of that vocabulary). `transaction-actions.test.tsx` scans `reject-dialog.tsx` and `approve-dialog.tsx` for native dialogs: drop `approve-dialog.tsx` from its list, keep `reject-dialog.tsx`.
2. **One definition of the threshold comparison, but not only inside the notifier (refines R1).** `exceedsNoticeThreshold(amountCents, thresholdCents)` (strictly greater; 0 notifies on everything) lives once in the client-safe carrier `src/lib/ledger-board-notice.ts`. The notifier calls it, and the sweep **preview** calls it to fill `willNotifyBoard`, so the builder's "the board will be emailed" line cannot disagree with what create does. Callers still never write the `>` themselves; a source scan pins that.
3. **The notifier takes ids and resolves names itself (refines R1/R2).** Input carries `fundId` (or `sourceFundId` + `destFundId`) and `recordedByUserId`; inside its `try` it makes one read of `ledger_funds` (stored `name`, `slug`), `ledger_entities.slug` and `users.name`. Callers fetch nothing extra, fund names come from the stored `ledger_funds.name` (never the literals "Activity" or "Public Funds"; `fund-name-literal-scan.test.ts` stays green), and the register link can carry `?entity=<slug>` (without it the register opens the first entity, so a Foundation fund link would land on the wrong book). A failed lookup returns `failed` and logs; it never sends a body with guessed names.
4. **Response contracts (sharpens R6).** The transactions route 201 bodies drop `status` (always posted; nothing may read it) and gain `boardNotice`. The sweep **preview** drops `status` for `willNotifyBoard: boolean` (keeps `thresholdCents`); the sweep **create** response drops `status` for `boardNotice`. `SweepCopyContext.status` and `SweepCopyValues.status` narrow to the literal `"posted"`; `SweepBatchState` keeps `"pending"` (read-only legacy rows). Every consumer of a removed member breaks `tsc`, which is the intent.
5. **`pending` read paths are reworded, not removed (extends R5).** Besides the register badge and `pendingExpenseCents`: the lock-table `pending` label and next step (`ledger-transaction-lock.ts`), the guardrail "Disbursements pending board approval" (`ledger.ts` ~1186, fed by `pendingDisbursements`), the reports line "Encumbered (pending approval)", the sweep chip qualifier, and `sweepBatchNextStep("pending")`. All point at no action that exists. A leftover row therefore stays visible in four places and tells the user to contact the site administrator, never to use a removed screen.
6. **The dashboard pending badge and `getPendingApprovals()` go; `PendingApprovalRow` goes with it.** The grep shows `getPendingApprovals`/`PendingApprovalRow` consumed only by `/admin/ledger/page.tsx`, `ledger-entity-detail.tsx` and the deleted Approvals page. Delete both from `ledger-queries.ts` and their two `describe` blocks in `ledger-queries.test.ts`. `LedgerDashboard`/`AuditItemsPanel`/`LedgerEntityDetail` lose `canApprove` and `pendingCount`/`pendingTxns` props (budgeting pages keep their own `canApprove`).
7. **Void-block code renamed `pending_use_reject` to `pending_legacy`** (architect asked Phase 3 to name it). Copy: message "This batch was left pending before approvals were retired." next step "It cannot be voided here. Ask the site administrator to resolve it." The code is part of the client-safe `SweepVoidBlock` union, so the dialog logic, void route header and tests break `tsc` until renamed.
8. **E2E approved-batch fixtures must be stamped by the spec.** No route can approve a batch any more, so the specs that still need an approved (locked) batch seed it by posting a batch and stamping `approved_at`/`board_minute` on the leg through the spec's own `db` handle (dev database, `QATEST` rows, the existing cleanup pattern).
9. **Failure visibility is two surfaces, not one (extends Phase 1 Q2a).** A `failed` notice shows a long-lived `toast.warning` and, on the sweep builder's result card (which stays on screen), a persistent amber note with `role="alert"`. The pay-reimbursement dialog closes on success, so it gets the warning toast only.
10. **No migration, no `schema.ts` edit, no `package.json`/release-note version in this design** (confirmed; the next migration number 0118 is not claimed). The release-notes draft below carries no version number (design-writing rule c).

## Summary

Large payments stop waiting for board approval and instead email the board once. Every expense, Transfer pair and itemized sweep batch inserts `posted`; after the write commits, one shared notifier decides (`amount > disbApprovalThresholdCents`, 0 notifies all) and sends one escaped message to the `BOARD_EMAIL` constant through `sendEmail()`, returning `not_needed | queued | failed`, which the route puts in a non-persistent `boardNotice` field so the recorder's UI can say so. A paid reimbursement over the threshold notifies the same way. The Approvals page, approve/reject/co-sign routes, their libraries, the dashboard badge and the nav entry are removed; `/admin/ledger/approvals[...]` becomes a 307 to `/admin/ledger`. No schema or data is touched, so an instant rollback restores the old screens against the same tables.

## Permissions

- **No new key and no binding change; no migration.** `ledger.approve` stays bound to `admin` + `board_member` (never `treasurer`) and keeps its live consumers: budget approve/unlock routes and pages, the reimbursements nav entry's `requiredFeature` array, the reimbursements and guide pages, the sweep-batch detail GET.
- `FEATURES.LEDGER_APPROVE` description (`permissions.ts:237`) becomes "Approve or unlock budgets"; the comment at `permissions.ts:70` is rewritten the same way ("no longer gates disbursements or reimbursements").
- The "Approvals" nav entry is deleted from `ADMIN_NAVIGATION` (`permissions.ts:430-436`). No hand edit in `proxy.ts` (derived, DECISION-082).
- Recording stays on `ledger.record` / `ledger.manage` tiers unchanged. The notice threshold is edited under `ledger.manage` through the existing settings route, which must keep accepting no recipient field.

## API Contract

**Carrier (client-safe, no DB import): `src/lib/ledger-board-notice.ts` (new).** Exports:
- `type BoardNoticeResult = "not_needed" | "queued" | "failed"`
- `exceedsNoticeThreshold(amountCents: number, thresholdCents: number): boolean` (the only `>`)
- `formatCentsUsd(cents: number): string` (`$1,234.56`, from integer cents; used by the subject and body; replaces the four `toFixed(2)` copies)
- `boardNoticeToast(result: BoardNoticeResult): { level: "none" | "info" | "warning"; text: string | null }` (the one copy table: `queued` -> "The board has been emailed about this large payment."; `failed` -> "Recorded, but the board notice could not be queued. Please tell the board about this payment directly."; `not_needed` -> none). `queued` never says "delivered"; none of the strings says "approved".

**Notifier (server-only): `src/lib/ledger-large-payment-notice.ts` (new).**
```ts
export type LargePaymentNoticeInput =
  | { kind: "expense"; fundId: string; amountCents: number; txnDate: string; party: string | null; memo: string | null }
  | { kind: "reimbursement"; fundId: string; amountCents: number; txnDate: string; party: string; memo: string | null }
  | { kind: "transfer"; sourceFundId: string; destFundId: string; amountCents: number; txnDate: string; memo: string | null }
  | { kind: "sweep_batch"; sourceFundId: string; destFundId: string; totalCents: number; count: number; sweepDate: string }; // no party, memo or donor key exists in the type
export async function notifyBoardOfLargePayment(
  input: LargePaymentNoticeInput,
  ctx: { thresholdCents: number; recordedByUserId: string },
): Promise<BoardNoticeResult>;
```
Behaviour: `exceedsNoticeThreshold(amount, ctx.thresholdCents)` false returns `not_needed` before any I/O. Otherwise, inside one `try`: one read for fund names/slugs/entity slug/recorder name; `buildLargePaymentNoticeHtml()`; `await sendEmail({ to: BOARD_EMAIL, from: getFromEmail(), subject: buildLargePaymentSubject(amountCents), html })` (no cc, no bcc, no replyTo, not `sendBulkMemberEmail`). `queued` iff `sendEmail` returned `success`; a `success: false` result, a throw, or a lookup failure returns `failed` after `console.error("[Ledger email] Large payment notice failed:", error)`. **It never throws.** Called only after the write has committed, never inside `db.transaction`, always awaited (the sweep create route has `maxDuration = 60`; the consolidation scan forbids `after(`). **Not a durable claim:** nothing records "notified" (no column, flag, or history row), so DECISION-102/103 do not apply; adding one would trigger the durable-claim exception and `sendEmailForDurableClaim()`.

**Body builder (in `src/lib/email-compose.ts`, replacing `buildPendingApprovalEmailHtml` and `buildApprovalReviewUrl`):**
- `buildLargePaymentSubject(amountCents: number): string` returns `Large payment recorded - ${formatCentsUsd(amountCents)}`. Its signature takes only cents, so no free text can reach a header.
- `buildLargePaymentRegisterUrl(entitySlug: string, fundSlug: string): string` returns `${getAppUrl()}/admin/ledger/${encodeURIComponent(fundSlug)}?entity=${encodeURIComponent(entitySlug)}`. Not HTML-escaped in the `href` (escaping `&` would corrupt it; both parts are slugs, encoded).
- `buildLargePaymentNoticeHtml(input)`: discriminated on `kind` exactly as the notifier input but with names resolved (`fundName`, `sourceFundName`, `destFundName`, `recordedBy: string | null`, `registerUrl`). **Every free-text field goes through the one `escapeHtml`:** `party`, `memo`, every fund name, `recordedBy`. Amount and date are not escaped (generated from integer cents and a validated `YYYY-MM-DD`).
- Body shape (all kinds): lead sentence ("A payment of $X was recorded on <date>." / "A transfer of ..." / "A sweep of N gifts totalling $X to <dest fund> was recorded on <sweep date>."); list: Amount, Date, Payee (expense and reimbursement only, and only when non-empty), Memo (not on `sweep_batch`, only when non-empty), From fund / To fund (transfer and sweep) or Fund (others), Recorded by (`displayDeciderName()`; null renders the fixed phrase "a Ledger user", never an email); then the fixed sentences **"Recorded and posted. No approval is needed."** and "If this looks wrong, contact the treasurer."; then one link "View the register" to `registerUrl` (source fund for transfer/sweep). Words: "recorded", "posted", "emailed"; never "approved" or "delivered". The `sweep_batch` member has no `party`/`memo` property, so a donor or memo leak is a compile error.

**Routes (response shapes):**
- `POST /api/admin/ledger/transactions` expense: 201 `{ id, derivedFiscalYear, boardNotice: BoardNoticeResult }` (no `status`). The insert writes `status: "posted"`; the `derivedStatus` derivation and the `notifyPendingApprovers` block are deleted. After the insert: `const boardNotice = await notifyBoardOfLargePayment({ kind: "expense", fundId, amountCents, txnDate, party, memo }, { thresholdCents: settings.disbApprovalThresholdCents, recordedByUserId: session.user.id })`.
- Same route, Transfer branch (`handleTransfer`): both legs insert `posted` in the existing transaction; one notifier call after it returns (`kind: "transfer"`, one message for the pair); 201 `{ id?, transferGroupId, derivedFiscalYear, boardNotice }`. A client-supplied `status` is still ignored (there is nothing to supply).
- `POST /api/admin/ledger/reimbursements/[id]` (pay action): after `db.transaction` commits and before/after the member email (order: notifier first, so a slow member email cannot delay it), `notifyBoardOfLargePayment({ kind: "reimbursement", fundId, amountCents: reimb.amountCents, txnDate: paymentDate, party: "<first> <last>", memo: note ?? reimb.description }, { thresholdCents, recordedByUserId: session.user.id })`; 200 `{ id, ledgerTransactionId, boardNotice }`. This route adds one `getSettings()` read (after the commit, so a settings failure cannot fail the pay; wrap it in the same isolation: on failure the result is `failed`) and its `fund` select gains nothing (the notifier reads names by `fundId`). Reject and the 409 paths never call it. Update the stale comment at ~430 ("bypasses disbApprovalThresholdCents") to say posted rows never wait and the notice is sent after commit.
- Sweep: `ledger-sweep-batch.ts` `status` derivation (~455) deleted; the preview sets `willNotifyBoard = exceedsNoticeThreshold(totalCents, thresholdCents)`; `postSweepBatch` replaces the `status === "pending"` notify block (~787) with `await notifyBoardOfLargePayment({ kind: "sweep_batch", sourceFundId: funds.source.id, destFundId: funds.dest.id, totalCents, count, sweepDate }, { thresholdCents, recordedByUserId: actor.userId })` after the transaction commits and only when `outcome.ok`; the response gains `boardNotice`. `thresholdCents` comes from the `getSettings()` the module already reads.
- **Removed (must 404):** `POST .../transactions/[id]/approve`, `.../reject`, `.../cosign` (delete the files; no 410 stub). `GET/PATCH /api/admin/ledger/settings` keeps its allow-list of keys (`disbApprovalThresholdCents` etc.) and accepts no recipient.
- **Redirect (`next.config.ts` `redirects()`):** two entries, both `permanent: false` (307; browsers cache a 308 indefinitely, the `/whitecane` lesson): `/admin/ledger/approvals` and `/admin/ledger/approvals/:path*` to `/admin/ledger`. Next applies redirects before the proxy (measured at Phase 5 live check L1). An emailed `?txn=` query is harmless on the destination. (Corrected after Phase 5: Next keeps the query string, so the destination is `/admin/ledger?txn=x`; DECISION-130 says so.)

## Data Model

No schema changes required. No migration. `src/lib/db/schema.ts` is **not edited**: `ledgerTxnCosigns`, `approved_by_user_id`, `approved_at`, `rejected_by_user_id`, `rejected_at`, `board_minute`, the `pending` and `rejected` status values and `disbApprovalThresholdCents` all stay (`drizzle-kit push --force` drops whatever `schema.ts` omits, so a tidy-up deletion would destroy the co-sign history on the next deploy). `ledger-approval-schema.test.ts` is **kept unchanged** (it pins migrations 0111/0112 and constraint names and already imports `ledgerTxnCosigns`); add one test there asserting `ledgerTxnCosigns` and the five decision columns on `ledgerTransactions` remain defined in `schema.ts`.

## Component / Page Plan

No new pages, routes or components.

### Files created
- `src/lib/ledger-board-notice.ts` (carrier above) and `ledger-board-notice.test.ts`
- `src/lib/ledger-large-payment-notice.ts` and `ledger-large-payment-notice.test.ts`
- `src/lib/legacy-approvals-removal.test.ts` (redirect pin, removed paths gone)
- `e2e/ledger-large-payment-notice.spec.ts`

### Files deleted (each confirmed by consumer grep; `*approv*` is a trap, budget approvals share names)
- Page: `src/app/(dashboard)/admin/ledger/approvals/page.tsx` (and the directory)
- Routes + tests: `src/app/api/admin/ledger/transactions/[id]/{approve,reject,cosign}/route.ts` and `route.test.ts` (six files; directories removed)
- Libs + tests: `ledger-approval-decision(.test).ts`, `ledger-cosign(.test).ts`, `ledger-approval-queries(.test).ts`, `ledger-approval-notify(.test).ts`
- Components + tests: `approval-actions(.test).tsx`, `approval-banner(.test).tsx`, `approval-card.tsx`, `approval-dialog-context.tsx`, `approval-dialog-logic(.test).ts`, `approval-fund-label(.test).tsx`, `approval-highlight.ts`, `approval-history(.test).tsx`, `approval-tabs.tsx`, `approve-dialog.tsx`, `cosign-dialog.tsx` (all under `src/components/admin/ledger/`)
- E2E: `e2e/ledger-approvals-cosign.spec.ts`, `-history.spec.ts`, `-mobile.spec.ts`

### Files trimmed (kept, not deleted)
- `src/components/admin/ledger/reject-dialog.tsx`: remove `RejectTransactionDialog` and approval-only imports; keep `RejectReimbursementDialog`.
- `src/lib/ledger-approval.ts` (604 lines): **keep** `BOARD_MINUTE_MAX_LEN` (scan forbids a second definition), `classifyDecisionGroup` + `DecisionGroup*` types, `displayDeciderName`. **Delete** everything else (`ApprovalDecision/Kind`, `RECENT_DECISIONS_LIMIT`, conflict/cosign/tab/banner/describe/format vocabulary, `isDecideTheBatch`, `formatApprovalDollars`, `describePendingCount`). Rewrite the header comment (it describes dialogs that no longer exist). Not renamed. `ledger-approval.test.ts` keeps the `displayDeciderName`, `BOARD_MINUTE_MAX_LEN` and `classifyDecisionGroup` describes and loses the rest (includes the scan in that file that walks the tree: read it before cutting).
- `src/lib/ledger-board-decision.ts`: delete `boardApprovalPredicate`, `boardDecisionPredicate`, `postedBoardHalf` and the now-unused imports (`paidReimbursementExists`, `isNotNull`, `and`); keep `lockDecisionGroup` and `GroupLockMode` unchanged (the `"share"` mode loses its only caller but removing it is churn; accepted). Rewrite the header ("one lock helper for decisions" now serves void of a sweep batch). `ledger-board-decision.test.ts` keeps the `lockDecisionGroup` and "no lockDecisionPair remains" describes; drops the predicate, single-definition and R9 co-sign/queries scans.
- `src/lib/ledger-queries.ts`: delete `getPendingApprovals` + `PendingApprovalRow` (~3631-3760); drop imports left unused (`notSweepCopy` etc.; `tsc`/`eslint` will say). Keep `getEmailsForFeature` (members reimbursements route uses it), `getSettings` and the default `disbApprovalThresholdCents: 25_000`. `pendingExpenseCents` (~3090) and `pendingDisbursements` (~3162) stay.

### Files modified
- **Server/lib:** `src/lib/email-compose.ts` (replace two builders; fix the stale `/admin/ledger/approvals` example in the `getAppUrl` comment), `src/lib/ledger-sweep.ts` (carrier types, `SweepVoidBlock`, void copy, `sweepBatchNextStep`, chip qualifier, header comments), `src/lib/ledger-sweep-batch.ts` (status derivation, notify block, imports, header comment line 21-22, `pending_legacy` at ~911), `src/lib/ledger-transaction-lock.ts` (pending label/next step; sweep-leg sentence at ~121), `src/lib/ledger.ts` (guardrail ~1186), `src/lib/permissions.ts`, `src/app/api/admin/ledger/transactions/route.ts`, `src/app/api/admin/ledger/reimbursements/[id]/route.ts`, `src/app/api/admin/ledger/sweep-batches/[legId]/void/route.ts` (header comment), `src/app/api/admin/ledger/settings/route.ts` (header comment: "gates approval" becomes "decides which payments email the board"), `next.config.ts`.
- **Client/pages (ux step):** `transaction-form.tsx`, `pay-reimbursement-dialog.tsx`, `sweep-batch-builder.tsx`, `sweep-builder-logic.ts`, `sweep-batch-dialog.tsx`, `sweep-batch-dialog-logic.ts`, `ledger-entity-detail.tsx`, `ledger-dashboard.tsx`, `audit-items-panel.tsx`, `ledger-settings-form.tsx`, `src/app/(dashboard)/admin/ledger/page.tsx`, `.../[fundSlug]/page.tsx`, `.../sweep/page.tsx`, `.../settings/page.tsx`, `.../reports/page.tsx`, and the guide (`settings-section.tsx`, `reimbursements-section.tsx`, `itemized-sweep-section.tsx`, `books-register-section.tsx`, `guardrails-section.tsx`, `guide/page.tsx` TOC label).
- **Docs:** `CLAUDE.md`, `docs/decisions.md` (DECISION-130 filed now by tech-lead), release notes (at ship, unversioned draft below).

### Client copy (exact)
- **Settings form** (`ledger-settings-form.tsx`): label "Large payment notice threshold (dollars)"; help: "The board is emailed whenever a payment of more than this amount is recorded. Nothing waits for approval. Set to 0 to email the board about every payment." The error text and the `disb-threshold` id stay. `settings/page.tsx` ~102 note: "The large payment notice threshold and reserve warning threshold ..." (second sentence unchanged). The field and API name stay `disbApprovalThresholdCents`.
- **Treasury guide, `settings-section.tsx` ("above"):** list item "**Large payment notice threshold** — the board@ group is emailed when a payment of more than this amount is recorded. Nothing waits for approval." and the definition-list label `<dt>` the same name. This fixes the old "at or above" copy bug: the code has always been strictly greater.
- **Guide, `reimbursements-section.tsx`:** title "Reimbursements" (TOC label in `guide/page.tsx:37` "Reimbursements & Approvals" becomes "Reimbursements"; keep `id: "reimbursements"`); delete the Approvals-queue paragraphs, the "Recently decided" paragraph, the stricter-gate note and the "Open Approvals" link; add: "A reimbursement you mark paid for more than the large payment notice threshold also emails the board@ group once."
- **Guide, `itemized-sweep-section.tsx`:** the "Board approval" subsection (lines 60-80) becomes "Board notice": "A sweep posts at once. If its total is more than the large payment notice threshold (see Ledger settings), the board@ group is emailed a short summary: the number of gifts, the total, the sweep date and the two funds. No donor, party or memo is included." Line 99 (approved batches cannot be voided) stays (existing approved batches remain locked); line 110 "A pending batch is not voided; reject it from Approvals" becomes "A batch left pending before approvals were retired cannot be voided here; ask the site administrator." Update the file header comment.
- **Guide, `books-register-section.tsx` lines 24-26:** "A transaction awaiting board approval ... is pending" becomes "Every entry posts as soon as it is recorded. An older entry left pending (recorded before approvals were retired) is excluded from posted balances until the site administrator resolves it." Lines 80/154/168/232 keep their facts (approved rows still exist and stay locked); re-read each and drop any "second approver" sentence that no longer applies.
- **Guide, `guardrails-section.tsx` lines 54-56:** title "Older pending disbursements"; what-to-do "Contact the site administrator; these amounts are excluded from posted balances." The matching live guardrail in `ledger.ts` ~1186 gets the same title and detail ("N disbursements are recorded as pending and excluded from posted balances. They predate the end of board approvals; contact the site administrator."). `treasury-guide-labels.test.tsx` and `ledger.test.ts` expectations change with it.
- **Register (`[fundSlug]/page.tsx`):** remove the "Approvals" header link (~310). Tooltip (~608) becomes "Not yet included in fund balance. Recorded as pending before approvals were retired." Keep the `Pending` badge (line 63).
- **Reports:** "Encumbered (pending approval)" becomes "Encumbered (pending)".
- **Lock table (`ledger-transaction-lock.ts` ~300):** label "Pending (older entry)"; next step "This entry was recorded before board approvals were retired and is not counted in balances. Ask the site administrator to resolve it." Line ~121 sentence becomes "The transfer entry of a sweep batch cannot be edited or deleted. Void the batch instead (a manager)."
- **`transaction-form.tsx` (~460):** drop the `data.status === "pending"` branch. On create: `toast.success("Transaction recorded${fyNote}.")`, then `const n = boardNoticeToast(data.boardNotice)`; `queued` appends a second `toast("…emailed…")` (info) and `failed` calls `toast.warning(text, { duration: 15000 })`. Transfers use the same form and path.
- **`pay-reimbursement-dialog.tsx` (~189):** success toast unchanged; then the same `boardNoticeToast` handling (warning duration 15000 on `failed`).
- **Sweep builder:** `links.approvals` prop removed (and from `sweep/page.tsx` ~111 and the test); the `created` toast is always "Sweep posted to the Foundation." plus the `boardNoticeToast` line; result card heading always "Sweep posted"; remove the pending sentence and the "Approvals" link; on `boardNotice === "failed"` render a persistent `role="alert"` amber note with the failed text. `sweep-builder-logic.ts`: `sweepTierLine` status line becomes `willNotifyBoard` ? "This sweep is more than the large payment notice threshold of $X, so it posts right away and the board is emailed." : "This sweep posts right away. It is within the notice threshold of $X, so no email is sent."; `UNKNOWN_OUTCOME_MESSAGE`/`UNCONFIRMED_MESSAGE` say "Check the registers" (drop "Approvals and"). The `inPendingBatch` notice (~478) is **kept** (a leftover pending batch still holds sources) but reworded: "N gifts are in a batch left pending before approvals were retired. Ask the site administrator." with no link. The ~445 sentence: "It posts right away. A manager can void it until a bank statement clears it."
- **`sweep-batch-dialog.tsx` (~108):** remove the "Open this batch on Approvals" link block. `sweep-batch-dialog-logic.ts` line 52: `pending_legacy`.
- **Entity detail / dashboard / audit panel:** remove the two "Approvals" links with their badge (`ledger-entity-detail.tsx` ~112, ~331), the pending item and `canApprove`/`pendingCount` props in `audit-items-panel.tsx`, the props in `ledger-dashboard.tsx`, and the `getPendingApprovals`/`canApprove` fetch in `page.tsx` (lines ~41, 67-69, 84-85, 114, 120, 138-140).

## Implementation Order

Specialist split, **api-developer then ux-developer**: there is a real contract (the carrier, response shapes, a client-safe `SweepVoidBlock` change) and a UI built on it, plus roughly 45 files deleted, which a single pass would do carelessly.

1. **Schema / migrations: none.** Confirm `git diff --stat` touches no `src/lib/db/schema.ts` and no `drizzle/migrations/*`. (If either appears, stop and return to Phase 2.)
2. **Permissions** (api-developer): delete the nav entry; update the `LEDGER_APPROVE` description and comment; no binding change.
3. **Server** (api-developer), in this order so each step compiles locally:
   a. New `ledger-board-notice.ts`, `buildLargePaymentSubject/RegisterUrl/NoticeHtml` in `email-compose.ts`, and `ledger-large-payment-notice.ts`, with their tests.
   b. Wire the four sites (expense, Transfer, reimbursement pay, sweep batch); delete the `pending` derivations; change the sweep carrier types; rename `pending_legacy`; reword the lib-level copy (lock table, guardrail, sweep chip/next-step).
   c. Delete the three routes, the Approvals page and every approvals-only lib/component/test (list above); trim `ledger-approval.ts`, `ledger-board-decision.ts`, `reject-dialog.tsx`; delete `getPendingApprovals`; add the 307s to `next.config.ts`; delete the three approvals e2e specs.
   d. Rewrite the tests named below. Run `pnpm exec tsc --noEmit` and `pnpm test`. **Expected, listed handoff state:** `tsc` errors only in the ux-step files named under "Client/pages"; any error elsewhere is the api-developer's to fix. Report the exact error list in the work-log.
4. **UI** (ux-developer): the client/pages list and the exact copy above; the `boardNotice` toasts; the sweep builder card; settings, guide and register copy; dashboard/entity-detail prop removals; update the component tests (`sweep-batch-builder.test.tsx`, `sweep-batch-dialog.test.tsx`, `transaction-actions.test.tsx`, `treasury-guide-labels.test.tsx`, a new settings-copy assertion). Gate: `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`, `pnpm build:only` green; no native dialogs; no `rounded-full` outside badges; mobile 360px legible for the settings form and the sweep result card.
5. **Email:** the notifier is step 3a; nothing else enqueues.
6. **Docs** (tech-lead, after Phase 5): `CLAUDE.md` edits below; DECISION-130 promoted at Phase 6; release notes via `/release-notes` at ship.
7. **E2E** (qa, Phase 5): rewrites and the new spec below. Run only the affected specs (serial, one worker; the full suite is about 12 minutes).

### Release step (the pre-push / post-push pending gate; no migration ships)
1. Orchestrator runs the Verify-First SQL (Phase 1) read-only, counts only, explicit `branchId`, immediately before the user-approved push: `pending_rows` must be **0**. If N > 0, a second `ledger.approve` holder (not the recorder) approves or rejects in the **current** Approvals page; re-run until 0. The leftover row's fate is the user's/board's call (open question 2).
2. Push only when the count is 0. Re-read the count right after the deploy is live.
3. If the count has risen: a straggler was created by the old deployment. **Instant Vercel rollback** (safe: no migration, no schema edit), decide the row in the restored Approvals page, then redeploy. Never hand SQL (Workflow Rule 10); never a "post leftovers" path (DECISION-116: no second write onto a pending row's decision columns).

## Tests

**Write (implementer, in Phase 4):**
- `ledger-board-notice.test.ts`: `exceedsNoticeThreshold` at `=` (false), `+1` (true), threshold 0 with 1 cent (true), integer cents only; `formatCentsUsd`; `boardNoticeToast` for all three results; no string contains "approved" or "delivered"; no `@/lib/db` import (source scan).
- `ledger-large-payment-notice.test.ts` (mocks `sendEmail` and the db read): `not_needed` makes no db read and no send; `queued` sends exactly once with `to === BOARD_EMAIL`, `from === getFromEmail()`, the exact subject, no cc/bcc/replyTo; `success: false` returns `failed`; a throw from `sendEmail` returns `failed`; a throw from the lookup returns `failed`; each failure calls `console.error` with the `[Ledger email]` prefix and never rethrows; a Transfer input produces exactly one send; a `sweep_batch` body carries count, total, date and both fund names and **none** of a rogue `party`/`memo` passed through a cast; a `<script>` payee, memo, fund name and recorder name come out escaped (`&lt;script&gt;`) and never raw; a recorder name that is blank or contains `@` renders the fixed phrase; the subject for a payee of `A\r\nBcc: x` is unchanged (free text cannot reach it). Source scan (comments stripped): the file references `BOARD_EMAIL` and no other recipient, no `sendBulkMemberEmail`, no `sendEmailForDurableClaim`, no `.insert(`/`.update(`/`.delete(`, contains `console.error`.
- `email-compose.test.ts` (rewrite): delete the `buildPendingApprovalEmailHtml` and `buildApprovalReviewUrl` cases; add `buildLargePaymentNoticeHtml` per `kind`, escaping, the register URL keeping `?entity=a&b` unescaped in the `href` while the slugs are encoded, and the fixed "Recorded and posted. No approval is needed." sentence.
- `transactions/route.test.ts` (rewrite the Account-Transfer-pending case at ~351 and the escaping/approval-email block at ~538-650): both legs and the expense insert `posted`; the notifier is called once after the insert resolves (order asserted), with `kind`, `fundId`, `thresholdCents` from settings and `recordedByUserId`; response has `boardNotice` and no `status`; notifier returning `failed` still 201 with `boardNotice: "failed"`; an insert failure returns 500 and the notifier is never called; a Transfer is one call and the 201 still carries the expense-leg id; source scan: no `derivedStatus`, no `"pending"`, no `notifyPendingApprovers`, no `> settings.disbApprovalThresholdCents` in the route (the comparison lives only in the carrier).
- `reimbursements/[id]/route.test.ts` (add): pay calls the notifier once with `kind: "reimbursement"`, the member's name as `party`, after the transaction; response carries `boardNotice`; reject and the `ReimbursementConflictError` 409 never call it; a failing `getSettings()` after commit does not fail the pay (200, `boardNotice: "failed"`).
- `ledger-sweep-batch.test.ts` (rewrite pending cases): a total over the threshold posts leg and copies all `posted` with no `approved_at`; one notifier call `kind: "sweep_batch"` with count/total/date after commit, none on a refusal or `rows_claimed`; preview `willNotifyBoard` flips exactly at `threshold + 1`; response `boardNotice`; void of a `status: "pending"` leg returns `pending_legacy` (rename at ~888 and ~921); approved legs still return `approved`; `inPendingBatch` read at ~797 stays.
- `ledger-sweep.test.ts` (~441 list): `pending_legacy` replaces `pending_use_reject`; copy mentions no "Approvals"; `buildSweepCopy` emits `status: "posted"`; `sweepBatchNextStep("pending")` text.
- **`ledger-sweep-consolidation.test.ts` (rewrite, R6 trap):** (i) the importer test expects **6** importers (five routes + the builder page) and `READ_PAGES` is the builder page only; delete the "Approvals page imports only getSweepBatchDetail" test; (ii) line ~201 becomes `expect(batch).toMatch(/await notifyBoardOfLargePayment\(/)` plus `not.toMatch(/notifyPendingApprovers/)` and `not.toMatch(/\bafter\(/)`; (iii) retitle "no decision column and no second approval path" to "no write path for the decision columns outside reimbursement stamping and budget approvals": keep the three-file check and add a whole-`src` scan of non-test files' `.set(`/`.values(` calls for `approvedAt|approvedByUserId|rejectedAt|rejectedByUserId|rejectionReason`, against an allow-list the implementer derives from the real tree (expected: the reimbursement pay route, the budget-approval routes; the test fails on any new file); (iv) new: none of `transactions/route.ts`, `ledger-sweep-batch.ts`, `ledger-sweep.ts`, `reimbursements/[id]/route.ts` matches `status:\s*["']pending["']` or `derivedStatus`; (v) new: exactly three non-test files import `@/lib/ledger-large-payment-notice` (transactions route, sweep batch, reimbursement route); (vi) the lump-Transfer test's `noun: "sweep"` assertion is replaced by `not.toMatch(/kind:\s*"sweep_batch"/)` in `transactions/route.ts`.
- `ledger-approval.test.ts`, `ledger-board-decision.test.ts`: trimmed as above. `ledger-queries.test.ts`: remove the two `getPendingApprovals` describes (~2292-2440, ~3050-3141).
- `ledger-approval-schema.test.ts`: add the "still defined in schema.ts" assertion (above).
- `permissions.test.ts`: the nav has no `/admin/ledger/approvals`; the Reimbursements entry still lists `LEDGER_APPROVE`; the description does not mention disbursements. `default-role-bundles.test.ts` B1: the treasurer bundle satisfies **every** Treasury nav item (drop the approvals exception and its three lines); B2 unchanged. `proxy.test.ts` lines 17-27: repoint the `callbackUrl`-carries-search assertions at a retained admin path with a query string (the test is about the callback, not approvals). `safe-callback-path.test.ts` and `email-queue-view.test.ts` use the old URL only as sample strings; leave them. `email-queue-gate-parity.test.ts` must still pass.
- `legacy-approvals-removal.test.ts`: `next.config.ts` `redirects()` contains `/admin/ledger/approvals` and `/admin/ledger/approvals/:path*`, both `permanent: false`, destination `/admin/ledger`; the page directory and the three route directories do not exist (`existsSync`).
- `settings/route.test.ts`: a body with `boardEmail`/`recipient` fields writes nothing and returns 400 (no fields provided) or ignores them per the route's existing allow-list; assert no key outside the allow-list reaches `.set()`.
- `sweep-batch-builder.test.tsx`: result card heading "Sweep posted" for both `boardNotice` values; the persistent alert on `failed`; no "Approvals" text or link; `willNotifyBoard` line. `sweep-batch-dialog.test.tsx`: no Approvals link for a pending leg; the `pending_legacy` mapping. A settings-copy assertion (in `treasury-guide-labels.test.tsx` or a new `ledger-settings-copy.test.tsx`): the form and guide say "more than" and neither contains "at or above" or "requires board approval".

**E2E (qa, Phase 5; assert the queued `email_queue` row, never a real send, never `board@` in `EMAIL_DEV_ALLOWLIST`):**
- **Remove:** `ledger-approvals-cosign.spec.ts`, `ledger-approvals-history.spec.ts`, `ledger-approvals-mobile.spec.ts` (deleted in step 3c).
- **Rewrite `ledger-sweep-batch-api.spec.ts`:** the "hold a large batch pending, second user approves" test (~403) becomes "posts a large batch at once: leg and copies `posted`, `approvedAt` null, `boardNotice: "queued"`, a `blocked_non_production` row to `board@westervillelions.org` whose subject starts `Large payment recorded`, body has the count and no party or memo, no `?txn` link"; the reject test (~436) is deleted; the email test (~517-548) asserts the new subject/body and `not.toContain("Only one board approval")`; a posted large batch **can** be voided; the approved-batch void refusal keeps its assertion with the leg stamped through the spec's `db`; POSTs to `/transactions/<id>/approve` return 404; baseline filters switch subject prefix `Sweep pending your approval` to `Large payment recorded`; the `approver` user remains only for the 403 on preview/closeouts and the 200 on the detail GET.
- **Rewrite `ledger-sweep-batch-ui.spec.ts`:** delete the three Approvals-page tests (~211-290) and `approverPage` setup if unused; the register/dialog/guide tests that need an approved batch use the stamped fixture; guide text assertions (~421) updated.
- **Rewrite `ledger-sweep-builder.spec.ts` ~158:** "should post a batch over the threshold at once and tell the recorder the board was notified" (heading "Sweep posted", copies `posted`, one blocked queue row); cleanup filter subject updated.
- **New `ledger-large-payment-notice.spec.ts`:** (a) an expense over the threshold via the API: 201 `boardNotice: "queued"`, row `posted`, `approvedAt` null, one queue row to `board@`, subject `Large payment recorded - $…`, body contains an escaped `&lt;script&gt;` payee and no raw `<script>`, subject carries no payee; (b) an expense exactly at the threshold: `boardNotice: "not_needed"`, no new queue row; (c) a Transfer over the threshold: both legs `posted`, exactly one queue row; (d) `GET /admin/ledger/approvals?txn=x` with redirects disabled: 307, `Location` ends `/admin/ledger`; (e) the three old POST routes 404. Cleanup follows the existing baseline-then-delete pattern for `email_queue` rows and `QATEST` transactions. A reimbursement Mark Paid case is added only if an existing e2e fixture already creates a submitted reimbursement; otherwise the unit test plus QA's manual click-through cover it.

## Phase 5 live checks (observed rate, not belief)

- **L1 (redirect precedes proxy):** signed-out `curl -I` of `/admin/ledger/approvals?txn=x` returns 307 to `/admin/ledger` and not a sign-in bounce with an approvals `callbackUrl`. Believed, unmeasured until run.
- **L2 (notice rate, accepted residual on a money control):** across dev runs of one expense, one Transfer, one sweep batch and one reimbursement each over the threshold, record `queued` rows to `board@` as k/4 (expected 4/4, the cross-entity 2c precedent). The believed claim "a queued notice reaches the board in production" is **believed, unmeasured**; the orchestrator confirms it on the first real large payment after deploy by reading the `email_queue` status (status and count only).
- **L3 (the accepted residuals, recorded as observed):** edit a $100 row to over the threshold with PATCH, and create an over-threshold expense from a reconciliation bank line; record emails sent as k/1 each (expected 0/1: both are out of scope by decision, and the CLAUDE.md note says so).
- **L4 (failure visibility):** the `failed` toast and the sweep-card alert are unit-tested only; a forced real failure is **believed, unmeasured** (a dev send cannot fail the queue insert without breaking the write itself).

## Edge Cases & Risks

- **A control is gone.** A recorder can post any amount, including to themselves (reimbursements already behave this way, DECISION-106); the only trace is an email and the audit-log rows that exist today. Payments just under the threshold never notify (true before and after). Stated in DECISION-130 Consequences.
- **No `approved_at` stamp on new rows (kept from Phase 1/2).** A large payment is now editable/deletable by a `ledger.record` holder until reconciled, and the board is not re-notified. Follow-up candidates below.
- **Notice is best effort.** `failed` still leaves the payment posted; the recorder is told on two surfaces (toast, and the sweep card alert). If the recorder never reads it, nobody is told: believed rare, unmeasured (L4).
- **`board@` membership is the distribution list.** A member removed from the Google Group stops receiving notices (not our code; said in the guide).
- **Threshold 0** emails every payment of at least one cent; amount `0` never notifies (`0 > 0` is false).
- **Double-submit** creates two rows and two emails, exactly as it creates two rows today.
- **Old queued emails/links:** the 307 covers the page; the removed POST routes return 404; an old open tab's approve fails with a plain error.
- **Leftover or straggler `pending` rows:** visible in the register, guardrail, reports and lock table with reworded copy; excluded from posted balances as today; resolved by rollback-and-retry, never by hand SQL.
- **Sweep `maxDuration = 60`:** the awaited notifier adds one DB read and one queue insert to the create path; same as the old awaited approver notice.
- **Self-check on `ledger-approval.ts`:** `BOARD_MINUTE_MAX_LEN` has importers in `ledger-sweep.ts`, `budget-approvals/route.ts` and the transaction form; keep the single definition and its scan.
- **`ledger-approval-queries.ts` removal** deletes the only reader of past board decisions (data kept). Follow-up B-217 below.

## Out of Scope
- Notice on bank-line-created expenses, split children, dues sync, and post-hoc amount edits; a notice when a notified payment is later deleted or edited (default no).
- A read-only history of past board decisions (B-217 draft); dropping `ledger_txn_cosigns` and the decision columns (B-159); renaming `disbApprovalThresholdCents`; renaming `ledger-approval.ts`/`ledger-board-decision.ts`; an editable or additional recipient; any budget approve/unlock change; deleting `getEmailsForFeature`.

**Proposed backlog text (orchestrator files; next free id B-217):**
> **B-217: Read-only history of past board disbursement decisions.** Approvals were retired by DECISION-130; the data (`approved_*`, `rejected_*`, `board_minute`, `ledger_txn_cosigns`) is kept but nothing reads it. Add a read-only "Past board decisions" list on `/admin/ledger/compliance` (B-132 style), gated like the correction log, if the board wants to look back; decide at the same time whether B-159 (drop the table/columns) still stands. Also consider (default no): notify `board@` when a previously notified payment is deleted or its amount edited.

## CLAUDE.md edits (tech-lead, at the doc step after Phase 5; exact scope)
1. **Replace** the "Disbursement approvals (v1.89-v1.90, DECISION-116/117)" bullet with a short **Large-payment notice** bullet: nothing waits for approval; one escaped email to `BOARD_EMAIL` through `notifyBoardOfLargePayment()` after the write commits when the amount is strictly greater than `disbApprovalThresholdCents` (0 = all; paid reimbursements included; bank-line expenses, splits, dues and amount edits excluded); returns `not_needed|queued|failed` in a non-persistent `boardNotice`, never recorded (not a durable claim); `pending` is a legacy read-only status; the kept data and helpers (`ledgerTxnCosigns` and decision columns stay in `schema.ts`, `lockDecisionGroup`, `classifyDecisionGroup`, `displayDeciderName`, `BOARD_MINUTE_MAX_LEN`, `safeCallbackPath`); `/admin/ledger/approvals` is a 307; points to DECISION-130 and marks DECISION-116 items 1/3/4, 117, 058's gate and 126 item 3 superseded.
2. **Admin directory list** in Project Structure: drop nothing (approvals is a ledger sub-page, not listed); remove "approvals" from the Key Features "Admin" sentence if it appears.
3. **Treasurer baseline paragraph:** change "Approvals still needs `ledger.approve` from the Board role, so a working treasurer needs Board-group membership too (it also supplies `admin.dashboard`...)" to: Board-group membership is still needed for `admin.dashboard` (the B-137 front-door bounce) and for budget approve/unlock via `ledger.approve`, but no longer for disbursements. Keep "never bind `ledger.approve` to `treasurer`" and the `safeCallbackPath()` sentence (generalized: every `callbackUrl` consumer must validate).
4. **Paid reimbursements bullet and the Expense Reimbursements bullet:** add that a paid reimbursement over the threshold also emails `board@`; leave "no board approval step" as is.
5. Env/Gotchas: nothing new. Note in the Ledger bullet that `board@` is refused by `sendEmail()` outside production (blocked row) and is never put in `EMAIL_DEV_ALLOWLIST`.

## Release-notes draft (no version number; `/release-notes` assigns it at ship)
- **Large payments no longer wait for board approval.** Expenses, transfers and itemized sweeps now post as soon as they are recorded. If the amount is more than the large payment notice threshold (still $250 unless the treasurer changed it), the board@ group gets one email saying a large payment was recorded. A paid reimbursement over the threshold does the same. Only money going out emails the board: income, such as a large donation, never does. The recorder's confirmation says the board was emailed, or warns when the email could not be queued.
- **Approvals screen removed.** The Approvals page, its buttons, the "Recently decided" tab and the pending badge on the Ledger overview are gone; old Approvals links go to the Ledger overview. Budget approval and locking are unchanged.
- **Settings and guide wording.** "Disbursement approval threshold" is now "Large payment notice threshold" and means "more than this amount" (the old text said "at or above", which was never how it worked). The Treasury guide is updated to match.

## Implementer

**api-developer, then ux-developer** (specialist split; the full-stack-developer is not appropriate for roughly 45 deleted files, two new server modules and four wired call sites). Rough size: about 1,700 lines deleted (page, three routes, four libs, 11 components, their tests), about 450 added (carrier, notifier, builder, tests), about 700 lines of edits across 35 files. Then **qa** for the e2e rewrites and the L1-L4 live checks.

## Handoff

## Phase 3 — Technical Design — 2026-11-21

**Owner:** tech-lead
**Status:** complete

### Summary
Large payments stop waiting for approval and email `board@` once through one shared notifier; the Approvals surfaces and their code are removed while all schema and data stay. No migration, no `schema.ts` edit; the release is gated on a pending-row count of 0 and protected by instant rollback.

### What I did
- Ran the consumer grep for every Phase 2 delete candidate and found the `reject-dialog.tsx` trap (it also exports `RejectReimbursementDialog`).
- Specified the carrier, notifier, builder, route response shapes, redirect, copy, tests and e2e plan above.
- Filed DECISION-130 (`Proposed`) at the top of `docs/decisions.md` and added "(amended/superseded by DECISION-130)" to the Status lines of DECISION-117, 116, 058, 126 and 106.

### Outputs
- `docs/work-log/2026-11-21-large-payment-notification.md` (this section)
- `docs/decisions.md`: DECISION-130 (Proposed) and Status-line cross references

### Open questions / handoff notes
- Use the **api-developer** agent first (steps 2-3), reporting the exact remaining `tsc` error list; then the **ux-developer** agent (step 4); then **qa** (step 7, L1-L4).
- User/club facts still open, not blocking design: the board minute or motion reference for removing the control (DECISION-130 carries a placeholder) and who decides the leftover pending production row (blocks the push, not the build).
- Orchestrator: run the pending-count SQL before and after the push; file the B-217 text above.
- Hard constraints repeated for implementers: no migration; do not remove `ledgerTxnCosigns` or any decision column from `schema.ts`; no `approved_at` stamp on new rows; the unconditional `approvedAt` guards untouched; `board@` only from `BOARD_EMAIL`; no recorded "notified" fact; do not delete by the `*approv*` glob.

---

# Phase 4 — Implementation

## Phase 4 — Implementation (API) — 2026-11-21

**Owner:** api-developer
**Status:** complete (server half); UI half pending (ux-developer)

### Summary
Every expense, Transfer pair and itemized sweep now inserts `posted` and one shared notifier emails `board@` after the write commits; a paid reimbursement does the same. The approve/reject/cosign routes, the Approvals page, the four approval libs and the approval components are deleted; schema and data are untouched (no migration, no `schema.ts` edit).

### What I did
- New client-safe carrier `ledger-board-notice.ts` (`BoardNoticeResult`, `exceedsNoticeThreshold`, `formatCentsUsd`, `boardNoticeToast`).
- New `ledger-large-payment-notice.ts` (`notifyBoardOfLargePayment`); builders `buildLargePaymentSubject/RegisterUrl/NoticeHtml` in `email-compose.ts` replace the two approval builders.
- Wired the four sites: transactions route (expense, `handleTransfer`), `postSweepBatch`, reimbursement pay. `derivedStatus` and the sweep `status` derivation deleted.
- Carrier types in `ledger-sweep.ts`: preview `status` -> `willNotifyBoard`; created `status` -> `boardNotice`; copy `status` narrowed to `"posted"`; `pending_use_reject` -> `pending_legacy`; pending copy reworded (also lock table, guardrail, chip qualifier, `sweepBatchNextStep`).
- Permissions: nav entry removed, `LEDGER_APPROVE` description and comment updated, no binding change. `next.config.ts`: two 307s for `/admin/ledger/approvals[/:path*]`.
- Deleted: Approvals page; approve/reject/cosign route dirs (they 404); `ledger-approval-decision/-cosign/-approval-queries/-approval-notify` and tests; 15 approval components + tests; three approvals e2e specs; `getPendingApprovals` + `PendingApprovalRow` and their two test describes.
- Trimmed: `ledger-approval.ts` (kept `BOARD_MINUTE_MAX_LEN`, `classifyDecisionGroup`, `displayDeciderName`), `ledger-board-decision.ts` (kept `lockDecisionGroup`), `reject-dialog.tsx` (kept `RejectReimbursementDialog`).
- Tests: new `ledger-board-notice.test.ts`, `ledger-large-payment-notice.test.ts`, `legacy-approvals-removal.test.ts`; rewrote `email-compose`, `ledger-sweep-consolidation` (R6 trap), `ledger-sweep-batch`, `ledger-sweep`, transactions route, reimbursements route; trimmed `ledger-approval`, `ledger-board-decision`, `ledger-queries`; updated `permissions`, `default-role-bundles` (B1), `proxy` (callback sample paths), settings route (no recipient), `ledger-approval-schema` (schema pin), lock/route sweep copy tests, `ledger-sweep-link` scan.

### Outputs
**Carrier:** `src/lib/ledger-board-notice.ts`. **Contracts (all unchanged auth/gates):**
- `POST /api/admin/ledger/transactions` expense 201 `{ id, derivedFiscalYear, boardNotice }`; Transfer 201 `{ id?, transferGroupId, derivedFiscalYear, boardNotice }`. No `status` in either.
- `PATCH /api/admin/ledger/reimbursements/[id]` pay 200 `{ id, ledgerTransactionId, boardNotice }`.
- `POST /api/admin/ledger/sweep-batches` created response `{ legId, transferGroupId, copyIds, boardNotice, totalCents, count }` (no `status`); preview response has `willNotifyBoard: boolean` and still `thresholdCents`, no `status`.
- Void block code `pending_legacy` (was `pending_use_reject`) in `SweepVoidBlock`.
- Removed (404): `POST .../transactions/[id]/{approve,reject,cosign}`.
- `getPendingApprovals` and `PendingApprovalRow` no longer exist.

### Deviations from the design
- Deleted the three approvals e2e specs (design step 3c lists it) although the brief said not to edit e2e; they are not part of the other pipeline's files. No other e2e touched.
- `transaction-actions.test.tsx`: removed the `approve-dialog.tsx` line from the native-dialog file list (file deleted; design item 1 says drop it). Only UI-test edit I made.
- `createSweepBatch` reads the threshold from the evaluator's summary (`thresholdCents` captured inside the transaction) instead of a second `getSettings()` call; same value, one fewer read.
- The audit note `sweep_batch_created` still records `status: "posted"` (shape kept; an existing test pins it).
- Sweep-batch tests: the notifier is now called once per posted batch (it decides the threshold), so the old "not called" assertions on the success path became "called once"; refusal and rollback cases still never notify.
- The allow-list in the new whole-src decision-write scan has three files: budget-approvals route, reimbursement pay route, and `minutes-queries.ts` (meeting-minutes approval, unrelated to the Ledger).
- Did not touch `getEmailsForFeature` (still used by members reimbursements).

### Gate state
`pnpm test`: 5688 passed, 1 failed: `sweep-batch-dialog.test.tsx` "covers all ten codes" (still lists `pending_use_reject`; ux-owned). `pnpm exec tsc --noEmit`: only the expected ux-step errors (listed below). Stale `.next/types` removed to clear phantom errors for the deleted routes.

Remaining `tsc` errors (all ux-developer files):
- `src/app/(dashboard)/admin/ledger/page.tsx` (`getPendingApprovals` import)
- `src/components/admin/ledger/ledger-entity-detail.tsx` (`PendingApprovalRow`)
- `src/components/admin/ledger/sweep-batch-builder.tsx` (lines 296, 341, 346, 359 created `.status`; 445 preview `.status`) and its `.test.tsx` (174, 261)
- `src/components/admin/ledger/sweep-batch-dialog-logic.ts` (52, `pending_use_reject`)
- `src/components/admin/ledger/sweep-builder-logic.ts` (73, 105) and `.test.ts` (60, 93, 124)

Consumers grepped for removed/widened members: `grep -rn "\.status\|pending_use_reject\|getPendingApprovals\|PendingApprovalRow\|approvals" src/components src/app` (the list above is `tsc`'s complete answer).

### Open questions / handoff notes
- **Next agent: ux-developer.** Do the Client/pages list and exact copy in Phase 3. Also still referencing removed things and not yet caught by `tsc`: `ledger-dashboard.tsx` / `audit-items-panel.tsx` `canApprove`/`pendingCount` props, `links.approvals` on the sweep builder, "Approvals" header link in `[fundSlug]/page.tsx`, guide sections, reports "Encumbered (pending approval)" label, settings form label and `settings/page.tsx` note, `sweep-batch-dialog.tsx` Approvals link block.
- Use `boardNoticeToast()` from `@/lib/ledger-board-notice` for all three toasts; `exceedsNoticeThreshold` is already used by the server for `willNotifyBoard`.
- `src/lib/ledger-queries.ts` still exports `getEmailsForFeature`, `pendingExpenseCents` and `pendingDisbursements` paths (kept by design).
- qa: e2e rewrites per Phase 3 (`ledger-sweep-batch-api.spec.ts` and `social-requests-flow.spec.ts` carry another pipeline's uncommitted edits; coordinate).

## Phase 4 — Implementation (UI) — 2026-11-21

**Owner:** ux-developer
**Status:** complete

### Summary
The client side now matches the notice-only model: no Approvals links, props or copy remain, toasts use `boardNoticeToast()`, and the sweep builder reads `willNotifyBoard` / `boardNotice`. `tsc`, `lint` (0 errors), `pnpm test` (5689 passed) and `pnpm build:only` are green.

### What I did
- Pages/props: `admin/ledger/page.tsx` (no `getPendingApprovals`/`canApprove`), `ledger-dashboard.tsx`, `audit-items-panel.tsx` (pending-approvals row removed), `ledger-entity-detail.tsx` (two Approvals links removed, "Encumbered (pending)"), `[fundSlug]/page.tsx` (header link removed, pending tooltip reworded), `reports/page.tsx` label, `sweep/page.tsx` (`links.approvals` removed).
- Toasts: `transaction-form.tsx` and `pay-reimbursement-dialog.tsx` show the success toast, then info toast on `queued` or `toast.warning(..., { duration: 15000 })` on `failed`. Sweep builder does the same and renders a persistent `role="alert"` amber note on `failed`.
- Sweep builder/logic: heading always "Sweep posted"; `sweepTierLine` keyed on `willNotifyBoard`; `reviewDrifted` signature uses `willNotifyBoard`; "Check the registers" messages; leftover-pending-batch notice reworded with no link; confirm dialog text. Dialog: Approvals link removed, `pending_legacy`, state label "Left pending (older batch)".
- Settings form/page copy, Treasury guide (settings, reimbursements, itemized sweep "Board notice", books-register, guardrails, TOC label "Reimbursements").
- Tests updated: sweep-batch-builder, sweep-builder-logic, sweep-batch-dialog ("covers all ten codes" now `pending_legacy`), treasury-guide-labels.

### Deviations from the design
- `SWEEP_STATE_LABEL.pending` is "Left pending (older batch)" (design did not give the string).
- No new settings-copy unit test added (design item 4 lists one); copy is covered by the guide label test and by grep only. qa may add it.
- Left `books-register-section.tsx` lines about approved/rejected rows as is (approved rows still exist and stay locked); only the pending paragraph changed.
- Remaining `/admin/ledger/approvals` strings in src are tests asserting absence/redirect, a safe-callback fixture, and budget approvals (`canApprove` on budgeting stays).

### Open questions / handoff notes
- Reviewer click-through: record an expense above/below the threshold; pay a reimbursement above it; post a sweep (preview line + result card); /admin/ledger/settings copy; guide sections; /admin/ledger/approvals should 307.
- New copy strings the club may refine: settings help text, "Board notice" guide section, the "failed" warning text from `boardNoticeToast`.
- Next: qa (Phase 5), including the e2e rewrites.

### QA loop-back fix (api-developer, 2026-11-21)
- Bug: the transactions route notified for `flow: "income"` too, so a large donation would email board@ "A payment ... was recorded".
- Fix: the create branch calls `notifyBoardOfLargePayment` only when `flow === "expense"`; income returns `boardNotice: "not_needed"`. Other callers cannot reach the notifier with income: the transfer pair, sweep batch and reimbursement pay sites are expense-only by construction, and the notifier input union has no income kind.

---

# Phase 5 — Verification (qa)

## Phase 5 — Verification — 2026-11-21

**Owner:** qa
**Status:** complete

### Summary
**Verdict: PASS** (second pass, after api-developer fixed D1). Measured on HEAD `631137d` plus the uncommitted working tree (about 110 changed paths, including the other pipeline's edits to `e2e/ledger-sweep-batch-api.spec.ts` and `e2e/social-requests-flow.spec.ts`). The first pass failed on D1 (income over the threshold emailed board@; reproduced by a unit test, now fixed with a `flow === "expense"` guard). All gates are green, 50 e2e tests pass plus the 4 ack-queue ones, the live checks and click-through behave as designed. No migration and no `schema.ts` diff.

### What I did (final pass)
- `pnpm exec tsc --noEmit`: **PASS**.
- `pnpm lint`: **PASS** (0 errors; 2 warnings in files this pipeline did not touch: `e2e/santas-workshop-storybook.spec.ts:340`, `budget-context-panel.tsx:114`).
- `pnpm test`: **PASS**, 339 files, 5695 tests, 0 failed (includes the D1 regression test and the 5 settings-copy tests).
- `pnpm build:only`: **PASS** (exit 0); the route table has no approvals page and no approve/reject/cosign route; `budget-approvals` and `budget-approvals/unlock` remain.
- `git diff --stat -- drizzle src/lib/db/schema.ts` and `git status --short` on the same paths: both empty. No migration, no schema edit.
- Playwright (chromium, one worker, dev server on :3000, DEV database; `playwright install chromium` was needed first because the cached browser build was missing, a machine-level download, nothing in the repo):
  - `e2e/ledger-large-payment-notice.spec.ts`: 10/10 pass. Expense over the threshold (201 `queued`, `posted`, `approvedAt` null, exactly one row to board@, `blocked_non_production`, payee escaped, subject free of free text); at threshold queues none, +1 cent queues one; income over the threshold queues none (D1 regression); Transfer over the threshold: both legs posted, one row for the pair; Transfer at the threshold none; paid reimbursement over (member name in body) and at the threshold (none); the old Approvals URL 307s signed out and signed in; approve/reject/cosign 404; a recipient field in settings changes nothing.
  - Combined run of `ledger-sweep-batch-api`, `ledger-sweep-builder`, `ledger-sweep-batch-ui`, `ledger-reimbursement-correct`, `ledger-category-management` (the last two exercise reimbursement stamping and budget approve/unlock through the real API): **50/50 pass**, 3.6 min.
  - `e2e/ack-queue-workflow.spec.ts`: 4/4 pass (its $500 Foundation income now asserts `boardNotice: "not_needed"`).
  - One of my own assertions was wrong on the first run: the design believed the 307 drops the query string; Next keeps it (`/admin/ledger?txn=x`). Harmless on the Ledger page; the spec now compares the path only.

### Live checks
- **L1 (redirect precedes proxy): measured.** Signed-out `GET /admin/ledger/approvals`, `?txn=x` and a subpath each return 307 with `Location` ending `/admin/ledger` (query kept), no `signin` in it. In a browser the final URL is `http://localhost:3000/admin/ledger?txn=abc`.
- **L2 (notice rate): measured 4/4.** One queued `blocked_non_production` row to board@ for each of an expense, a Transfer, an itemized sweep batch (api spec test 35, builder spec) and a paid reimbursement. "A queued notice reaches the board in production" stays believed, unmeasured; the orchestrator confirms it on the first real large payment.
- **L3 (accepted residuals): measured 0/1 for the amount edit** (a $10 expense PATCHed to threshold + $1,000: 200, zero notices). Bank-line create: not run live; read from the tree, `notifyBoardOfLargePayment` has exactly four importers (transactions route, reimbursement route, `ledger-sweep-batch.ts`, itself), none is a reconciliation route, so 0/1 by construction.
- **L4 (failure visibility): believed, unmeasured**, unit-tested only (as the design said); a dev send cannot fail the queue insert without failing the write.

### Manual click-through (dev server, DEV database only, throwaway script, deleted afterward; tagged rows and the queued notice removed)
| Flow | Result | Notes |
|------|--------|-------|
| Record an over-threshold expense in the form | pass | POST 201 `boardNotice: "queued"`; toasts "The board has been emailed about this large payment." and "Transaction recorded (FY2026)."; one blocked row to board@ |
| `/admin/ledger/approvals` | pass | lands on `/admin/ledger` |
| Approvals nav entry | pass | zero links to `/approvals`, zero link named "Approvals" on the Ledger overview |
| Settings copy | pass | "Large payment notice threshold (dollars)", "more than this amount", "Nothing waits for approval"; no "at or above" |
| Treasury guide | pass | no "at or above", "requires board approval", "sent to the board for approval", "Approvals page" |
| Legacy `pending` row (inserted in the DEV db only, then deleted) | pass | visible in the register with a "Pending" badge, amount greyed with the tooltip "Not yet included in fund balance. Recorded as pending before approvals were retired."; buttons Waive, Edit, Delete; the overview's pending copy reads "It predates the end of board approvals; contact the site administrator" |
| Budget approve and unlock | pass | `/admin/ledger/budgeting` shows "Approve & lock FY2026" and "Last unlocked by ...", the panel works for the `ledger.approve` holder; the approve and unlock routes were also driven by `ledger-category-management.spec.ts` (green) |
Screenshots: `/private/tmp/claude-501/-Users-cshenso-git-westervillelions/080a1137-dcda-457e-a157-118774d3b5d8/scratchpad/large-payment-notification/` (overview, settings, form, toast, pending-row, budgeting). 360px was not re-measured by hand here; the sweep builder card at 360 is covered by the existing builder spec ("no horizontal page scroll at 360px", passing).

### Regression tests added
- `src/app/api/admin/ledger/transactions/route.test.ts`: "should not notify the board of an income transaction over the threshold ... regression for the unconditional notifier call" (guards D1).
- `e2e/ledger-large-payment-notice.spec.ts`: the income case with the same suffix, plus the boundary cases (at threshold, +1 cent) for expense and Transfer.
- `src/components/admin/ledger/ledger-settings-copy.test.tsx`: guards the "at or above ... requires board approval" copy bug.

### Feature-Gate Audit
Unchanged from the first pass (all touched routes have `auth()` and `hasFeature()` with the unchanged keys; removed routes 404 live). The D1 fix only adds a flow guard.

### Outputs
- New or edited tests: `e2e/ledger-large-payment-notice.spec.ts` (new), `e2e/ledger-sweep-batch-api.spec.ts`, `e2e/ledger-sweep-batch-ui.spec.ts`, `e2e/ledger-sweep-builder.spec.ts`, `e2e/ack-queue-workflow.spec.ts`, `src/components/admin/ledger/ledger-settings-copy.test.tsx` (new), `src/app/api/admin/ledger/transactions/route.test.ts`.
- Coverage: not re-measured (no change to `events.ts`, `members.ts`; `permissions.ts` changed by a nav entry and one description string, covered by `permissions.test.ts`).

### Open questions / handoff notes
- Next agent: **analyst** for Phase 6.
- Phase 6 should note: the 307 keeps the query string (DECISION-130 draft says the `?txn=` is dropped; correct that sentence when promoting it); the legacy pending row keeps Edit and Delete buttons in the register (pre-existing behavior, not changed here).
- Release gate from Phase 1 stands: pending-row count must be 0 before the push; the orchestrator reads it.
- Stray state: none left by QA (tagged DEV rows and queued notices deleted; the throwaway script and a temporary L3 spec were removed).


## Doc step after Phase 5 — 2026-11-21
# Phase 6 — Shipped vs Intent (analyst)

## Phase 6 — Shipped vs Intent — 2026-11-21

**Owner:** analyst
**Status:** complete

## VERDICT

**SHIP WITH NOTES.** Nothing blocks the push except the release gate below (a release step, not a Phase 6 defect). The notes are follow-ups, each with proposed backlog text.

## ONE-LINE TAKE

> Large expenses, Transfer pairs, itemized sweeps and paid reimbursements now post immediately and send one "large payment recorded" email to `board@`; the Approvals page, approve/reject/co-sign and the per-approver email are gone, and no schema or data was touched.

## What's Working

- **The control swap is clean.** Every payment path that used to go pending inserts `posted`; the one notifier (`ledger-large-payment-notice.ts`) is called after commit, never throws, logs with `console.error`, and is the only place the threshold is compared (`exceedsNoticeThreshold`, strictly greater; the sweep preview uses the same function, so the builder's "the board will be emailed" line cannot disagree with create).
- **Recorder sees the failure.** `boardNotice: queued | failed | not_needed` reaches the form, the reimbursement dialog and the sweep builder (persistent amber alert on `failed`). Since the notice is now the only control, that visibility was the right call.
- **Recipient is not user-controllable.** `BOARD_EMAIL` constant only; settings route ignores a recipient field (QA tested it); no cc/bcc; payee and memo escaped and kept out of the subject; the sweep body has no party, memo or donor key by type.
- **No durable claim.** Nothing records "notified"; no migration, no `schema.ts` diff. That keeps an instant Vercel rollback safe, as Phase 1 required.
- **Old links fail soft.** `/admin/ledger/approvals[/*]` 307s to `/admin/ledger` ahead of the proxy; approve/reject/cosign routes 404; budget approve/unlock and `ledger.approve` untouched.

## Intent-vs-Shipped Diff

- Phase 1 said: income must not notify (the request is about payments). First build emailed board@ for a large donation (QA D1). Shipped: create branch notifies only when `flow === "expense"`, income returns `not_needed`; regression unit test and e2e case (ack-queue spec's $500 income asserts `not_needed`). I confirmed the guard in `transactions/route.ts`. Verdict: **matches (after fix)**.
- Phase 1 said: no other path notifies. Shipped: `notifyBoardOfLargePayment` has exactly four call sites (transactions route expense branch, `handleTransfer`, `postSweepBatch`, reimbursement pay). Transfer, sweep and reimbursement are expense-only by construction and the notifier's input union has no income kind. Reconciliation (create-from-bank-line), split, dues, PATCH edit and the correct/move routes never import it. QA measured the amount-edit case 0/1. Verdict: **matches**.
- Phase 1 said: expense, Transfer and sweeps stop going pending. Shipped: all insert `posted`; `derivedStatus` and the sweep status derivation deleted. Verdict: **matches**.
- Phase 1 said: reimbursements over the threshold notify (user-confirmed). Shipped: pay route notifies after commit, before the member email, at "more than" semantics; at-threshold queues none. Verdict: **matches**.
- Phase 1 said: bank-line expenses, splits and post-hoc amount edits do not notify (user-confirmed). Shipped: none do. Verdict: **matches (accepted residual, see follow-up 3)**.
- Phase 1 said: remove Approvals page, buttons and nav entry now. Shipped: page, routes, libs, 15 components, three e2e specs and the nav entry deleted; dashboard badge and header links removed. Verdict: **matches**.
- Phase 1 said: `ledger.approve` stays for budgets and loses its disbursement consumers. Shipped: key and bindings unchanged, description narrowed; budget approve/unlock verified live and by e2e. Verdict: **matches** (the header's wrong claim was corrected in Phase 1).
- Phase 1 said: threshold copy bug ("at or above" vs the code's "more than") is fixed with the change. Shipped: settings form, guide and page say "more than"; a copy test guards it. Verdict: **matches**.
- Phase 1 said: a leftover `pending` row must stay legible, and `pending` stays legal in the schema. Shipped: register shows a "Pending" badge with an explanatory tooltip and greyed amount. Verdict: **acceptable drift**: the row keeps Waive/Edit/Delete buttons (pre-existing, not changed), and nothing in the app can now approve or reject it (see release gate).
- Phase 1 said: copy should say "queued", not "delivered". Shipped: toast "The board has been emailed about this large payment."; guide says "Board notice". Verdict: **acceptable drift** ("emailed" is the project's accepted word, B-47; not "delivered").
- DECISION-130 draft (tech-lead, in flight) says the 307 drops the query string; QA measured that Next keeps `?txn=`. Verdict: **doc inconsistency to fix when promoting** (flagged, not edited by me).

## Edge Cases

- Empty state: pass (no pending, no email, no history; the settings field still shows $250 and works).
- Failure microcopy: pass (`failed` toast stays 15 s and the sweep card holds a persistent alert; the copy itself is the implementer's wording and may be refined, follow-up 2).
- Permission gate: pass (all touched routes keep `auth()` plus `hasFeature()` with unchanged keys; removed routes 404; no recipient input).
- Mobile (360px): pass for the sweep builder card (existing spec asserts no horizontal scroll at 360); the settings form and failure toast were not hand-measured at 360px by QA, copy-only changes, low risk.

## Release Gate (restated; a release step, not a Phase 6 blocker)

**Before the push, the orchestrator reads the production count of `ledger_transactions` with `status = 'pending'` (explicit `branchId`, count only) and it must be 0; re-read right after the deploy is live.** A second `ledger.approve` holder (not the recorder) must approve or reject any pending row in the current Approvals page first. After this deploy no screen can decide a pending row, so a straggler means an instant Vercel rollback (safe, no migration), decide it, redeploy. No hand SQL (Workflow Rule 10). Also unmeasured and confirmed only in production: that the first real large payment actually lands in the `board@` group (non-production blocks it by design, QA saw 4/4 queued rows).

## Follow-Ups (SHIP WITH NOTES)

1. **DECISION-130 draft correction (tech-lead, before filing).** It says the Approvals 307 drops the query string; it keeps it (`/admin/ledger?txn=x`). Fix that sentence; no code change.
2. **Confirm the first production notice.** Proposed backlog text: *B-218: After the first real over-threshold payment post-deploy, confirm board@ received the "Large payment recorded" email and refine the `boardNoticeToast` "failed" wording if the club finds it unclear. Owner: orchestrator.*
3. **Known holes in the notice, accepted by the user.** Proposed backlog text: *B-219: Large-payment notice does not cover an expense entered from a reconciliation bank line, a split, or an upward amount edit after posting (a $100 row edited to $5,000 is silent). Decide whether any should notify or whether an "amount edited past the threshold" notice is worth adding. Payments just under the threshold never notify (unchanged).*
4. **Self-payment is no longer caught.** The approval path refused self-decision; now a recorder can post any amount to themselves with only the board@ email (which names the recorder) as a trace. Proposed backlog text: *B-220: Consider flagging in the board@ notice when the payee matches the recorder, or a monthly large-payments listing for the board; the control removed by DECISION-130 had a self-decision guard that nothing replaced.* (Reimbursements already refuse self-pay; this is the expense/Transfer case.)
5. **Dead data and code left on purpose.** `ledger_txn_cosigns`, the decision columns, `pendingExpenseCents`/pending queries and `getEmailsForFeature` remain (schema untouched for rollback). Proposed backlog text: *B-221: After one release with no rollback and a confirmed zero pending rows, drop the Approvals-era leftovers (co-sign table, pending paths in ledger queries, unused decision columns). Fold into B-159. Also decide a reader for past board decisions (history is now only in the audit and decision columns).*
6. **Legacy pending row actions.** If a pending row survives, the register still offers Edit and Delete on it. Proposed backlog text: *B-222: Limit a legacy `pending` register row to read-only (or Delete with reason) so nobody edits money that can no longer be approved.* Low priority; moot if the release gate hits 0.
7. **Release notes and CLAUDE.md** (tech-lead/orchestrator, not me): release notes must say the board no longer approves large payments, the notice goes to `board@`, the "more than" threshold meaning, and that the Approvals link redirects. CLAUDE.md's "Disbursement approvals" and "Ledger corrections" paragraphs (DECISION-116/117) describe removed code and must be rewritten or marked superseded by DECISION-130.

## Red Flags

None.

## Handoff notes

- Next: orchestrator runs the release gate (production pending count 0), tech-lead finishes DECISION-130 and CLAUDE.md with the query-string correction, `/release-notes`, then `/pre-push` on the combined tree (note the other pipeline's edits in two e2e specs).
- I did not edit CLAUDE.md or `docs/decisions.md`.

---

# Release gate: the leftover pending row (orchestrator, 2026-11-21)

**User's words:** "approve it at the database level", then, after being told the row was recorded by the user (the old app refused self-approval), chose "Approve, me as approver".

**Row:** one standalone expense, $4,133.10, dated 2026-11-12, `status = 'pending'`, no transfer group or sweep leg, recorded by the user's own account. Pending count before: 1 (1 standalone, 0 pair legs, 0 sweep copies).

**Statement** (one transaction, rollback on any count other than 1), mirroring what `decideTransaction()` stamped on approval (it wrote no audit-log row):

```sql
update ledger_transactions
   set status = 'posted', approved_by_user_id = $userId, approved_at = now(),
       board_minute = 'Approved at the database level by Chris Henson, 2026-11-21, ahead of DECISION-130 (no board vote).',
       updated_at = now()
 where id = $id and status = 'pending' and flow = 'expense' and amount_cents = 413310
   and transfer_group_id is null and sweep_leg_txn_id is null and approved_at is null
returning id
```

**Result:** 1 row updated. Pending count after: 0. The row is a self-approval on the record (the approver is the recorder), at the user's explicit choice; the board minute text says how it was approved. No board notice was sent for it (the notice code is not deployed yet).

**e2e/ledger-sweep-batch-api.spec.ts (concurrent file):** QA's rewrite keeps the 2026-11-05-e2e-fixture-isolation fix's intent (privacy assertions over every notice since the file baseline; content assertions scoped to the test's own create). The file is committed with this pipeline; `e2e/social-requests-flow.spec.ts` stays with the other pipeline.

# Deploy record (orchestrator, 2026-11-21)

- Pushed as `6775d11` (v1.104.0) plus `5df4974` (speakers work-log), `631137d..5df4974`. Pending count read 0 immediately before the push.
- Live about 165 s after the push: `GET /admin/ledger/approvals` answers 307 to `/admin/ledger`; `POST /api/admin/ledger/transactions/<id>/approve` answers 404.
- Post-deploy pending count: 0 (0 standalone, 0 pair legs, 0 sweep copies).
- /pre-push: tsc, lint (0 errors), 5695/5695 unit, build pass, audit pass, PII clean. Full e2e: 390 passed, 4 failed, 8 did not run; on rerun of the 4 specs, 31 passed and 1 failed (`e2e/santas-workshop.spec.ts:105`, `networkidle` timeout while the live Zeffy iframe loads in the page's open state; not touched by this change).
- Open: B-218 (confirm the first real notice reaches board@).
