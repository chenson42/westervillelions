# Sweep: select reconciled gifts, confirm, then bank instructions — Work Log

> **Slug:** `2026-12-21-sweep-select-and-confirm`
> **Surface:** (dashboard) admin
> **Permission(s):** existing `ledger.record` covers this (to be confirmed in Phase 1)
> **Estimated complexity:** medium
> **Pipeline mode:** Full


> **Reserved IDs:** DECISION-133; backlog B-233 onward (renumbered 2026-12-21: main's v1.107.0 took DECISION-132, B-228 to B-232 and migration 0118); migration 0119 released, none needed.
> **Worktree:** `.claude/worktrees/sweep-select-and-confirm-258c21`, branch `claude/sweep-select-and-confirm-258c21`; dev server port 3088 (not 3000/3001/3077).

## The user's request (verbatim, 2026-12-21; the user is the club treasurer and site maintainer)

> i think the sweep should not require an amount to be entered. i think it should just allow you to select the already reconciled transactions and then confirm and make the ledger entries and then instruction on make the actual bank transfer. we ruled earlier that we don't need board minute meetings or reason for sweeps. it is part of the natural flow of money from zeffy to the foundation.

## Context from the orchestrator (production read, 2026-12-21, read-only)

Today's itemized sweep of 5 gifts ($916) included two 2025 "Public donations" rows ($1 and $40). That money had already been spent from Public Funds: a 2025 program-supplies check of $53.98 and an Oct 1 2026 transfer out of $84.52. Public Funds now stands at -$16.00. The $916 has already moved at the bank, so those books stand and must not be changed. Nothing in the sweep screen warns when a sweep takes Public Funds below zero. Production data is read-only to agents (CLAUDE.md workflow rule 10).

Questions Phase 1 must recommend an answer to:
1. Should sources be restricted to reconciled Public Funds income rows?
2. What safeguard replaces the typed-amount check (e.g. the derived total shown on the confirm step)?
3. How does the sweep leg (posted, unreconciled) get matched to the real bank transfer when it happens days later?
4. Should the instructions (amount, from-account, to-account) persist on the batch detail page?
5. Should the sweep warn or refuse when it would take Public Funds below zero? (Not asked by the user; see the context above.)

What stays: the large-payment notice to `board@` (DECISION-130), void, the Foundation-side copy rows, and acknowledgments.

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-12-21 |
| 2 — Architectural review | architect | Complete | Approved with suggestions | 2026-12-21 |
| 3 — Technical design | tech-lead | Complete | Design complete; implementers: api-developer then ux-developer | 2026-12-21 |
| 4 — Implementation | api-developer, then ux-developer | Complete (api-developer, ux-developer) | tsc, lint, test, build:only green | 2026-12-21 |
| 5 — Verification | qa | Complete | PASS | 2026-12-21 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES | 2026-12-21 |

---

# Phase 1 — Functional Refinement (analyst)

**Owner:** analyst
**Status:** complete
**Date:** 2026-12-21

## VERDICT

**READY WITH NOTES.** Nothing is a BLOCKING FACT. The notes (Gaps 1 to 9, and the three non-blocking confirmations under Open Questions) become Phase 2/3 inputs.

## ONE-LINE TAKE

> The sweep stops asking the treasurer to attest to things (a typed bank amount, a minute, a reason) and instead lets her pick bank-confirmed gifts, see the derived total and its effect on Public Funds, post the entries, and then be told exactly what transfer to make at the bank.

## Is there a recorded ruling that sweeps need no minute or reason? (checked, plainly)

**No.** Searched `docs/decisions.md`, `docs/work-log/2026-1*.md`, `docs/backlog.md` and the release notes. What exists:
- DECISION-130 (2026-11-21) says "No board vote or minute" about **removing approvals**; its work-log (`2026-11-21-large-payment-notification.md`, Supersession section) states the "board-minute-on-Sweep creation citation" is **untouched**, and DECISION-058's header says that citation "stands". The lump-sum sweep path that originally carried it is already closed (`use_sweep_batch`), but the itemized sweep still requires `boardMinute` (`parseSweepCreateBody` -> `minute_required`; builder `canSubmitSweep`).
- The prior-year reason was never a user ruling: `2026-10-16-itemized-sweep-public-funds.md` item 11 lists it among "defaults applied by the orchestrator, recorded here and not re-asked".
- Neighbouring rulings that point the same way, none of them about sweeps: DECISION-105/106 (reimbursements: no minute, "an optional box nobody fills in invites the old ritual back"), DECISION-112 (cross-entity move: no minute, a required reason instead), 2026-10-02 treasurer confirmation ("no minute reference to add").

**Therefore the user's 2026-12-21 message is the ruling** ("we ruled earlier that we don't need board minute meetings or reason for sweeps. it is part of the natural flow of money from zeffy to the foundation."). DECISION-133 should cite that message as the user's decision, in the same form DECISION-130 used ("approved by Chris Henson on <date> as the user's decision"), and say it supersedes DECISION-058's "board-minute-on-Sweep creation citation" and the minute/reason/typed-total parts of DECISION-126 items 5 and 6 (details below). One non-blocking question about where the earlier ruling lives is under Open Questions.

## User Verbs

All on one surface: **Admin** (`/admin/ledger/sweep`, `ledger.record` to build and post; `ledger.manage` for void, "already handled" marks and prior-year gifts). No public, access-pending or member-portal surface is touched.

| Surface | Verb | Cadence |
|---------|------|---------|
| Admin (treasurer) | Opens the sweep page and sees the gifts whose bank deposit is confirmed | per sweep (roughly monthly, after reconciling) |
| Admin | Ticks gifts (or "select all") and sees the running count and total | per sweep |
| Admin | Reviews: derived total, per-gift Foundation category and receipt state, warnings, the effect on Public Funds | per sweep |
| Admin | Picks the sweep date (default today) and, only if the defaults are wrong, the two bank accounts | per sweep |
| Admin | Confirms ("make the entries"); nothing else is typed | per sweep |
| Admin | Reads and acts on the bank-transfer instructions (amount, from, to, date, reference), at the bank, outside the app | per sweep |
| Admin | Later matches the leg and the copies to the real bank lines in reconciliation | per sweep, days later |
| Admin (manage) | Voids a batch whose transfer was never made; marks gifts "already handled" | rare |

## Flows

**Flow 1 — Sweep (new shape).** `/admin/ledger/sweep` (or "Record sweep now" from a move) -> list of **bank-confirmed** gifts (Public Funds, posted income, not swept, not marked handled, mirror category set) -> tick -> "Review sweep" -> review (derived total, count, FY span, flags, warnings incl. the Public Funds balance effect; date and the two accounts, pre-filled) -> "Post sweep" -> ConfirmDialog ("N gifts, $X. Public Funds will be $Y after this. Posts right away[, and the board is emailed]. A manager can void it until a bank statement clears it.") -> create -> **done screen = bank instructions** ("Transfer $X from <Club account> to <Foundation account>. Reference: Sweep of N gifts, <date>. Then match it in reconciliation.") with links to both registers and "View the batch".
- Failure: a gift stops being sweepable between review and post (swept elsewhere, unmatched, filed year): the existing drift check re-previews and shows "The list changed while you were reviewing" (B7); a create refused for rows shows the held-back reason per gift; an unknown outcome (network/5xx) goes to the existing verification preview, never a blind retry (B6). A stale tab that still sends the old keys must not get an unexplained error (Gap 8).

**Flow 2 — Find the instructions again.** Entry: the leg's "Batch" button on the Public Funds register, or (recommended) a "Waiting for the bank transfer" panel at the top of the sweep page -> batch dialog shows amount, from, to, sweep date, reference, and a derived status line "Not yet matched to a bank statement line" / "Matched". No new column: from-account is the leg's `bank_account_id`, to-account is the copies' `bank_account_id`, amount is the sum of copies, status is "leg has no row in `ledger_reconciliation_matches`".
- Failure: batch not found/loaded: existing "Could not load this batch" copy.

**Flow 3 — Match later (Q3).** Bank statement line for the Club debit -> the leg appears in the Public Funds account's match candidates as an ordinary posted, unreconciled expense (memo `Itemized sweep: N gifts`) -> match. Foundation statement credit -> "Match this batch" ticks exactly the copies. Verified in code, nothing new needed (Q3 below).
- Failure: the transfer was never made or was made for a different amount: the leg stays unmatched; the treasurer voids (manage, with the void reason) and re-sweeps. This is now a real, expected path, not a corner.

**Flow 4 — Void.** Unchanged (manage, reason, refused once matched/reconciled/receipted/prior-year-leg/filed). Stays because the user named it.

## What each removal changes

| Removed | Today | After | What replaces it | What loses content |
|---|---|---|---|---|
| **(a) typed bank amount** | `bankAmountCents` required by `parseSweepCreateBody`; `checkSweepTotal` -> `total_mismatch`; preview echoes `typedBankAmountCents`/`differenceCents`; builder `canSubmitSweep` requires `typedCents === total`; `describeBankDifference`; review input `#sweep-bank-amount`; `invalid_amount` and `total_mismatch` copy and `CREATE_CODE_KIND` entries | Gone from request, preview response, UI and codes. **`total_too_large` (int4 overflow) must stay** as its own check (today it hides inside `checkSweepTotal`); `canPost` already carries it | (1) the gate in Q1 (only bank-confirmed gifts), (2) the derived total shown in review and again in the confirm dialog, (3) the existing re-preview drift check (`reviewSignature`/B7), (4) **recommended:** the client sends `expectedTotalCents` = the total it displayed (not typed by anyone), and create answers 409 `total_changed` if the locked rows now sum differently; this keeps the DECISION-126 item 5 intent ("no write against a total the human did not see") with zero typing, (5) reconciliation: the bank line must equal the leg and the copies' sum, and the picker refuses a partial group | nothing in the database. The typed figure was never stored; the audit note already holds `totalCents` (derived) |
| **(b) board minute** | `minute_required`; `boardMinute` written on the leg **and every copy** (`buildSweepCopy` ctx); builder `#sweep-board-minute`; `BOARD_MINUTE_MAX_LEN` import in builder | Not collected, not written: `board_minute` is NULL on new legs and copies. Column stays (no migration; nullable). `SweepCopyContext.boardMinute` and `SweepCopyValues.boardMinute` become `string | null` or are dropped | the board@ notice over the threshold (DECISION-130), the audit note, void | `ledger_transactions.board_minute` on new sweep rows (legs and copies). The batch dialog/summary already render the minute only when present (`sweep-batch-summary.tsx`), so legacy batches still show theirs. Nothing in `ledger-queries.ts` reads a sweep's minute (its two `boardMinute` hits are reimbursements) |
| **(c) prior-year reason** | `needsReason = tier==='manage'`; `reason_required` (also still used by void and closeout, which keep it); `CorrectionReasonField` in review; reason appended to the `sweep_batch_created` audit note's `details` | Gone for create: no field, no `priorYearReason` key, `needsReason` leaves the preview response and `reviewSignature` | the `period_filed` refusal (see below), the "From an earlier fiscal year" row flag, the `statement_already_sent` warning, the audit note's `tier` and `fiscalYears` | the free-text "Prior-year reason: ..." sentence in the `sweep_batch_created` audit `details` (the only place it ever lived). Add `priorFiscalYear: true/false` (or keep `tier`) so a prior-year sweep is still findable in the log. `reason_required` stays in `SweepErrorCode` because the void/closeout paths use it |
| **(d) `ledger.manage` escalation for prior-year gifts** | `sweepTier()`, `manage_required` row refusal + error code, review tier line, flag copy "needs the Manage Ledger permission and a reason", `callerCanManage` threaded through evaluate/classify/list | **Recommendation: keep it, drop only the reason.** Reason for keeping: the user did not ask to remove it; the treasurer baseline already holds `ledger.manage` (DECISION-115) so it costs her nothing; it is the one remaining human-role control on adding a past-period gift to the Foundation's books; removing it is a permissions change that the request did not name. Copy changes to "needs the Manage Ledger permission". **If the user instead wants it gone** (a one-line confirmation, Open Question 2): delete `sweepTier`, `manage_required` (refusal + error code + `CREATE_CODE_KIND` entry), `tier`/`needsReason` from the preview, `callerCanManage` plumbing and the e2e coverage; a record-only holder can then add a prior-year gift to the Foundation's books, bounded only by the filed-year refusal | if kept: nothing. If removed: the 403 `manage_required` path | nothing stored |

**What stays and becomes the prior-year safety net:** `period_filed` (refused when the Foundation's IRS filing for the gift's FY is `filed`; an absent filing row counts as not filed, DECISION-126 amendment, residual S13), `gift_after_sweep`, `statement_already_sent` warning, `receipt_already_sent` flag, closeouts, void.

**DECISION-126 items after this change.** Item 5: "typed bank amount is a confirmation that must equal [the derived total]" is **superseded**; the total remains derived from the locked rows, the 200-row cap, one claim per source, the overflow refusal and the destination-from-database rule stand, and the displayed-total guard (`expectedTotalCents`) is added. Item 6: the sentence "in a prior fiscal year only at `ledger.manage` **with a required reason**" loses "with a required reason" (the permission half stands if Open Question 2 keeps its default); refused-when-filed, refused-after-sweep-date and the sent-statement warning stand. Item 1's "the board minute" in the leg shape: leg and copies carry none. DECISION-058's "board-minute-on-Sweep creation citation" is superseded for itemized sweeps (the lump is already closed). Items 2, 3 (already superseded by 130), 4, 7 to 10 untouched.

## The five questions

**Q1 — Restrict sources to reconciled Public Funds income rows? Recommend YES, enforced on the server, with "in the bank" defined as reconciled OR matched.**
- How the state is represented (verified in code): `ledger_transactions.reconciled` (boolean) and `reconciled_session_id` are set when a session **closes** (and by the legacy toggle for rows not owned by a session); a **match** to a bank line is a row in `ledger_reconciliation_matches` (`transaction_id` unique forever), which exists from the moment the treasurer matches, in an open session, and persists after close. `listMatchedTransactionIds()` already reads match rows in any session and `loadSweepFacts` already loads it as `matchedIds`; `getSweepBatchDetail` already treats `reconciled || reconciledSessionId !== null` as reconciled. Today "not matched" is only a non-blocking flag (`not_matched_to_deposit`) and an `unmatched_sources` warning.
- Recommended rule: a gift is sweepable only if `reconciled = true` OR `reconciled_session_id IS NOT NULL` OR it has a match row. **Matched-in-an-open-session counts**, because (i) the match is the treasurer's own verification that the deposit is on the statement, (ii) requiring a *closed* session would make a December deposit unsweepable until the whole month's statement balances, a wait of weeks for no extra safety, and (iii) a later unmatch does not endanger a posted sweep (the sweep stands; only void is blocked while matched). The strict "closed session only" variant is a one-line change to the same predicate if the user prefers (Open Question 3).
- Implementation shape (for Phase 3, not code): a new row refusal `not_in_bank` in `SWEEP_ROW_REFUSALS` (so the one classifier serves preview, create and the candidate list; the exhaustive copy records force the UI text), an `inBank` fact passed into `classifySweepRow`, **evaluated under the source lock on create** (a hand-built API call with unmatched ids must get 409 `rows_refused`, not just a hidden checkbox). Copy: "This gift's bank deposit is not matched yet. Match it in bank reconciliation first." Held-back list is where they sit, with a link to reconciliation; the empty state changes (Gap 4).
- Consequences to design around (Gaps 2 and 3): the "Record sweep now" follow-through after a Move (and the Move dialog and guide copy that promise it) lands the moved gift in Held back until it is matched; and the e2e/API fixtures that create gifts must be matched or reconciled first.
- Verify-First (non-blocking, see below): how many of today's unswept gifts are in each state.

**Q2 — What replaces the typed-amount check?** Five layers, none typed: the Q1 gate; the derived total, count and FY span in review; the same figures plus the Public Funds effect repeated in the ConfirmDialog; the existing drift re-preview plus (recommended) the server-checked `expectedTotalCents`; and reconciliation after the transfer (leg and copies must match real bank lines). The honest limit, to state in the guide: nothing at posting time compares to the bank any more, because the money has not moved yet; the comparison now happens at the match step, where a wrong amount shows as an unmatched leg.

**Q3 — How does the leg get matched later?** Nothing new is needed. Verified: `getCandidateTransactionsForMatching(bankAccountId)` returns every posted, unreconciled, unmatched row on the session's bank account with **no date window**, so a leg dated Dec 21 is offered for a Jan 2 bank line; the match route's only period test is on the bank line (`inStatementPeriod`, 409 `out_of_period`), not on the transaction; closing a session needs every **bank line** in the period matched, not every ledger row, so an unmatched leg never blocks a close. The copies group under "Match this batch" (`reconciliation-sweep-groups.ts`, keyed on `sweepLegTxnId`) on the Foundation account. Optional polish (not required): label the leg in the picker as a sweep (it currently shows only its generated memo, because `groupSweepCandidates` groups copies only). One real cost to document, not fix: a leg dated in month M whose bank line lands in month M+1 is unmatched at M's close, so M's monthly financial statement waits until it is matched (Gap 6).

**Q4 — Persist the instructions on the batch detail? YES, derived, no new column.** Amount = sum of the copies (already `totalCents`); from-account = the leg's `bank_account_id`; to-account = the copies' `bank_account_id` (all equal to the chosen destination; the leg and copies are locked, so it cannot drift); date = the sweep date; reference = the generated memo (`sweepLegMemo`) plus the date. `SweepBatchDetail` gains `fromAccount`, `toAccount` (name and last four, the same label the page already builds) and `bankStatus: 'waiting' | 'matched' | 'cleared'` derived from match/reconciled state of the leg. Show it (1) on the done screen immediately after posting, (2) in the batch dialog (opened from the register chip), and (3) recommended: a "Waiting for the bank transfer" list on the sweep page (batches whose leg has no match) so the instruction does not vanish when the tab closes; if the tech-lead sizes (3) out, it becomes B-232. No donor, party or memo in any of it (the summary component's no-person rule holds). Add a "Copy amount" button; 360px layout needs the card to stack. No email of the instructions.

**Q5 — Warn or refuse when Public Funds would go below zero? Recommend WARN, made loud, and repeated in the confirm step; do not refuse.**
- **Correction to the orchestrator's note:** a warning already exists. `evaluateSweepBatch` computes `postedFundRows` + `fundBalanceCents(openingBalance, rows)` for the source fund and pushes `exceeds_fund_balance` when `total > balance`, and `describeSweepWarning` renders it in the review panel's "Things to know" list as a **plain gray line** among other notes. Arithmetic on the user's numbers says it fired on the $916 sweep: the balance after was -$16.00, so before it was $900.00, and 916 > 900. So the defect is salience and placement (gray, mid-page, not repeated at the confirm step, no resulting figure), not absence. Whether it was *rendered* in production is unverifiable by me; it is not needed to decide.
- Why warn and not refuse: gifts legitimately remain sweepable while their dollars have been spent (`SWEEP_FIFO_LINE`, the closeout marker, DECISION-126's whole FIFO premise); the club may have spent Public Funds money and the Foundation owns the gift regardless; a refusal needs an override, and the only override that exists is the minute/reason/manage friction the user just removed; and the books reality after a refusal would still be a gift that belongs to the Foundation sitting in Public Funds.
- Rule: use the same **posted balance of the Public Funds fund** (opening + posted income - posted expense; `pending` and `rejected` excluded), compute `balanceAfter = balance - total`, warn when `balanceAfter < 0`. Put the figures in the warning: "Public Funds is $900.00. This sweep is $916.00. After it, Public Funds will be -$16.00." Show it as an amber alert above the gift list in review (same style as the sent-statement notice), repeat one sentence in the ConfirmDialog description so it is read at the moment of commitment, include `balanceBeforeCents`/`balanceAfterCents` in the `sweep_batch_created` audit note and in `reviewSignature` (already covered through `warnings`). Do not add it to the board email (DECISION-130 limits that body to count, total, date, fund names).
- Recommended companion (cheap, `accountBookBalance()` exists): a second non-blocking line when the leg would take the **from bank account's** book balance below zero, because the new flow tells the treasurer to move real cash. If sizing is tight, B-234.
- Do not touch the -$16 itself: production books are changed only through audited app paths on the user's explicit instruction (CLAUDE.md rule 10); this feature does not fix it, it prevents the silent repeat.

## Permissions

- **Permission(s):** no new key. `ledger.record` builds and posts (unchanged), `ledger.manage` voids, marks "already handled", and (default kept) sweeps prior-year gifts. The work-log header guess "existing `ledger.record` covers this" is confirmed.
- **Default roles:** unchanged (`admin`, `treasurer` hold both; `board_member` per existing bindings). Nothing binds `ledger.approve` here. No migration is needed for permissions.

## Gaps the Request Didn't Address

1. **The date semantics flip.** Today a sweep is "recorded after the money moves", so `future_date` is refused and the guide says "write the check first" (`itemized-sweep-section.tsx` step 1, `SWEEP_ERROR_COPY.future_date`, `zeffy-fund-routing-section.tsx`, `books-register-section.tsx` 149 and 162-165, the Move dialog "Once the money has actually been moved..."). In the new flow the entries come first. Keep the sweep date default = today and the future-date refusal (the entry date is the day it is booked); keep back-dating for catch-up of money that already moved. Rewrite every sentence above; the done-screen instruction must say "do this today so the dates agree".
2. **"Record sweep now" after a Move now lands in Held back.** Cross-entity Move (DECISION-112) *requires* an unreconciled, unmatched row, so a freshly moved gift can never be bank-confirmed at the moment of the follow-through. Suggested resolution: keep the deep link, but the held-back note says "Match it to its bank deposit in reconciliation, then sweep"; update the Move success copy to say so. No override.
3. **Test fixtures.** `e2e/ledger-sweep-batch-api.spec.ts`, `-batch-ui.spec.ts`, `-builder.spec.ts` and the unit suites build gifts that are neither matched nor reconciled and type `#sweep-bank-amount` / `#sweep-board-minute`; all need a matched/reconciled fixture and the new flow. QA scope, not a user question.
4. **Empty state.** "No gifts are waiting to be swept. When a gift is recorded in Public Funds, it appears here." becomes wrong (gifts exist but are unmatched). Needs two states: nothing to sweep, versus "N gifts are waiting for their bank deposit to be matched" with a link to reconciliation (the Held back section carries the detail).
5. **Which bank account.** The leg posts on the chosen from-account but nothing checks it against the account the gifts were deposited into (gift `bank_account_id` may be a different account, or null for a cash gift). With no typed amount there is no other tripwire. Resolution: default the from-account to the gifts' common account; if the selected gifts span accounts or differ from the chosen from-account, show a non-blocking warning (B-233 if not in this increment).
6. **Month-end straddle.** A leg dated in month M whose real transfer clears in M+1 leaves an unmatched leg at M's close, and the monthly Statement of Financial Condition appears only when every posted transaction on or before month-end is reconciled, so M's statement waits. Document in the guide ("make the transfer the same day"); no code.
7. **Entries before money.** If the transfer is never made, the Foundation's books overstate cash until someone notices. The "Waiting for the bank transfer" list (Q4 item 3) and the batch dialog's "Not yet matched" line are the reminder; void is the undo. State plainly in the done screen: "The entries are recorded. The money has not moved until you make the transfer."
8. **Stale tabs and the deploy.** A builder tab open across the deploy posts `bankAmountCents`, `boardMinute` and maybe `priorYearReason`. If the parser keeps rejecting unknown keys the user sees an opaque `invalid_body`. Recommended: the create parser ignores those three legacy keys for this release (never acts on them); decide in Phase 3. Also the route comment and the builder status text still mention approvers and "while the board is told" (stale since DECISION-130) and should be cleaned in the same change.
9. **Audit.** The `sweep_batch_created` note is now the only trace of intent: add `balanceBeforeCents`, `balanceAfterCents`, counts of reconciled versus matched-in-open-session gifts, `priorFiscalYear`, and the `expectedTotalCents`. Under-threshold sweeps notify nobody (DECISION-130 accepts that); the audit row is the trace.

**Brand and microcopy checks for Phase 3:** cards `rounded-2xl`, buttons `rounded-lg`, the confirm goes through `<ConfirmDialog>` (not destructive), copy says "emailed", never "delivered", and "posted", never "approved"; no donor name anywhere in the instructions card. Mobile: the confirm dialog, the instruction card and the held-back list must work at 360px (existing list is cards below `xl`).

## Adversarial pass

- **Redirect targets:** none new; the `?sweep=` preselect is already UUID-filtered. No `callbackUrl`.
- **State-machine shortcuts:** the gate must live in `classifySweepRow` evaluated under the source lock; a direct POST of unmatched ids must be refused exactly like the UI would. Preview and create share the evaluator, so `canPost` cannot say go to what create refuses. A gift unmatched *after* the sweep posts is harmless (void is what it blocks).
- **Enumeration:** admin-only, `ledger.record`-gated routes; unchanged.
- **Input boundaries:** keep `no_rows`, 200 cap, `duplicate_ids`, `invalid_id`, the int4 `total_too_large` (today folded into `checkSweepTotal`, easy to lose when that function is deleted), and the date parser. `expectedTotalCents`, if added, is an integer in range or 400.
- **Self-targeting:** any `ledger.record` holder can post any sweep to the Foundation, including their own gifts' money; with the attestations gone the controls are the bank-confirmed gate, the audit note, the over-threshold board@ email, and void. Consistent with DECISION-130's stated consequence; call it out in DECISION-133 rather than re-litigating.
- **Double submit:** the post controller's lock and the partial unique index stay; the verification preview for unknown outcomes stays.
- **Stale view:** covered by `expectedTotalCents` and the drift check.

## Out of Scope (confirm with user)

- Changing or deleting the void flow, closeouts, the Foundation copy rows, acknowledgments, the board@ notice (all named as staying).
- An email of the bank instructions; a reminder email when the transfer is not matched after N days (B-232 territory).
- Auto-creating the leg's bank match, or any automatic transfer.
- Correcting the -$16.00 Public Funds balance or the $916 sweep already posted (production books; audited app paths on the user's instruction only).
- A read-only history of past sweeps for the board (cf. B-217).
- Removing `board_minute` or `ledgerTxnCosigns` columns (schema untouched, same posture as DECISION-130).

## Open Questions (none blocking; defaults adopted)

1. **Where is the earlier ruling?** The message says it was ruled earlier, but I could find no record (see above). If it is in meeting minutes or an email thread, tell me the date and DECISION-133 will cite it; otherwise DECISION-133 cites the 2026-12-21 message. Does not change the build.
2. **Prior-year gifts:** default adopted = keep the `ledger.manage` requirement, drop only the reason. Say so if you want the permission requirement gone too (it widens who can add a past-period gift to the Foundation's books).
3. **"Reconciled":** default adopted = a gift counts once its deposit is matched to a bank line (even before the month's session closes) or the row is reconciled. Say so if you want closed-session only.
4. Preference defaults adopted without asking: two-step flow kept (select, then review with a final confirm, since the review still shows per-gift Foundation category and receipt state); the sweep date and two accounts stay on the review step, pre-filled; `expectedTotalCents` added as a server stale-view guard; warn (not refuse) on negative Public Funds; legacy request keys ignored for one release.

## Production facts: Verify-First block (non-blocking)

The orchestrator runs this read-only against production with an explicit `branchId`, counts and cents only, and pastes the result under "Production facts (orchestrator, 2026-12-21)" directly below this section. **Why it matters:** the Q1 gate empties the sweep list for any gift not matched or reconciled; this says how many of today's candidates that is, so Phase 3 knows whether launch day needs a "reconcile first" note.

```sql
WITH g AS (
  SELECT t.id, t.amount_cents,
         (t.reconciled OR t.reconciled_session_id IS NOT NULL) AS rec,
         EXISTS (SELECT 1 FROM ledger_reconciliation_matches m WHERE m.transaction_id = t.id) AS matched,
         (t.bank_account_id IS NULL) AS no_bank
  FROM ledger_transactions t
  JOIN ledger_funds f ON f.id = t.fund_id AND f.kind = 'activity' AND f.is_active
  WHERE t.flow = 'income' AND t.status = 'posted'
    AND t.transfer_group_id IS NULL AND t.sweep_leg_txn_id IS NULL AND t.dues_payment_id IS NULL
    AND NOT EXISTS (SELECT 1 FROM ledger_transactions c WHERE c.swept_from_txn_id = t.id AND c.status <> 'rejected')
    AND NOT EXISTS (SELECT 1 FROM ledger_sweep_closeouts sc WHERE sc.txn_id = t.id)
)
SELECT
  COUNT(*) FILTER (WHERE rec)                        AS reconciled_n,
  COUNT(*) FILTER (WHERE NOT rec AND matched)        AS matched_open_n,
  COUNT(*) FILTER (WHERE NOT rec AND NOT matched)    AS neither_n,
  COALESCE(SUM(amount_cents) FILTER (WHERE NOT rec AND NOT matched), 0) AS neither_cents,
  COUNT(*) FILTER (WHERE no_bank)                    AS no_bank_account_n
FROM g;
```

| Outcome | Recommendation |
|---|---|
| `neither_n` = 0 | Ship as designed; no launch note. |
| `neither_n` > 0 | Ship as designed (they are exactly the gifts the user does not want swept yet); release notes and the empty-state copy say "match them in reconciliation first". If any are old seed rows that were never reconciled, the treasurer marks them "already handled" (manage, existing path) or reconciles them; **no override is built**. |
| `no_bank_account_n` > 0 | These can never be matched on a session; Phase 3 decides whether a gift with no bank account is held back with its own note (recommended) or exempt. |


**Production facts (orchestrator, 2026-12-21, read-only SELECT via `PROD_DATABASE_URL`, counts only):** reconciled_n = 2, matched_open_n = 0, neither_n = 0, neither_cents = 0, no_bank_account_n = 0. Every unswept Public Funds gift today is already reconciled, so the Q1 gate removes nothing on launch day; no "reconcile first" note is needed.

## Proposed backlog text (the orchestrator files these; IDs B-232 onward are reserved)

> **B-232 — "Waiting for the bank transfer" list on the sweep page, and an optional reminder.** After the entries-first sweep, a batch whose leg is not matched to a bank line is an unmade or unconfirmed transfer. List those batches (derived, no column) at the top of `/admin/ledger/sweep` with the instruction card and age; consider an email nudge after N days. File only if Phase 3 sizes the list out of this increment.
> **B-233 — Check the gifts' bank account against the sweep's from-account.** Warn (later: refuse) when selected gifts were deposited into a different Club account than the one the leg posts on, or have no bank account; default the from-account from the gifts. File only if not delivered in this increment.
> **B-234 — Second non-blocking warning when the sweep leg would overdraw the from bank account's book balance** (`accountBookBalance()` exists). File only if not delivered in this increment.

## Proposed DECISION-133 (for tech-lead to file at Phase 3)

> **DECISION-133: An itemized sweep is recorded entries-first from bank-confirmed gifts, with no typed bank amount, board minute or prior-year reason.** Status: Proposed. Date 2026-12-21. Approved by the user (Chris Henson, treasurer) on 2026-12-21 as the user's decision; no board vote or minute. Supersedes DECISION-126 item 5's typed-confirmation clause and item 6's "required reason"; DECISION-058's board-minute-on-Sweep citation (for itemized sweeps); the "recorded after the money moves" premise of the sweep guide. Decision: (1) sources must be bank-confirmed (reconciled or matched), enforced by `classifySweepRow` under the source lock (`not_in_bank`); (2) total derived, displayed, and guarded by a client-sent `expectedTotalCents`; (3) no minute, no reason, `board_minute` NULL on new rows, columns kept; (4) `ledger.manage` still gates prior-year gifts (default); (5) a Public Funds balance below zero after the sweep is a prominent warning in review and confirm and is audited, never a refusal; (6) the done screen and batch detail carry derived bank-transfer instructions; (7) board@ notice, void, closeouts, copies and acknowledgments are unchanged. Consequences: attestation controls are replaced by a trace (audit note, over-threshold board@ email, void), the transfer now follows the books so an unmade transfer is an unmatched leg to void, and a Move's follow-through sweep waits for its deposit to be matched.

## Handoff notes for Phase 2/3

- **Files this touches (for the architect):** `src/lib/ledger-sweep.ts` (parsers, codes, copy, classifier input, `SweepBatchDetail`, `SweepPreviewResponse`), `src/lib/ledger-sweep-batch.ts` (evaluate, create, audit note, detail), the three route files under `src/app/api/admin/ledger/sweep-batches/`, `sweep-batch-builder.tsx`, `sweep-review-panel.tsx`, `sweep-builder-logic.ts`, `sweep-batch-dialog.tsx`, `sweep-batch-summary.tsx`, the sweep page, guide sections (`itemized-sweep-section`, `zeffy-fund-routing-section`, `books-register-section`), the Move dialog copy, three e2e specs and the unit suites. No schema change, no migration expected (0119 stays unused unless Phase 3 finds one).
- **Invariants to honor:** one evaluator for preview and create; `ledger-sweep-batch.ts` is the only writer of the pointer columns; exhaustive copy records (a removed code is a compile error, which is the safety net for the deletion); source-scan tests that pin fund-name literals and `sendEmail` routing; `exceedsNoticeThreshold` stays the one `>`; the notifier stays `not_needed | queued | failed` and not a durable-claim path.
- **Not changed:** `FEATURES`, `schema.ts`, the email notifier, void, closeouts, acknowledgments, the copy rows' category/donor mapping.

---

# Phase 2 — Architectural Review (architect)

**Owner:** architect
**Status:** complete
**Date:** 2026-12-21

## Verdict

**Approved with suggestions.** The shape is right: no schema, no migration, no new dependency, no new route, no new `FEATURES` key, no new top-level module. Every change lands in files that already own the concern, and the single classifier (`classifySweepRow`) stays the one place a gift is accepted or refused. The "suggestions" below are binding rulings for Phase 3 where marked **MUST**; the rest are recommendations. Nothing sends the pipeline back to Phase 1.

Orchestrator rulings adopted as given: DECISION-133 cites the user's 2026-12-21 message; `ledger.manage` kept for prior-year gifts with the reason dropped; "in the bank" = reconciled OR matched (open session counts); warn, never refuse, on Public Funds going negative; instructions derived, no new column. Reserved: DECISION-133, B-232 onward. **Migration 0119 is not needed and is released** (0118 stays with the concurrent reimbursement pipeline).

## Placement

### Where each new piece goes (carrier = `src/lib/ledger-sweep.ts`, pure, client-safe, zero runtime `@/lib/db`; server = `src/lib/ledger-sweep-batch.ts`)

| Piece | Home | Why |
|---|---|---|
| `not_in_bank` row refusal | **Carrier**: new member of `SWEEP_ROW_REFUSALS`, an `inBank: boolean` fact on `SweepClassifyInput`, its entry in `SWEEP_ROW_REFUSAL_COPY` | Preview, create and the candidate list all call `classifySweepRow`; putting it anywhere else would let the page list what create refuses. The exhaustive copy record forces the held-back copy at compile time. **Position: after `closed_out`, before `no_category`** (done states first, then "not yet in the bank", then data-quality refusals). |
| Computing `inBank` | **Server**, one helper in the batch module: `isTransactionReconciled(row) \|\| facts.matchedIds.has(row.id)` | `isTransactionReconciled` already exists in `ledger-transaction-lock.ts` (client-safe; it imports the carrier, so the carrier cannot import it back: a cycle). `loadSweepFacts` already loads `matchedIds`, so **no new query**. The rows are the ones locked `FOR UPDATE`, so `reconciled` / `reconciled_session_id` are read under the lock on create. |
| Refusal enforced on create | Free: create runs `evaluateSweepBatch(tx, ..., lock: true)` and any refusal other than all-`already_swept` / all-`manage_required` already answers **409 `rows_refused`** with the per-row codes. A hand-built POST of unmatched ids gets exactly that and writes nothing. | No route change. Add a route test and an e2e for it. |
| `total_too_large` (kept) and the new stale-view guard | **Carrier**, two pure functions replacing `checkSweepTotal`: `sweepTotalFits(derived)` (the int4 bound, `<= SWEEP_INT4_MAX`) and `checkExpectedTotal(derived, expected)` returning `ok \| total_too_large \| total_changed`, overflow checked **first** | The bound is currently spelled three times (`checkSweepTotal`, the evaluator's `canPost`, the builder's `canSubmitSweep`). One definition now: the evaluator's `canPost` and the builder both call `sweepTotalFits`; create calls `checkExpectedTotal`. This is the duplication rule applied before it bites. |
| `expectedTotalCents` | **Carrier** request type and parser: **required on create, absent on preview** (preview echoes the derived total anyway). Positive integer within int4, else 400 `invalid_amount` (code kept, copy rewritten, see ruling 4). `total_changed` is a new `SweepErrorCode`, **HTTP 409**, body carries `derivedCents` and `expectedCents` (rename `typedCents`). | A mismatch is a state conflict, same family as `rows_refused`. |
| Create-time check order | **Server**: row refusals (409) → `no_rows` → `tier === "manage" && !callerCanManage` (403) → overflow → `total_changed` (409), all inside the lock transaction, before any insert | Unchanged skeleton; only the reason check and `checkSweepTotal` are removed. |
| Derived `bankStatus`, from and to account labels on `SweepBatchDetail` | **Type in the carrier; computed in `getSweepBatchDetail` (server)**. `fromAccountLabel` = leg's `bank_account_id`, `toAccountLabel` = the copies' `bank_account_id`, both via one select on `ledgerBankAccounts`. `bankStatus: "waiting" \| "matched" \| "cleared" \| null` (null for a non-posted legacy leg): `isTransactionReconciled(leg)` → cleared; else a match row exists (`listMatchedTransactionIds`) → matched; else waiting. **Leg only**; copies' matching is the Foundation side and stays in reconciliation ("Match this batch"). | Same executor, same reads void already does. No column, no schema. The detail route is gated to any of view/record/manage/approve; bank account names are already shown to `ledger.view` on every register, so this widens nothing. Still no party, memo or donor. |
| The instruction text (amount, from, to, date, reference) | **Carrier**, one pure function `describeBankTransfer({ totalCents, count, sweepDate, fromLabel, toLabel })` returning structured lines | The done screen (client knows the chosen account labels and the 201 body) and the batch dialog (from `SweepBatchDetail`) must say the same thing. Two spellings of the same instruction is the exact failure the duplication rule exists for. Reference = `sweepLegMemo(count)` plus the date. |
| Bank account label string | **`src/lib/ledger.ts`**: one `bankAccountLabel({ name, last4 })`, used by the sweep page and `getSweepBatchDetail` | `` `${name} (…${last4})` `` is already hand-spelled five times (sweep page, new-reconciliation-session-form, transaction-form x3). Do not add a sixth and seventh; migrating the other four is B-236 (no behaviour change, not this increment). |
| Negative-balance figures | **Server** computes once in the evaluator (the `postedFundRows` + `fundBalanceCents` read already there, currently skipped when the total is 0 and only used for the comparison); **carrier** type: `SweepPreviewResponse.fundBalance: { beforeCents, afterCents } \| null` (null when `count === 0`), and the existing `exceeds_fund_balance` warning's payload becomes `{ beforeCents, afterCents }`. The warning is what the amber alert reads; the figures are what the confirm dialog always prints. **The UI never recomputes `afterCents < 0` itself.** | The condition `total > balance` is algebraically `after < 0`, so the warning keeps its meaning and only its salience, position and figures change. The audit note reads the same two numbers. `reviewSignature` must include `fundBalance` so a balance that moves between review and post shows the drift message. |
| Signed money | **Carrier**: a signed formatter (`-$16.00`) exported once; builder-logic's `formatSweepMoney` re-exports it instead of owning a second copy | **Defect trap, not a nicety:** both `moneyText` (carrier) and `money` (builder-logic) use `Math.abs`, so a negative balance prints as `$16.00`. The existing warning already misprints a negative balance today. A unit test must pin `-$16.00`. These two formatters are also a duplicate pair; collapse them while touching it. |
| Legacy-key tolerance | **Carrier** parser: one named constant `LEGACY_IGNORED_KEYS = ["bankAmountCents", "boardMinute", "priorYearReason"]` accepted by both parsers, **never read, never validated, never persisted** | See ruling 5. |
| The in-bank gate's SQL | **None.** | See "In-bank predicate" below. |
| "Waiting for the bank transfer" list | **Deferred to B-232**, not this increment | See ruling 8. |
| Transfer instruction card | New client component `src/components/admin/ledger/sweep-transfer-instructions.tsx` (`'use client'`, interactive copy), rendered by the builder's done screen **and** `sweep-batch-dialog.tsx`; props are the carrier's `describeBankTransfer` output only | One component, two mounts. Cards `rounded-2xl`, stacks at 360px. |

### Server vs Client

- Everything pure stays in the carrier; the page, routes and `getSweepBatchDetail` stay server; the builder, review panel, dialog and the new instruction card are already (or are) `'use client'` for state, `ConfirmDialog` and clipboard. The sweep page stays a Server Component with its own `auth()` + `hasFeature()` (unchanged).
- Routes: no new route, no new handler. The three existing sweep-batch routes change only their parse and header comments. They keep opening with `authorizeSweep([...])` (scan-pinned).
- `ConfirmDialog` already exists in the builder (`description` is a `ReactNode`); the confirm sentence and the negative-balance sentence extend it. Not destructive.

### Dependencies

None. Evaluated and rejected: nothing to evaluate. **Reuse, do not add, a clipboard component:** `src/components/members/copyable-amount.tsx` already does click-to-copy with a sonner toast, but it copies the displayed string (`$916.00`, with the dollar sign and thousands comma), which a bank amount field will not want. Give it an optional `copyText` prop (backward compatible; its one existing caller is unchanged) and mount it from the instruction card with `copyText="916.00"`. If the cross-surface import (admin importing from `components/members/`) is distasteful, move it to `components/ui/` as a pure rename; either is fine, a second clipboard component is not.

### In-bank predicate: is it one shared SQL fragment? (asked)

It does not need to be SQL. `listSweepCandidates` selects posted, unswept, un-closed-out income in SQL and then **classifies every row in memory** through `classifySweepRow`; `evaluateSweepBatch` does the same over the locked rows. Both read the same `loadSweepFacts`. So the single definition is one in-memory expression over `LedgerTransaction` + `matchedIds`. **MUST NOT** add a SQL `WHERE reconciled OR EXISTS (match)` to `listSweepCandidates` for "performance": that would be a second spelling of the rule, and it would also hide not-yet-matched gifts from the held-back list, which is where the user is told what to do. The other places that mention matches (`getCandidateTransactionsForMatching`, `ledger-duplicate-candidates.ts`, the report query) test the inverse (unreconciled AND unmatched, for the picker) and stay as they are.

**Related duplication to fix in passing (cheap, same files):** the row-to-classifier-input literal (about 12 fields) is hand-copied in `evaluateSweepBatch` and again in `listSweepCandidates`. Adding `inBank` to both is the moment drift happens. Extract one `toClassifyInput(source, facts)` in the batch module and call it from both. And `getSweepBatchDetail` and `voidSweepBatch` each spell `r.reconciled || r.reconciledSessionId !== null` inline instead of calling `isTransactionReconciled`; switch them while adding the new `bankStatus` read (that makes four consumers of one predicate, zero spellings).

### Reconciliation picker and sweep groups: no change (asked)

Verified in code. `getCandidateTransactionsForMatching(bankAccountId)` returns every posted, `reconciled = false`, unmatched row on the session's account with **no date window**, so a leg dated Dec 21 is offered for a January bank line; the match route's period test is on the **bank line** (`inStatementPeriod`, 409 `out_of_period`), not the book row; closing needs every bank line matched, not every book row. The copies group on `sweepLegTxnId` (`reconciliation-sweep-groups.ts`) on the Foundation account. A posted-but-unmade transfer shows up at the next Club reconciliation as an **outstanding payment** in `reconciliation-outstanding.ts` (it is fed by the same candidate list and flags items from an earlier period), which is the existing backstop for Phase 1 Gap 7. Out of scope: labelling the leg as a sweep in the picker (it would need a derived `isSweepLeg`, never string-sniffing the memo); that goes in B-232.

## Invariants Touched

- **DECISION-126 item 5 (Total) amended.** "The typed bank amount is a confirmation that must equal it exactly" is superseded by the displayed-total guard (`expectedTotalCents`, 409 `total_changed`). Derived-from-locked-rows, one claim per source under `FOR UPDATE` in id order, the partial unique index, the 200 cap, `total_too_large` and "destination resolved from the database" **stand**.
- **DECISION-126 item 6 (Period verdict) amended.** "in a prior fiscal year only at `ledger.manage` **with a required reason**" loses the reason; the permission, `period_filed`, `gift_after_sweep` and the sent-statement warning stand.
- **DECISION-126 item 1 (Shape) amended:** the leg no longer "keeps the board minute"; legs and copies of new batches carry `board_minute = NULL`. Historical batches still show theirs (`sweep-batch-summary.tsx` prints it only when present; consider labelling it "(historical)", precedent in the reimbursement pages).
- **DECISION-058** "board-minute-on-Sweep creation citation stands": superseded for itemized sweeps (the lump path is already closed by `use_sweep_batch`). Its header sentence needs the cross-reference.
- **DECISION-130 unchanged and re-pinned:** the notifier stays `not_needed | queued | failed`, awaited after the commit, isolated, not a durable-claim path; `exceedsNoticeThreshold` stays the one `>` (the new `fundBalance` figures never go in the board email: its input type has no such field); the three-importer scan holds. With the minute gone, the audit note and void are the only trace for an under-threshold sweep (DECISION-130 accepted that).
- **`BOARD_MINUTE_MAX_LEN` single-definition scan (B-195): stays green and needs no scan edit.** It pins one `const` and the value 500, both in `ledger-approval.ts`. After this change its only live consumer is the budget-approvals route. The carrier drops its import and the `export { REASON_LIMITS, BOARD_MINUTE_MAX_LEN }` re-export keeps only `REASON_LIMITS`; `sweep-builder-logic.ts` drops its re-export; `sweep-review-panel.tsx` loses the field. **Fix the stale doc comments** in `ledger-approval.ts` (lines 6 and 13-16: "sweep creation citation", "the sweep module ... and the transaction form import it") and the `ledger.ts` ~1766 reference. Do not delete or move the constant.
- **Schema untouched.** `board_minute` is nullable (the lump Transfer and reimbursement writers already insert `null`), `ledgerTxnCosigns` and every decision column stay in `schema.ts` (`drizzle-kit push --force` would drop them). No migration, so no idempotency surface. Because `schema.ts` is untouched there is no `push` risk.
- **Single writer of the pointer columns** (`ledger-sweep-consolidation.test.ts`): unchanged; `buildSweepCopy` stays the one builder. Make the no-minute rule type-level: drop `boardMinute` from `SweepCopyContext` and make `SweepCopyValues.boardMinute` the literal type `null` (same style as `transferGroupId: null`), and omit it from the leg insert. Add a scan: no `.values(` / `.set(` call in the batch module names `boardMinute` (the existing `writeCalls` helper does this).
- **Permissions:** no new key; `ledger.record` builds and posts, `ledger.manage` voids, closes out and sweeps prior-year gifts. `sweepTier`, `manage_required` (row refusal and 403) and the "preview shows `manage` to a record-only caller" read **stay**; only the reason half goes. `callerCanManage` plumbing is untouched.
- **Fund names:** copy takes `FundLabels` (`fund-name-literal-scan.test.ts` bans the capital-A `Activity` literal in ledger surfaces). The negative-balance sentence and the confirm sentence must use `labels.activity`, never a typed fund name.
- **Brand/UX:** `ConfirmDialog` not `window.confirm`; cards `rounded-2xl`, buttons `rounded-lg`; copy says "posted"/"emailed", never "approved"/"delivered"; the instruction card carries no donor, party or memo.
- **CLAUDE.md** needs one short Key Features bullet for the entries-first itemized sweep (tech-lead edits it with DECISION-133; the existing bullets do not mention the typed amount or the minute, so nothing existing is wrong, but the DECISION-130 bullet's "kept on purpose" list still reads correctly).

## Notes (Phase 3 must honour)

**Rulings**

1. **One classifier, `not_in_bank` inside it, enforced under the source lock.** No client-only gate, no SQL pre-filter, no separate create-time check. Candidate list, preview and create must agree; add a test that asserts preview `canPost` and create's verdict agree for an unmatched row.
2. **"In the bank" = `isTransactionReconciled(row) || matched`** (legacy toggle, closed session, or a match row in any session). Per Phase 1 the strict closed-session variant is a one-line change to the same helper if the user prefers. A gift with no bank account that is not reconciled cannot be matched: it is simply `not_in_bank`; the held-back copy should say "Match it in bank reconciliation, or set its bank account on the entry first" (production has 0 such gifts). No override is built.
3. **The flag and warning that this gate makes unreachable are deleted, not left dead:** `not_matched_to_deposit` (row flag), `unmatched_sources` (warning) and their copy entries; the exhaustive records make the compiler list every consumer. Likewise remove `minute_required`, `total_mismatch`, `needsReason`, `typedBankAmountCents`, `differenceCents`, `describeBankDifference`, the builder's `#sweep-bank-amount` and `#sweep-board-minute` fields and `CREATE_CODE_KIND` entries. **Keep** `reason_required` (void, closeout and `parseSweepCloseoutBody` use it) and `invalid_amount`.
4. **`expectedTotalCents` is required on create** and is the total of the **latest preview** (the post controller re-previews first, so it is the one just re-checked), not anything typed. A missing, non-integer or out-of-range value is 400 `invalid_amount`, whose copy is rewritten to something a stale tab can act on ("The total on this page is out of date. Reload the sweep page and review it again."). No new code for "missing". `total_changed` is a new code: add it to `CREATE_CODE_KIND` as a **refresh-type** outcome and give `interpretCreateFailure` its own message and re-preview, because today the `refresh` branch hard-codes the `rows_refused` copy and would mislabel it.
5. **Legacy-keys tolerance for one release is sound, with conditions.** Safe because the keys are an allow-list entry only: ignored without validation (a garbage `bankAmountCents` must not 400), never read, never written (a test posts `boardMinute: "x"` and asserts the insert holds `null`), never logged. A stale tab then gets a clear 400 `invalid_amount` instead of an opaque `invalid_body`. Do **not** alias `bankAmountCents` to `expectedTotalCents` (that would keep the typed-amount concept alive under another name). A stale tab that receives a code it does not know falls to its `verify` path, which re-previews and tells the user to check the registers: safe and untidy, accepted. **Time-box it:** a comment with the removal release on the constant, and B-235 to delete it.
6. **Negative balance: warn, loudly, in two places, never refuse.** Amber alert above the gift list (reuse the sent-statement notice style), driven by the server's `exceeds_fund_balance` warning; and one sentence in the `ConfirmDialog` description that always prints "after this, {labels.activity} will be {signed after}". The audit note carries `balanceBeforeCents` / `balanceAfterCents`. Signed formatter per the placement table. Handle `before` already below zero ("is already -$X").
7. **Audit note** (`sweep_batch_created`, written in the create transaction, `recordLedgerAuditNote`, free-text `details` shrinks to the fixed sentence with no user text): add `expectedTotalCents`, `balanceBeforeCents`, `balanceAfterCents`, `priorFiscalYear` (boolean from `tier === "manage"`; replaces the free-text "Prior-year reason"), `reconciledCount` and `matchedOpenCount` (how many accepted gifts were in the bank by each route), keep `tier`, `fiscalYears`, `sentStatementMonths`. `ledger-audit-notes.ts` lists the action names only, so no vocabulary change; update `ledger-sweep-batch.test.ts`'s note assertion.
8. **"Waiting for the bank transfer" list: defer to B-232.** Reasons: (a) the user asked for select, confirm, entries, instructions; the done screen and the batch dialog (reachable from the register chip) satisfy it, and the instructions are derived so they never go stale; (b) the existing outstanding-payments list in reconciliation is the backstop for an unmade transfer; (c) it needs a new read export, a new pinned import name on the sweep page (`ledger-sweep-consolidation.test.ts` pins the three names and the importer count of 6), a new component and e2e, on top of an increment that already touches the carrier, the batch module, three routes, about eight components, three guide sections, the Move dialog copy, three e2e specs and roughly ten unit suites; (d) it can be added later with no migration. When built, it is a read export beside `listSweepCandidates` plus an updated scan; do not put it in the page.
9. **The from-account warning (Phase 1 Gap 5) is in scope as a non-blocking warning only.** The instruction card now tells the treasurer which account to move money from; if the selected gifts were deposited elsewhere, that instruction is misleading and nothing else catches it. The data is already in memory (`source.bankAccountId` on the locked rows); the evaluator needs `sourceBankAccountId` added to `SweepEvalInput`. Add one `SweepWarning` variant (exhaustive copy forces the text). Defaulting the from-account from the gifts and refusing a mismatch stay in B-233; the from-account book-balance warning stays in B-234. If Phase 3 sizes the warning above about 30 lines, move it to B-233 and say so; it is a suggestion, not a gate.
10. **Date semantics.** Keep the `future_date` refusal and the Eastern-date default (`gift_after_sweep` and the monthly-statement coupling both depend on the sweep date being a real booking date). Rewrite every "recorded after the money moves" sentence to "booked today; make the transfer today": `SWEEP_ERROR_COPY.future_date`, the comment in `parseSweepPreviewBody`, `sweep-builder-logic.ts` `isFutureSweepDate`, `itemized-sweep-section`, `zeffy-fund-routing-section`, `books-register-section`, the Move dialog ("Once the money has actually been moved ..." and its `Record sweep now` hint, which must now say the gift has to be matched in reconciliation first). The guide must state the month-end straddle (Gap 6): a leg dated in month M that clears in M+1 holds M's Statement of Financial Condition until it is matched.
11. **Stale text to clean in the same change** (Phase 1 Gap 8): the create and preview route header comments (approver, `pending`, "status `pending` iff above threshold"), the `maxDuration = 60` comment (keep the constant: a scan pins it and the notifier awaits Resend), the builder's "while the board is told" status text, `sweepTierLine`'s `statusLine`, and `SweepCopyContext`/`SweepCopyValues` prose in the carrier header.
12. **Held-back list and empty state** (Gap 4): the held-back note for `not_in_bank` links to the reconciliation area; two empty states ("nothing to sweep" versus "N gifts are waiting for their bank deposit to be matched"). `?sweep=` deep links from the Move dialog land in held-back, by design.

**Tests that pin current behaviour and must be rewritten (QA scope is the unit suites named in the Phase 3 design, delivered by the implementer):**
- `src/lib/ledger-sweep.test.ts`: the ordered `SWEEP_ROW_REFUSALS` and `SweepErrorCode` lists (lines ~437 to 438 contain `minute_required` and `total_mismatch`), `checkSweepTotal`, the three parse tests (`minute_required`, typed amount, `priorYearReason`), and the fixture at ~507 with `bankAmountCents`.
- `src/lib/ledger-sweep-batch.test.ts` (about 25 `createSweepBatch` calls carry `boardMinute` and `bankAmountCents`; its source fixtures are neither matched nor reconciled, so every fixture needs an in-bank state, and `not_in_bank` needs its own cases including the lock-time one), plus the `sweep_batch_created` note assertion (~631 to 640) and the typed-amount preview cases (~736 to 752).
- Route tests for create and preview; `sweep-builder-logic.test.ts` (`canSubmitSweep`, `sweepTierLine`, `describeBankDifference`, `total_mismatch`, `minute_required`, the post-controller body), `sweep-batch-builder.test.tsx`, `sweep-batch-dialog.test.tsx`, `sweep-batch-summary.test.tsx`, `move-transaction-dialog.test.tsx`.
- `ledger-sweep-consolidation.test.ts`: unchanged assertions stay true; **add** the no-`boardMinute`-in-writes scan, and keep the page-imports-three-names pin (it changes only if B-232 is pulled in, which this review advises against).
- e2e: `ledger-sweep-batch-api.spec.ts` (`bankAmountCents` at 162, `total_mismatch` at 254), `ledger-sweep-batch-ui.spec.ts` (121), `ledger-sweep-builder.spec.ts` and `ledger-large-payment-notice.spec.ts`: gift fixtures must be matched or reconciled first, and the UI flow loses the two typed fields. `ledger-approval.test.ts` (BOARD_MINUTE_MAX_LEN) needs no change.

**Residual risks to state in DECISION-133 (not re-litigate):** any `ledger.record` holder can post any sweep with no attestation (controls are the in-bank gate, the audit note, the over-threshold `board@` email, and void); entries precede money, so an unmade transfer is an unmatched leg to void; a Move's "Record sweep now" follow-through waits for the deposit to be matched.

## Proposed DECISION-133 refinements (tech-lead files; the architect drafts only)

Add to Phase 1's draft: (a) supersedes DECISION-126 **item 1's** "board minute" clause as well as items 5 and 6; (b) `board_minute` is NULL on new sweep rows, column kept; (c) the stale-view guard is `expectedTotalCents`, 409 `total_changed`; (d) the legacy create keys are accepted and ignored for one release (B-235); (e) the gate is evaluated in memory by the one classifier, never in SQL; (f) `exceeds_fund_balance` carries before/after and prints a signed amount. Add to **DECISION-058's header** (after "stand"): "the board-minute-on-Sweep citation is superseded for itemized sweeps by DECISION-133".

## Proposed backlog text (the orchestrator files; reserved IDs B-232 onward)

> **B-232** (confirms Phase 1's text) — "Waiting for the bank transfer" list on `/admin/ledger/sweep`: batches whose leg is unmatched, with the instruction card and age; optional reminder email after N days; optionally label the leg as a sweep in the reconciliation picker via a derived `isSweepLeg` (never memo sniffing). Read export beside `listSweepCandidates`; update the page-imports pin.
> **B-233** — Default the sweep's from-account from the selected gifts' deposit account and refuse (rather than warn on) a mismatch; extends the non-blocking warning shipped in this increment.
> **B-234** — Second non-blocking warning when the leg would take the from bank account's book balance below zero (`accountBookBalance()` exists).
> **B-235** — Remove `LEGACY_IGNORED_KEYS` from the sweep create/preview parsers one release after this ships.
> **B-236** — Replace the four remaining hand-spelled `name (…last4)` bank account labels (`new-reconciliation-session-form.tsx`, `transaction-form.tsx` x3) with the shared `bankAccountLabel()` added here.

## Handoff to Phase 3

- Implementer split: this is a coupled server-plus-client change over one carrier type surface. Because `tsc` drives most of it (exhaustive records), specialist split is cheap: **api-developer** (carrier, batch module, three routes, unit suites) then **ux-developer** (builder, review panel, dialog, instruction card, `CopyableAmount` prop, guide sections, Move dialog copy, e2e). No database-admin step.
- Phase 3 must open with "Rulings that differ from Phase 1/2": the differences from Phase 1 are (i) migration 0119 released, (ii) the waiting list deferred to B-232 although Phase 1 recommended it, (iii) `expectedTotalCents` required on create rather than "recommended", (iv) the from-account warning pulled into scope, (v) the signed-money formatter and the `isTransactionReconciled` consolidation.
- Migration numbers: none proposed, so nothing tentative to re-derive.

---

# Phase 3 — Technical Design (tech-lead)

**Owner:** tech-lead
**Status:** complete
**Date:** 2026-12-21
**Reserved IDs (as renumbered by the orchestrator after main shipped v1.107.0):** DECISION-133; backlog B-233 onward. Phase 1 and Phase 2 above name the deferred items B-232 to B-236; **read each as one higher** (waiting list B-233, from-account default B-234, from-account book balance B-235, legacy-key removal B-236, bank-label migration B-237). The earlier text is left as written.

## Rulings that differ from Phase 1/2 (read first)

Everything not listed here is as Phase 2 ruled (nine rulings, five MUST) and is not re-argued.

1. **Migration 0119 is released; no `schema.ts` change.** (Phase 2 agrees; Phase 1 left it open.) There is no database-admin step.
2. **`total_changed` gets its own client outcome, not the `refresh` branch.** Phase 2 ruling 4 said "refresh-type". The existing `refresh` outcome clears the selection and sends the treasurer back to the list, which is wrong for a total that merely moved. New `CREATE_CODE_KIND` value `"stale"`, new `CreateFailure` and `PostResult` kind `stale_total`: the builder keeps the selection, shows the message with both figures, and re-previews in place. It re-arms the post controller (nothing was written).
3. **`not_in_bank` is a row refusal, not a request error code.** It reaches the client only as `rows[].refusal` (preview, candidates) or through the existing 409 `rows_refused` (create). The new request-level code is `total_changed` only.
4. **The preview parser tolerates `expectedTotalCents` and the three legacy keys without validating them.** Today the preview validates a present `bankAmountCents`; that goes with the field. Only create requires and validates `expectedTotalCents`.
5. **The Move dialog button is renamed "Open the sweep page"** (Phase 2 only asked for the hint to change). A button that says "Record sweep now" and lands on a held-back row is a trap now that Move requires an unmatched row. Cost: five files name the old label (listed under Component plan).
6. **The instruction card is shown in the batch dialog only while `bankStatus` is `waiting`.** `matched` and `cleared` show the one status line and no instructions (the transfer is done); a rejected or legacy-pending leg has `bankStatus: null` and shows neither. This also means an old, never-matched batch honestly reads "Not yet matched", which is the point of the line.
7. **The done screen gains "View the batch"**, which opens the same `SweepBatchDialog` (so the instructions have exactly one other home and it is reachable without leaving the page).
8. **`formatSweepMoney` (signed) replaces the carrier's `moneyText` as well as builder-logic's `money`.** Both used `Math.abs`. Every other figure printed through them is positive, so no output changes except negative balances.
9. **Implementer split: api-developer, then ux-developer** (not full-stack). Reasoning in "Implementer" below.
10. **No version number in the release-notes draft** (design-writing rule c).

## Summary

The treasurer ticks bank-confirmed Public Funds gifts, reviews a derived total (nothing typed except, optionally, the sweep date and the two bank accounts), confirms once, and the app writes the leg and the Foundation copies and then tells her exactly which transfer to make at the bank. The typed bank amount, the board-minute reference and the prior-year reason are removed (DECISION-133 cites the user's 2026-12-21 message as the ruling). Three things replace the attestations: a server-enforced gate (a gift is sweepable only when its deposit is reconciled or matched), a total the server checks against the figure the page displayed (`expectedTotalCents`, 409 `total_changed`), and a loud, signed warning when the sweep takes Public Funds below zero. Instructions are derived, never stored. The `board@` notice, void, closeouts, copies and acknowledgments are unchanged. No schema, no migration, no new route, no new permission, no new dependency.

## Permissions

- **No new key.** `ledger.record` builds and posts; `ledger.manage` voids, marks "already handled", and (kept) sweeps a gift or a sweep date from a prior fiscal year (`manage_required`, 403 / row refusal). Bindings unchanged (`admin`, `treasurer`, `board_member` as today). No migration.
- The three sweep routes keep opening with `authorizeSweep([...])` (scan-pinned). The batch detail route keeps its view/record/manage/approve gate; the three new detail fields (two account labels, `bankStatus`) widen nothing (account names are already shown to `ledger.view` on every register) and still carry no party, memo or donor.

## API Contract

**Carrier:** `src/lib/ledger-sweep.ts` (client-safe, zero runtime `@/lib/db`). Every type, code and copy record below lives there; the UI imports from it.

### `POST /api/admin/ledger/sweep-batches/preview` (writes nothing; 200 for a well-formed request)

Request `SweepPreviewRequest`: `{ sourceIds: string[]; sourceBankAccountId: string; destBankAccountId: string; sweepDate?: string }`. Tolerated and ignored (never read, never validated, never echoed): `expectedTotalCents`, and `LEGACY_IGNORED_KEYS`. Any other key is `invalid_body`.

Response `SweepPreviewResponse` (changed members only):
- **Removed:** `needsReason`, `typedBankAmountCents`, `differenceCents`.
- **Added:** `fundBalance: { beforeCents: number; afterCents: number } | null` (the Public Funds posted balance before and after this sweep; `null` when `count === 0`).
- `rows[].refusal` may now be `not_in_bank`. `rows[].flags` loses `not_matched_to_deposit`.
- `warnings: SweepWarning[]` becomes:
  - `{ code: "exceeds_fund_balance"; beforeCents; afterCents }` (emitted iff `afterCents < 0`, which is algebraically the old `total > balance`; **only the evaluator decides this, the UI never recomputes it**);
  - `{ code: "no_donor"; count }` (unchanged);
  - `{ code: "gift_account_differs"; differentCount: number; noAccountCount: number }` (new, non-blocking; accepted rows whose `bank_account_id` differs from the chosen From account, or is null; emitted when either count is positive). `unmatched_sources` is deleted.
- `canPost` = `count > 0 && !anyRefusal && !(tier === "manage" && !callerCanManage) && sweepTotalFits(totalCents)`. No warning ever affects it.

### `POST /api/admin/ledger/sweep-batches` (create)

Request `SweepBatchCreateRequest` = preview request + **`expectedTotalCents: number` (required; integer, `1..SWEEP_INT4_MAX`)**. It is the `totalCents` of the latest preview, which the post controller has just re-fetched and drift-checked against what was displayed (so it is the figure on screen, typed by nobody). Absent, non-integer, `<= 0` or too large: 400 `invalid_amount`. The legacy keys are ignored. Create no longer reads `boardMinute`, `priorYearReason` or `bankAmountCents` under any circumstance.

201 `SweepBatchCreatedResponse`: unchanged (`legId, transferGroupId, copyIds, boardNotice, totalCents, count`). The client builds the instructions from this plus the labels it already holds (`describeBankTransfer`); the server returns no instruction text.

Errors (`SweepErrorBody`; `typedCents` is renamed `expectedCents`):

| Status | Code | When |
|---|---|---|
| 400 | `invalid_body`, `invalid_id`, `no_rows`, `batch_too_large`, `duplicate_ids`, `invalid_date`, `future_date`, `bank_account_invalid` | unchanged |
| 400 | `invalid_amount` | `expectedTotalCents` missing or out of range (also what a stale tab that sends only the old keys gets). Copy rewritten: "The total on this page is out of date. Reload the sweep page and review it again." |
| 400 | `total_too_large` | the derived total exceeds `SWEEP_INT4_MAX` (checked **before** `total_changed`, even when `expectedTotalCents` equals it) |
| 403 | `direction_denied`, `manage_required` | unchanged |
| 404 | `fund_not_found` | unchanged |
| 409 | `rows_refused` | any refusal other than all-`already_swept` / all-`manage_required`, now including `not_in_bank` (a hand-built POST of unmatched ids gets exactly this, with the per-row codes, and writes nothing) |
| 409 | `rows_claimed` | unchanged |
| 409 | **`total_changed`** (new) | the locked rows now sum to a different total than `expectedTotalCents`; body carries `derivedCents` and `expectedCents` |
| — | `minute_required`, `total_mismatch` | **deleted** from `SweepErrorCode` |
| — | `reason_required` | stays in the union (void and closeout use it) but **create never returns it** |

Create-time order, all inside the lock transaction before any insert: row refusals (409) → `no_rows` (400) → `tier === "manage" && !callerCanManage` (403) → `checkExpectedTotal` (overflow first, then `total_changed`) → inserts. The `reason_required` step is deleted.

### `GET /api/admin/ledger/sweep-batches/[legId]` (detail)

`SweepBatchDetail` gains `fromAccountLabel: string | null` (the leg's bank account), `toAccountLabel: string | null` (the copies' bank account), and `bankStatus: SweepBankStatus | null`, with `SweepBankStatus = "waiting" | "matched" | "cleared"`. Rule, **leg only** (the copies are the Foundation side and stay in "Match this batch"): `null` unless `status === "posted"`; else `cleared` if `isTransactionReconciled(leg)`; else `matched` if the leg has a row in `ledger_reconciliation_matches` (`listMatchedTransactionIds`); else `waiting`. `boardMinute` stays on the type (legacy batches show theirs; new ones are `null`).

### New and changed pure carrier exports

- `sweepTotalFits(derivedCents): boolean` (`<= SWEEP_INT4_MAX`) and `checkExpectedTotal(derived, expected): { ok: true } | { ok: false; code: "total_too_large" | "total_changed" }`, replacing `checkSweepTotal`. The int4 bound is now spelled once (the evaluator's `canPost`, the builder's submit gate and create all call these).
- `formatSweepMoney(cents): string`, **signed** (`-$16.00`; `$0.00`; thousands commas). Replaces `moneyText`; `sweep-builder-logic.ts` re-exports it.
- `describeBankTransfer({ totalCents, count, sweepDate, fromLabel, toLabel }): SweepBankTransfer` with `{ headline, amountText, copyText, rows: { label: "Amount" | "From" | "To" | "Date" | "Reference"; value: string }[], steps: string[] }`. `copyText` is plain dollars and cents with no `$` and no thousands comma (`"1234.56"`), what a bank amount field wants. `reference` = `sweepLegMemo(count)` + `, ` + the long date. `steps` = ["Make this transfer at your bank on or near {date}, so the bank's date agrees with the entries.", "Then match it in bank reconciliation: the Club side on the Club's statement, the Foundation side on the Foundation's."]. No fund display name is typed.
- `SWEEP_ENTRIES_FIRST_NOTE` = "The entries are recorded. The money has not moved until you make the transfer at your bank."
- `SWEEP_BANK_STATUS_COPY: Record<SweepBankStatus, string>`: waiting "Not yet matched to a bank statement line. The transfer has not been confirmed."; matched "Matched to a bank statement line. It clears when that month's reconciliation is closed."; cleared "Cleared on a bank statement."
- `describeFundBalanceAfter(fundBalance, labels): string` (always printed in the confirm dialog: "{activity} will be $884.00 after this sweep." / "... is already -$4.00 and will be -$20.00 after this sweep."). `describeSweepWarning` for `exceeds_fund_balance` prints the amber alert sentence: "{activity} is $900.00. This sweep is $916.00. After it, {activity} will be -$16.00." (and the already-negative variant). Both take `FundLabels`.
- `LEGACY_IGNORED_KEYS = ["bankAmountCents", "boardMinute", "priorYearReason"] as const`, with a comment naming B-236 as the removal.
- `classifySweepRow` input gains `inBank: boolean`; `SWEEP_ROW_REFUSALS` gains `not_in_bank` **between `closed_out` and `no_category`**; `SWEEP_ROW_REFUSAL_COPY.not_in_bank` = "This gift's bank deposit is not matched yet. Match it in bank reconciliation, or set its bank account on the entry first, then sweep it."
- `SweepCopyContext` loses `boardMinute`; `SweepCopyValues.boardMinute` is the literal type `null` (precedent `transferGroupId: null`); `buildSweepCopy` returns `boardMinute: null`.
- Deleted: `checkSweepTotal`, `BOARD_MINUTE_MAX_LEN` import and re-export (only `REASON_LIMITS` stays re-exported), `minute_required`, `total_mismatch`, `SweepRowFlag` `not_matched_to_deposit`, `SweepWarning` `unmatched_sources`, `needsReason`, `typedBankAmountCents`, `differenceCents`, the `parseAmount` use for `bankAmountCents`.
- Copy rewrites (exhaustive records; compile-forced): `future_date` ("The sweep date cannot be in the future. The entries are booked on this date, so use today or an earlier day."), `invalid_amount` (above), `total_changed` ("The gifts now total a different amount than the one you reviewed. Review the sweep again."), flag `prior_fiscal_year` ("From an earlier fiscal year. Posting needs the Manage Ledger permission.").

### Server module `src/lib/ledger-sweep-batch.ts`

- One extracted `toClassifyInput(source: LedgerTransaction | null, facts: SweepFacts)` used by `evaluateSweepBatch` **and** `listSweepCandidates` (the roughly 12-field literal exists twice today; adding `inBank` to both is where it would drift). `inBank = isTransactionReconciled(source) || facts.matchedIds.has(source.id)`; `isTransactionReconciled` comes from `ledger-transaction-lock.ts`. `getSweepBatchDetail` and `voidSweepBatch` also switch to it (four consumers, no inline spelling). **No SQL `WHERE` for the gate** (Phase 2): `listSweepCandidates` keeps selecting posted, unswept, un-closed-out income and classifies in memory, so unmatched gifts stay visible in Held back.
- `SweepEvalInput` gains `sourceBankAccountId`, loses `bankAmountCents`. The evaluator reads `postedFundRows` + `fundBalanceCents` once when `count > 0` and fills `fundBalance`, the `exceeds_fund_balance` warning and `gift_account_differs`.
- `createSweepBatch`: leg insert omits `boardMinute`; copies come from `buildSweepCopy` (null); `SweepBatchCreateRequest` supplies `expectedTotalCents`. The `sweep_batch_created` audit note `after` becomes `{ legId, count, totalCents, expectedTotalCents, status, sweepDate, tier, priorFiscalYear (tier === "manage"), fiscalYears, sentStatementMonths, balanceBeforeCents, balanceAfterCents, reconciledCount, matchedOpenCount }` where the two counts split the accepted sources by `isTransactionReconciled`; `details` is the fixed sentence `Itemized sweep of N gift(s) created.` with no user text. `ledger-audit-notes.ts` lists action names only, so no vocabulary change.
- `getSweepBatchDetail` adds one `ledger_bank_accounts` select (leg account id and the copies' account id) and one `listMatchedTransactionIds(exec, [leg.id])` read. Labels come from `bankAccountLabel` (below).
- The notifier call, the lock order, the rollback sentinel, the partial unique index and `maxDuration = 60` are untouched. Fix the stale route header comments (approver emails, `pending` iff above threshold) in all three routes and keep the `maxDuration` constant (scan-pinned; the notifier awaits Resend), rewording its comment.

### `src/lib/ledger.ts`

New `bankAccountLabel({ name, last4 }: { name: string; last4: string | null }): string` = `name (…last4)`, or just `name` when `last4` is null or empty. Used by the sweep page and `getSweepBatchDetail` only in this increment; the four other hand-spelled copies (`new-reconciliation-session-form.tsx`, `transaction-form.tsx` x3) migrate under B-237.

## Data Model

**No schema changes required.** `ledger_transactions.board_minute` is nullable (the lump Transfer and reimbursement writers already insert `null`); new sweep legs and copies carry `NULL`. `ledgerTxnCosigns` and every decision column stay in `schema.ts` (a `drizzle-kit push --force` would drop them). Instructions and `bankStatus` are derived at read time. No migration, hence no idempotency surface; migration number 0119 is unused and released.

## Component / Page Plan

**Pages to create:** none. **Routes to create:** none.

**New component:** `src/components/admin/ledger/sweep-transfer-instructions.tsx` (`'use client'`). Props: `{ transfer: SweepBankTransfer; className?: string }` only. A `rounded-2xl bg-lions-blue/5 p-4` card: headline, a `<dl>` of the five rows (stacks to one column below `sm`; every value `break-words`), the two steps as an ordered list, and a "Copy amount" control. The control is `<CopyableAmount value="Copy amount" copyText={transfer.copyText} className="..." />` (see below). No donor, party or memo; nothing but what `describeBankTransfer` returns. Mounted in two places: the builder's done screen and the batch dialog.

**Modified shared component:** `src/components/members/copyable-amount.tsx` gains an optional `copyText?: string`: it copies `copyText ?? value`, and its toast and `title` print what was copied. The one existing caller is unchanged. Do not add a second clipboard component and do not move the file. The card needs a 44px target, so pass `className="min-h-[44px] inline-flex items-center border-2 border-lions-blue text-lions-blue rounded-lg font-semibold !px-4 !mx-0"` (the `!` overrides the component's base `px-1 -mx-1`).

**Review panel** (`sweep-review-panel.tsx`): remove the props `bankAmountText`, `typedCents`, `onBankAmountChange`, `boardMinute`, `onBoardMinuteChange`, `priorYearReason`, `onReasonChange`, and the fields `#sweep-bank-amount`, `#sweep-board-minute`, `#sweep-prior-year-reason` (and the `CorrectionReasonField`, `describeBankDifference`, `BOARD_MINUTE_MAX_LEN` imports). The second card is retitled "Date and accounts". The sweep-date help text becomes "The day the entries are booked. Make the bank transfer the same day. It cannot be in the future." Order inside the first card: heading, notice, summary `<dl>`, **the amber negative-balance alert**, too-large alert, refused-rows block, "Things to know" list (which now **filters out** `exceeds_fund_balance`; it is shown only as the alert), sent-statement notice, tier line, gift list. The alert is `role="alert"`, `rounded-lg border-2 border-lions-gold bg-amber-50 p-3 text-sm font-semibold text-gray-900`, text from `describeSweepWarning`, followed by one fixed sentence: "Sweeping gifts that were already spent is allowed; the books will show the negative balance until it is covered." The submitting status text becomes "This can take a few seconds while the board is emailed." and is shown only when `preview.willNotifyBoard`.

**Builder** (`sweep-batch-builder.tsx`): drop the three field states and `parseDollarsToCents`/`typedCents`; `canSubmitSweep` no longer takes them; `post()` sends `expectedTotalCents: preview.totalCents`; handle `stale_total` (set the notice, keep the selection, `loadPreview` again); the ConfirmDialog description is a `ReactNode` built from `describeSweepConfirm(preview, labels)` (below); `DoneState` `created` also carries the `SweepBankTransfer` computed at the moment of success from `describeBankTransfer` with the chosen account labels and sweep date; mount `SweepBatchDialog` for "View the batch".
- **Confirm dialog** (`<ConfirmDialog>`, not destructive; title "Post this sweep to the Foundation?" unchanged, confirm label "Post sweep" unchanged): paragraph 1 "N gifts, $X." plus "The entries post right away[ and the board is emailed]. A manager can void the batch until a bank statement clears it."; paragraph 2 always `describeFundBalanceAfter(...)`; paragraph 3, **only when the `exceeds_fund_balance` warning is present**, the same sentence as the alert, in the amber style; paragraph 4 "The money does not move until you make the transfer." `describeSweepConfirm` is a pure function in `sweep-builder-logic.ts` returning `{ lead, balance, negative, tail }`; `negative` is `warnings.some(w => w.code === "exceeds_fund_balance")`.
- **Done screen** (created): heading "Sweep entries recorded"; "N gifts, $X. Each gift now has its own entry on the Foundation's books."; `SWEEP_ENTRIES_FIRST_NOTE` in the amber `role="note"` style; the `SweepTransferInstructions` card; the unchanged `boardNotice === "failed"` alert; links to both registers, **"Open bank reconciliation"** (`links.reconciliation`), a "View the batch" button and "Sweep more gifts". The neutral done (already in a batch, unconfirmed) is unchanged.
- **Select step empty states.** Compute `waitingForBank = heldBack.filter(h => h.refusal === "not_in_bank").length` in the builder (a presentational count of an already-classified list; it classifies nothing). (a) no eligible and no held back: "No gifts are waiting to be swept. When a gift is recorded in {activity} and its bank deposit is matched in reconciliation, it appears here." (b) no eligible and `waitingForBank > 0`: "{N} gifts are waiting for their bank deposit to be matched. Match them in bank reconciliation, then come back." with a link to `links.reconciliation`, **and the Held back `<details>` renders `open`**. (c) eligible and `waitingForBank > 0`: one `role="status"` line above the list with the count and the link. Held back also renders `open` when `preselectMissing > 0` (a Move follow-through). The `SWEEP_FIFO_LINE` text stays.
- **From-account mismatch warning** needs no builder code: it is a `SweepWarning` the panel renders in "Things to know" via `describeSweepWarning`.

**Builder logic** (`sweep-builder-logic.ts`): delete `BOARD_MINUTE_MAX_LEN` import/re-export, `describeBankDifference`, the local `money`, the `typedCents/boardMinute/priorYearReason` submit fields and the `needsReason` terms; `export { formatSweepMoney } from "@/lib/ledger-sweep"`; rewrite `sweepTierLine` (status line: "The entries post right away, and the board is emailed because the total is more than the large payment notice threshold of $X." / "The entries post right away. The total is within the notice threshold of $X, so no email is sent."; `tierLine` when `preview.tier === "manage"`: "It includes a gift, or a sweep date, from an earlier fiscal year. That needs the Manage Ledger permission."); `reviewSignature` drops `needsReason` and **adds `fundBalance`**; `SweepPostBody` = `{ sourceIds, sourceBankAccountId, destBankAccountId, sweepDate, expectedTotalCents }`; `CREATE_CODE_KIND` loses the two deleted codes and gets `total_changed: "stale"`; `interpretCreateFailure` branches `stale` to `{ kind: "stale_total", message }` where the message adds both figures from `derivedCents` and `expectedCents`, and removes the `total_mismatch` special case; `isFutureSweepDate` comment rewritten ("booked today"). A code the stale tab does not know (a server newer than the page) already falls to `verify`.

**Batch dialog** (`sweep-batch-dialog.tsx`, `sweep-batch-dialog-logic.ts`): under the summary, a status line from `SWEEP_BANK_STATUS_COPY[detail.bankStatus]` (when non-null) and, **only while `waiting`**, the `SweepTransferInstructions` card built from `describeBankTransfer(detail...)`. Dialog description text drops "The summary of an itemized sweep..." wording only if it mentions approvals (it does not; leave it). `SWEEP_STATE_LABEL` and the stale `approved`/`pending` copy are the DECISION-130 legacy states and stay. `sweep-batch-summary.tsx` is unchanged (it prints the minute only when present, so legacy batches still show theirs; I do not add a "(historical)" label, the value is plainly a past batch's).

**Page** (`/admin/ledger/sweep/page.tsx`): `accountOptions` uses `bankAccountLabel`; pass `links.reconciliation = "/admin/ledger/reconciliation"`; the intro paragraph gains one sentence ("Only gifts whose bank deposit is matched or reconciled are listed. After you post, the page tells you which transfer to make."). Still a Server Component with its own `auth()` + `hasFeature()`; its three-name import from `ledger-sweep-batch` is unchanged (pinned; the waiting list is B-233).

**Copy rewrites with no logic** (all in the same increment; the exhaustive carrier records and `rg` find each):
- Guide `itemized-sweep-section.tsx`: step 1 becomes "Open Sweep to the Foundation. Only gifts whose bank deposit is matched or reconciled are listed; the others sit under Held back with the reason." Delete the "write the check first" step and the "type the amount that reached the bank and the board-minute reference" step. New steps: tick gifts, **Review** (derived total, per-gift category and receipt state, the Public Funds balance after the sweep, a warning when it would go below zero), choose the date and the two accounts, post (one confirmation). New subsection **"After you post: make the transfer"** (the instructions card; "the entries come first; the money has not moved until you make the transfer; do it the same day"; match it in reconciliation; if the transfer is never made, void the batch), and **"Month ends"**: a sweep dated in one month whose bank line clears in the next holds that month's Statement of Financial Condition until the leg is matched, so make the transfer the same day. "Voiding a batch" gains "Void it if the transfer was never made or was for a different amount, then sweep again." The "Board notice" and "Gifts the earlier single-amount sweep already covered" subsections stay. The guide e2e asserts "An approved batch cannot be voided" and no "lump" wording: keep both strings.
- Guide `zeffy-fund-routing-section.tsx` ("Recording the sweep to the Foundation", lines about "Write the check or transfer, then record it ... enter the amount that reached the bank and the board-minute reference"): rewrite to the entries-first order, no amount, no minute.
- Guide `books-register-section.tsx`: line 149 "leaves only through a minuted sweep" -> "leaves only through a sweep to the Foundation"; the "Moving does not sweep anything" bullet: "Once the gift's bank deposit has been matched in bank reconciliation, open **the sweep page** and tick it; you review the batch and post; no amount or minute is typed."
- Move dialog (`move-transaction-dialog.tsx`): sentence becomes "Moving did not sweep anything. The gift can be swept once its bank deposit is matched in bank reconciliation. Then record the sweep."; button "Open the sweep page" (same `sweepBuilderHref([result.id])` link, scan-pinned). Update `move-transaction-dialog.test.tsx`, `src/lib/sweep-lump-retired.test.ts` (it title only; its assertion is still `sweepBuilderHref`), `e2e/ledger-move-transaction.spec.ts` (~line 257) and the comment in `e2e/helpers/ledger-fixture-cleanup.ts` (~160).
- `src/lib/ledger-correction.ts` lines ~407, 472, 476: "a minuted sweep" -> "a sweep to the Foundation" (and update the three pins in `ledger-correction.test.ts`). Comment-only: `ledger-fund-move-policy.ts` ~32, `ledger-transfer-policy.ts` ~18 ("mandatory board-minute reference" now reads "(superseded for itemized sweeps by DECISION-133; the lump path is closed)"; leave the `requiresBoardMinute: true` value, nothing reads it), `ledger-approval.ts` header (lines 6 and 13-16: the constant's only live consumer is the budget-approvals route; **do not delete or move it**), `ledger.ts` ~1766.

**Files to delete:** none.

## Implementation Order

No schema step, no permission step, no email step (the notifier is untouched).

1. **api-developer** (carrier, server, routes, `src/lib` and route unit tests). In this order, so `tsc` guides it: (a) carrier types, vocabulary, parsers, pure helpers and copy; (b) `bankAccountLabel` in `ledger.ts`; (c) `ledger-sweep-batch.ts` (`toClassifyInput`, `inBank`, evaluator `fundBalance` and warnings, create, audit note, detail); (d) the three route files' parse and comments; (e) the `ledger-correction.ts` copy and comment fixes; (f) unit suites A, B, C and the scans in G below. **Gate for this step:** `pnpm test` green for `src/lib/**` and the route tests; `pnpm exec tsc --noEmit` errors confined to `src/components/**` and the sweep page (the removed carrier members), listed in the handoff note. The tree is expected to be red there between the two implementers; it is a worktree with no concurrent pipeline.
2. **ux-developer** (components, page, guide, Move dialog, component unit suites D to F). In this order: `CopyableAmount` prop; `sweep-builder-logic.ts` and its test; `sweep-transfer-instructions.tsx`; review panel; builder; batch dialog and its logic; page; guide sections; Move dialog. **Gate:** `pnpm exec tsc --noEmit` clean, `pnpm lint`, `pnpm test` green, `pnpm build:only` passes. Run the page at 360px and 1280px against `pnpm dev` on port 3088 (never 3000/3001/3077).
3. **qa** updates and runs the three e2e specs (plus `ledger-move-transaction.spec.ts`), then the live checks L1 to L7.
4. **Release notes entry** is written by `/release-notes` at ship time (below).

## Tests the implementer must write (Vitest)

*(Names are the behaviours; wording is the implementer's. Each bullet is one `it`, unless marked.)*

**A. `src/lib/ledger-sweep.test.ts` (api-developer)**
1. The ordered `SWEEP_ROW_REFUSALS` list equals the documented order with `not_in_bank` between `closed_out` and `no_category` (update the test at ~167).
2. `classifySweepRow`: a clean row with `inBank: false` returns `not_in_bank`; with `inBank: true` returns null; `already_swept` and `closed_out` win over `not_in_bank`; `not_in_bank` wins over `no_category` (a row with both reports `not_in_bank`). The shared input helper defaults `inBank: true` so the other cases are unchanged.
3. `sweepTotalFits`: `SWEEP_INT4_MAX` fits, `+1` does not. `checkExpectedTotal`: equal is ok; a different expected total in either direction is `total_changed`; overflow is `total_too_large` first even when expected equals derived. (Replaces the `checkSweepTotal` describe.)
4. Parsing, preview: the minimal body still defaults the date; `expectedTotalCents` and each legacy key are tolerated, and a garbage legacy value (`bankAmountCents: "abc"`) does **not** fail; the parsed value has none of those keys; an unknown key is `invalid_body`.
5. Parsing, create: `expectedTotalCents` missing, `0`, `-1`, `1.5`, `"5"`, `SWEEP_INT4_MAX + 1` are each `invalid_amount`; a valid body with no `boardMinute` and no reason parses (regression: the minute is no longer required); a body also carrying `bankAmountCents`, `boardMinute: "x"` and `priorYearReason: "y"` parses and `Object.keys(value)` contains none of them; `LEGACY_IGNORED_KEYS` is exactly those three.
6. The copy records stay exhaustive: key sets equal the unions (the two deleted codes absent; `total_changed` and `not_in_bank` present); `not_in_bank` copy names reconciliation; `invalid_amount` copy says to reload; `future_date` copy no longer says "after the money moves"; the fund-name test still passes with a custom `FundLabels`.
7. `formatSweepMoney`: `-1600` -> `-$16.00`, `0` -> `$0.00`, `91600` -> `$916.00`, `1234567` -> `$12,345.67` (the Phase 2 defect trap, pinned).
8. `describeSweepWarning`: `exceeds_fund_balance` with `{ beforeCents: 90000, afterCents: -1600 }` contains `$900.00`, `$916.00` and `-$16.00` and the label's fund name; the already-negative variant ("is already -$4.00"); `gift_account_differs` singular and plural and the no-account clause; `no_donor` unchanged; `unmatched_sources` no longer exists (compile-time).
9. `describeFundBalanceAfter`: positive after, zero after, negative after, and already-negative before.
10. `describeBankTransfer`: `amountText "$916.00"`, `copyText "916.00"`; `123456` cents -> `copyText "1234.56"` (no `$`, no comma); one gift reads "1 gift"; `from`/`to` labels verbatim; reference is `sweepLegMemo(count)` + the long date; the carrier's no-fund-literal scan still passes.
11. `buildSweepCopy`: the copy has `boardMinute === null`; `SweepCopyContext` has no `boardMinute` (type-level, `// @ts-expect-error` on an object literal that passes one).
12. Parser/preview/create agree on `future_date` for the same body (existing test at ~524, with the new body shape).

**B. `src/lib/ledger-sweep-batch.test.ts` (api-developer)** (fixtures: every default source row becomes in the bank, via `reconciled: true`; a helper option `inBank: "reconciled" | "session" | "matched" | "none"` where `matched` feeds the mocked `listMatchedTransactionIds`)
1. `evaluateSweepBatch`: `none` -> row refusal `not_in_bank`, `canPost` false; `reconciled`, `session` (`reconciledSessionId` set) and `matched` are each accepted.
2. **Agreement (Phase 2 ruling 1):** for an unmatched row, preview `canPost === false` and `createSweepBatch` returns 409 `rows_refused` with `rows: [{ code: "not_in_bank" }]`, writes nothing (no inserts, rolled back or never begun), and the evaluation inside the transaction used `FOR UPDATE` (`st.forModes` contains `"update"`).
3. **Lock-time:** the preview read sees the row matched, the locked read inside create does not (queue two different results): create refuses `not_in_bank` and writes nothing.
4. Create success: the leg insert has no `boardMinute` (or it is `null`) and every copy is `boardMinute: null`, **even when the request object carries `boardMinute: "x"` through a cast** (never read).
5. Create: `total_changed` -> 409 with `derivedCents` and `expectedCents`, no inserts; overflow -> `total_too_large` before `total_changed`; `manage_required` 403 for a prior-year gift and a non-manager is unchanged; **a manage caller with a prior-year gift and no reason now succeeds** (regression of the removal); `no_rows` unchanged.
6. The `sweep_batch_created` note: `after` has `expectedTotalCents`, `balanceBeforeCents`, `balanceAfterCents`, `priorFiscalYear` (true for a prior-year gift, false otherwise), `reconciledCount` and `matchedOpenCount` (one reconciled and one matched-only source gives 1 and 1), `tier`, `fiscalYears`, `sentStatementMonths`; `details` is exactly the fixed sentence and contains neither "Prior-year reason" nor any request text. (Rewrites the assertion at ~631 to 640.)
7. `fundBalance`: total `91600` against a mocked balance `90000` -> `{ beforeCents: 90000, afterCents: -1600 }` and the `exceeds_fund_balance` warning carries the same two numbers; total equal to the balance -> `afterCents 0`, no warning; before already negative -> warning; `count === 0` -> `fundBalance: null` and `postedFundRows` not called. (Replaces the typed-amount preview cases at ~736 to 752.)
8. `gift_account_differs`: accepted rows on another account and on none give `{ differentCount, noAccountCount }`; all on the chosen account give no warning; the warning never changes `canPost`.
9. `listSweepCandidates`: an unmatched unreconciled gift is in `heldBack` with `not_in_bank` and not in `eligible`; matched and reconciled gifts are eligible; **the same five source states give the same refusal from `listSweepCandidates` and `evaluateSweepBatch`** (the shared `toClassifyInput`).
10. `getSweepBatchDetail`: `bankStatus` is `waiting` (no match, not reconciled), `matched` (leg id in the mocked matches), `cleared` (leg `reconciled`, and separately `reconciledSessionId`), and `null` for a rejected leg and a legacy pending leg; `fromAccountLabel` and `toAccountLabel` come from the `ledger_bank_accounts` read, formatted by `bankAccountLabel`, and are `null` when the row has no account; `bankStatus` is leg-only (reconciled copies with an unmatched leg still read `waiting`); the existing no-PII test's allowed-key list gains exactly the three new keys.
11. Delete the now-meaningless cases for `not_matched_to_deposit`, `unmatched_sources`, `minute_required`, `total_mismatch`, `reason_required` on create, and every `boardMinute` / `bankAmountCents` on a create input (about 25 call sites; each takes `expectedTotalCents` instead).

**C. Route tests (api-developer)** `src/app/api/admin/ledger/sweep-batches/route.test.ts` and a new `preview/route.test.ts` if none exists
1. Create with no `expectedTotalCents` -> 400 `invalid_amount`, `createSweepBatch` not called. Create with only the old keys (`bankAmountCents`, `boardMinute`) -> the same 400 (the stale-tab path).
2. A valid new body -> 201 and `createSweepBatch` receives a value with no legacy key; a valid body that also carries the legacy keys is accepted and they never reach it.
3. A `total_changed` 409 and a `not_in_bank` `rows_refused` 409 pass through with their bodies and statuses. 401 and 403 cases unchanged.
4. Preview tolerates `expectedTotalCents` and the legacy keys (200), and its response has no `needsReason`, `typedBankAmountCents` or `differenceCents`.

**D. `src/components/admin/ledger/sweep-builder-logic.test.ts` (ux-developer)**
1. `canSubmitSweep` with no typed, minute or reason inputs: true on a clean `canPost` preview; false for `!canPost`, `count 0`, overflow, a future date, `submitting`, `previewLoading`, a missing date. (Rewrites the cases that require a minute, a matching typed amount and a reason.)
2. `describeBankDifference` tests deleted. `sweepTierLine`: the notify and no-notify status lines; `tierLine` present exactly when `tier === "manage"` and contains no word "reason"; null when `count === 0`.
3. `reviewSignature`: changing `fundBalance.afterCents` changes it; `needsReason` is gone; amount, refusal and flags still change it (existing cases kept); `reviewDrifted` true on a moved balance.
4. `CREATE_CODE_KIND` key set equals `SweepErrorCode`; `total_changed` is `"stale"`; `invalid_amount` is `"fix"`. `interpretCreateFailure`: `total_changed` -> `stale_total` with both figures formatted in the message; `invalid_amount` -> `fix` with the reload copy; `rows_refused` -> `refresh` with the `not_in_bank` row passed through; an old server's `total_mismatch` body is an unknown code and yields `verify` (no throw); 201 -> `created`.
5. Post controller: the bodies sent to **both** the preview and the create URLs contain `expectedTotalCents` and none of `bankAmountCents`, `boardMinute`, `priorYearReason`; a `stale_total` result leaves the controller re-armed (a second `post` sends again); a double click still sends exactly one create; drift still blocks the create.
6. `describeSweepConfirm`: positive after (no `negative`), negative after prints `-$16.00` and sets `negative`, already-negative before, `willNotifyBoard` adds the email clause, `count 0` -> no balance sentence, the tail says the money does not move until the transfer, and the fund name comes from a custom `labels` object.
7. `formatSweepMoney` exported from builder-logic **is the carrier's function** (`toBe`).

**E. Component suites (ux-developer)**
- `sweep-batch-builder.test.tsx`: the review has none of `#sweep-bank-amount`, `#sweep-board-minute`, `#sweep-prior-year-reason`; Post enables as soon as the preview can post; the ConfirmDialog text contains the count, the total and "will be" with the label from props; with an `exceeds_fund_balance` warning there is one `role="alert"` containing `-$16.00` above the gift list and it is **not** repeated in "Things to know", and the confirm dialog shows the amber sentence; without the warning neither appears; confirming posts a body with `expectedTotalCents`; a `stale_total` result shows the notice, keeps the selection and calls preview again; the done screen shows the heading "Sweep entries recorded", the entries-first note, the instruction card with the amount, both account labels, the date and the reference, and "Copy amount" writes `916.00` (mock `navigator.clipboard.writeText`), and "View the batch" opens the dialog; empty states (a), (b) with the count, the reconciliation link and the open Held back, and (c); the Held back note for `not_in_bank` is the carrier copy; a `gift_account_differs` warning renders in "Things to know".
- `sweep-transfer-instructions.test.tsx` (new): renders the five rows and both steps from a `SweepBankTransfer`; "Copy amount" copies `copyText` only; no `rounded-full`; no party/memo/donor text.
- `copyable-amount.test.tsx` (new, or extend if one exists): default copies `value`; `copyText` copies the override and the toast names it.
- `sweep-batch-dialog.test.tsx`: `waiting` -> status line plus the instruction card plus "Copy amount"; `matched` -> status line, no card; `cleared` -> status line, no card; `null` -> neither; the existing void flows unchanged.
- `sweep-batch-summary.test.tsx`: minute still shown only when present; nothing else added.
- `move-transaction-dialog.test.tsx`: success copy mentions matching in bank reconciliation, the link text is "Open the sweep page" and still goes to `sweepBuilderHref([id])`, no "board-minute" text.
- `ledger-correction.test.ts`: the three "minuted sweep" pins updated (api-developer's step).

**F. `src/lib/ledger.test.ts`:** `bankAccountLabel` -> `Club Checking (…1234)`, null `last4` -> `Club Checking`, empty `last4` -> `Club Checking`.

**G. Scans, `src/lib/ledger-sweep-consolidation.test.ts` (api-developer)** (existing assertions stay true)
1. No `.values(` or `.set(` call in `lib/ledger-sweep-batch.ts` names `boardMinute` or `board_minute` (the existing `writeCalls` helper).
2. `buildSweepCopy` in the carrier returns the literal `boardMinute: null`.
3. Outside the carrier, no non-test source names `bankAmountCents`, `minute_required`, `total_mismatch`, `typedBankAmountCents`, `describeBankDifference`, `sweep-bank-amount`, `sweep-board-minute`, `not_matched_to_deposit`, `unmatched_sources`; inside the carrier `bankAmountCents`, `boardMinute` and `priorYearReason` appear only on the `LEGACY_IGNORED_KEYS` line.
4. `BOARD_MINUTE_MAX_LEN` is named in none of the carrier, the batch module, `sweep-builder-logic.ts`, the review panel (the B-195 single-definition scan is untouched and green).
5. The in-bank rule is spelled once: `lib/ledger-sweep-batch.ts` calls `isTransactionReconciled` and contains no `reconciledSessionId !== null` / `.reconciled ||` spelling and no reference to `ledgerTransactions.reconciled` (no SQL pre-filter).
6. The builder, review panel and builder-logic never compute `afterCents < 0` themselves.
7. The sweep page still imports exactly the three names from the batch module and `route.ts` still starts with `authorizeSweep` (existing pins).

## E2E specs QA must update (Playwright, serial, one shared database)

*(Fixtures. Every gift fixture sets `reconciled: true, reconciledAt: new Date()` by default (the legacy toggle, which the ui spec already uses at line 232), plus an `inBank` option for `"none"`. One case needs a matched-in-an-open-session gift; reuse the session and bank-line fixture at `ledger-sweep-batch-ui.spec.ts:253-299`. Cleanup must also remove any `ledger_reconciliation_matches` it adds.)*

- **`e2e/ledger-sweep-batch-api.spec.ts`:** `createBody` (line ~156-163) becomes `{ sourceIds, sourceBankAccountId, destBankAccountId, sweepDate, expectedTotalCents: total }`. Replace "should refuse a wrong typed total and write nothing" (~250) with "should refuse a stale expected total with 409 total_changed and write nothing". Lines ~263 and ~411 (`{ ...createBody, boardMinute: undefined }`) take the new shape. New tests: an unmatched gift previews as `not_in_bank` with `canPost: false`, and create answers 409 `rows_refused` naming it and writes nothing (3 ids, L1); a gift matched in an open session is accepted; a stale-tab body (`bankAmountCents` + `boardMinute` only) is 400 `invalid_amount`; the new body plus the three legacy keys is 201 and the leg and every copy have `board_minute` NULL (L4); a prior-year gift posts for the admin with no reason; the `sweep_batch_created` audit row has the new fields; the detail GET returns the two labels and `bankStatus: "waiting"`, then `"cleared"` after the leg is marked reconciled, with no party, memo or donor key; the board@ notice test (~538) is unchanged and its body contains no balance figure (L6). The legacy-approved (~434), pending (~459) and lump (~475) tests are untouched (the lump test sends `boardMinute` to the *transactions* route).
- **`e2e/ledger-sweep-batch-ui.spec.ts`:** createBody (~121) swaps keys. Add: opening the Batch dialog on a fresh batch shows the instruction card (amount, both account names, reference), "Not yet matched to a bank statement line" and "Copy amount"; after the leg is marked reconciled the card is gone and the line reads "Cleared on a bank statement." The Treasury-guide test keeps "An approved batch cannot be voided" and the no-"lump" assertions and adds: the text contains "bank deposit" and "the money has not moved until you make the transfer" (case-insensitive) and does **not** contain "board-minute" or "amount that reached the bank".
- **`e2e/ledger-sweep-builder.spec.ts`:** delete every `#sweep-bank-amount` and `#sweep-board-minute` fill (lines ~143-144, 165-166, 197-198, 227-228, 246-247, 265-266, 275-276). Replace "should block Post on a wrong amount and show the difference" (~242) with "should show a signed amber warning when the sweep takes Public Funds below zero, repeat it in the confirm dialog, and still post" (arrange by inserting a tagged posted Public Funds expense larger than the gifts so the balance goes negative; cleanup by the memo tag; assert the alert contains `-$`, the dialog says "will be -$", the sweep posts: L3). Replace "should ask a manage user for a reason on a prior-year gift" (~270) with "should not ask for a reason on a prior-year gift and should post for a manage user". Add: an unmatched gift is under Held back with the not-matched note and a link to reconciliation and cannot be ticked into a review; empty state (b); the done screen shows "Sweep entries recorded", the amount, both account names, the reference, and "Copy amount" puts the plain amount on the clipboard (grant `clipboard-read` and `clipboard-write`); "View the batch" opens the dialog; the 360px test (~321) also covers the done screen with the card (no horizontal scroll). The double-click (~189) and B7 drift (~208) tests keep their logic minus the two fills.
- **`e2e/ledger-move-transaction.spec.ts`** (~257-264): the link is "Open the sweep page"; after following it the moved gift is under **Held back** with the not-matched note (not preselected, no `Review sweep` available for it) and nothing was recorded.
- **`e2e/ledger-large-payment-notice.spec.ts`:** no sweep-field use was found; confirm it stays green and its comment pointing at the two sweep specs still reads true.

**Phase 5 live checks** (each records an observed rate; DECISION-133 names them for its accepted residuals, per design-writing rule a):
- **L1** hand-POST unmatched ids for 3 gifts: expect 3/3 refused `not_in_bank`, 0 rows written.
- **L2** a create whose `expectedTotalCents` is 1 cent off: 409 `total_changed`, 0 rows (the page's own controller cannot produce it, so the API call is the only way to exercise it).
- **L3** the negative-balance sweep: alert shown 1/1, confirm sentence shown 1/1, sweep posts 1/1 (warn, never refuse).
- **L4** new body plus legacy keys: 201, `board_minute` NULL on the leg and all N copies (N+1 of N+1); stale-tab body 400 `invalid_amount`.
- **L5** the audit trail replaces the attestations: every created batch has exactly one `sweep_batch_created` row naming the actor and the new fields (k of k), and the count of users holding `ledger.record` on the dev database is recorded (the residual "any `ledger.record` holder can post any sweep" is measured here for the dev roster; production roster unmeasured).
- **L6** over-threshold sweep: exactly one `blocked_non_production` board@ row, body has the count, total, date and fund names and no balance figure.
- **L7** an unmatched leg appears as a match candidate and as an outstanding payment in a later Club reconciliation session (believed per `getCandidateTransactionsForMatching` and `reconciliation-outstanding.ts`; unmeasured until this check).

## Edge Cases & Risks

- **Matched in an open session counts; a later unmatch does not endanger a posted sweep** (only void is blocked while matched). A session reopened between review and post is caught by the locked read (`not_in_bank`, 409, refresh panel).
- **A gift with no bank account** that is not reconciled can never be matched: it is simply `not_in_bank`, and the copy tells the treasurer to set its account first. Production has 0 such gifts (and 0 unmatched ones: the 2026-12-21 read was 2 reconciled, 0 matched-open, 0 neither), so the gate removes nothing on launch day; no "reconcile first" note.
- **A legacy-toggle reconciled gift with a null `bank_account_id`** is in the bank by the shared predicate and raises `noAccountCount` in the account warning.
- **Entries precede money.** If the transfer is never made, the Foundation's books overstate cash until the leg is noticed. Backstops: the dialog's "Not yet matched" line, the outstanding-payment list at the next reconciliation (L7), and void. Month-end straddle: documented in the guide, no code.
- **Negative balance is advisory, not locked.** The balance is read inside the create transaction without a lock on the fund, so the audit figures can differ by a concurrent write; the warning on screen is the same read. Accepted. Public Funds' current -$16.00 is a production fact; this change neither fixes nor hides it.
- **Stale tab across the deploy.** Old keys are ignored for one release (B-236); a stale tab gets 400 `invalid_amount` with a reload instruction rather than an opaque `invalid_body`. A tab that receives a code it does not know falls to `verify` (re-preview, "check the registers"): safe and untidy, accepted.
- **Aliasing is refused:** `bankAmountCents` is never mapped to `expectedTotalCents`.
- **Move follow-through** lands the moved gift in Held back until its deposit is matched (the cross-entity Move requires an unreconciled, unmatched row), so the success copy and the guide say so.
- **Clipboard** can be refused by the browser: `CopyableAmount` already toasts an error; the amount stays selectable text next to the button.
- **360px:** the card, the confirm dialog and the held-back list must not scroll sideways; the card's `<dl>` is one column below `sm`.
- **Self-targeting residual (DECISION-133, not re-litigated):** any `ledger.record` holder can post any sweep with no attestation; the controls are the in-bank gate, the audit note, the over-threshold `board@` email and void.
- **Durable-claim exception does not apply:** the notifier is unchanged, returns `not_needed | queued | failed` and records no "sent" claim.
- **Brand:** `rounded-2xl` cards, `rounded-lg` buttons, `ConfirmDialog` (not destructive), copy says "posted" and "emailed", never "approved" or "delivered"; no donor, party or memo in the instruction card; fund names only from `FundLabels`.

## Out of Scope

- The "Waiting for the bank transfer" list on the sweep page and any reminder email (B-233); labelling the leg as a sweep in the reconciliation picker.
- Defaulting the From account from the gifts and refusing a mismatch (B-234); the From account's book-balance warning (B-235).
- An email of the instructions; any automatic transfer or automatic leg match.
- Correcting Public Funds' -$16.00 or the $916 sweep already posted (production books move only through audited app paths on an explicit instruction, CLAUDE.md workflow rule 10).
- Removing `board_minute` or `ledgerTxnCosigns` columns; changing void, closeouts, the copies' category and donor mapping, acknowledgments or the `board@` notice.
- Migrating the four other hand-spelled bank labels (B-237); the read-only history of past sweeps (B-217).

## Release-notes draft (no version number; `/release-notes` assigns it at ship time)

> **The sweep to the Foundation is now: pick the gifts, confirm, then make the transfer.** The sweep page lists only gifts whose bank deposit is matched or reconciled; the rest wait under Held back with a link to reconciliation. You no longer type the amount that reached the bank, a board-minute reference, or a reason for an earlier fiscal year. The page shows the total and what Public Funds will be afterward, in amber if it would go below zero (it warns; it does not block), and asks once before it posts. After posting it tells you the transfer to make: the amount (with a Copy amount button), the From and To accounts, the date and a reference. The same instructions are in the batch window until the transfer is matched to a bank line. Board notices, voiding and receipts work as before.

## Open questions / handoff notes

- **Implementer: api-developer, then ux-developer. No database-admin.** Why not full-stack: the change is not small (the carrier, one server module, three routes, about ten components and guide files, three guide sections, three e2e specs and roughly ten unit suites), and it has a real contract between layers (the carrier types and the exhaustive copy records) that `tsc` enforces. The api-developer's contract is the carrier; the compile errors it leaves in `src/components/**` are the ux-developer's to-do list. The cost of the handoff is one intentionally red `tsc` in between, which the api-developer names in its note. api-developer owns `src/lib/**`, the three routes and their tests, `bankAccountLabel`, and the `ledger-correction.ts` copy; ux-developer owns `src/components/**`, the sweep page, the guide, the Move dialog and component unit tests; **qa** owns the e2e specs.
- **Deviations list.** Each implementer's handoff note opens "Deviations from the design". Anything beyond it routes by the CLAUDE.md size rule (under about 30 lines with no schema or API change absorbed with a note; else back to Phase 3).
- **Filing done in this phase:** DECISION-133 (Proposed) at the top of `docs/decisions.md` with cross-reference lines on DECISION-126 and DECISION-058; backlog B-233 to B-237; one Key Features bullet added to `CLAUDE.md`. `package.json` and the release notes are untouched.
- **Promote DECISION-133 to Resolved at Phase 6** after re-reading each factual sentence against QA's Established list (design-writing rule b), and at the same edit amend the Status lines of DECISION-126 and DECISION-058 from "Proposed" to "Resolved".
- **CLAUDE.md:** one bullet applied (below). Nothing else in CLAUDE.md names the typed amount or the minute, so no existing sentence is wrong.
- The architect's Phase 2 "Notes" list (12 rulings) is the checklist for the ux step; ruling 3 (delete the unreachable flag and warning), 9 (account warning, now a `SweepWarning`) and 12 (held-back and empty states) are realized above.

---

# Phase 4 — Implementation

## Phase 4 — api-developer handoff — 2026-12-21

**Owner:** api-developer
**Status:** complete (server half); tsc and 7 tests are red only inside `src/components/**`, the ux-developer's next step

### Summary
The carrier, the batch module, the three sweep-batch routes, `bankAccountLabel` and the `ledger-correction.ts` copy are done per the Phase 3 design. A gift is sweepable only when reconciled or matched (`not_in_bank`, enforced under the source lock by the one classifier). Create requires `expectedTotalCents` (409 `total_changed`); the typed amount, board minute and prior-year reason are gone; legacy keys are tolerated and ignored. Preview returns `fundBalance` before/after with a signed warning, detail returns the derived bank-transfer facts. No schema, no migration, no database touched, no script run, no server started.

### Deviations from the design
1. **`longDate` is now exported** from the carrier (it was module-private) so `describeBankTransfer` and any UI that needs the same long date share it. One word, no behaviour change.
2. **`SweepCopyValues.boardMinute` is the literal `null` and the leg insert omits `boardMinute`** as designed; the design's scan G3 said the carrier names `boardMinute` only on the legacy line, but the type and `buildSweepCopy` legitimately keep `boardMinute: null` (and `SweepBatchDetail.boardMinute: string | null` for legacy batches). The scan allows exactly those lines and the legacy-keys line.
3. **Scan G3 is split in two** (same file, `ledger-sweep-consolidation.test.ts`): lib and `app/api` (green) and components and the sweep page (red until the ux step; it is that step's checklist). Same for the `BOARD_MINUTE_MAX_LEN` and `afterCents < 0` component scans.
4. **Sweep page label not touched** (`src/app/(dashboard)/admin/ledger/sweep/page.tsx` still hand-spells `name (…last4)`); the design lists it under the ux step. `bankAccountLabel` is exported from `@/lib/ledger` for it.
5. `total_too_large` answers **400** and `total_changed` **409**, both from the same `checkExpectedTotal` call (status chosen by code), as the contract table says.
6. Comment-only edits beyond the list: `ledger-approval.ts` header, `ledger-fund-move-policy.ts` (the sentence "the sweep's board-minute is what gates ..." was now false), `ledger-transfer-policy.ts`. `ledger.ts` ~1766 is a note about the budget-approve route's own `boardMinute`, still true, so left alone.

### What I did
- Carrier `src/lib/ledger-sweep.ts`: `not_in_bank` (between `closed_out` and `no_category`, copy names reconciliation); `inBank` on `SweepClassifyInput`; `sweepTotalFits` + `checkExpectedTotal` (overflow first) replace `checkSweepTotal`; `expectedTotalCents` required on create, tolerated on preview; `LEGACY_IGNORED_KEYS` (B-236 named); `total_changed` added, `minute_required`/`total_mismatch` deleted, `reason_required` kept for void/closeout; `SweepWarning` now `exceeds_fund_balance{beforeCents,afterCents}`, `no_donor`, `gift_account_differs`; `SweepRowFlag.not_matched_to_deposit` deleted; `SweepPreviewResponse` loses `needsReason`/`typedBankAmountCents`/`differenceCents`, gains `fundBalance`; `SweepErrorBody.expectedCents`; `SweepBatchDetail` gains `fromAccountLabel`, `toAccountLabel`, `bankStatus`; `SweepBankStatus`; signed `formatSweepMoney`; `describeFundBalanceAfter`; `describeSweepWarning` rewritten; `describeBankTransfer`, `SweepBankTransfer`, `SWEEP_ENTRIES_FIRST_NOTE`, `SWEEP_BANK_STATUS_COPY`; copy rewrites (future_date, invalid_amount, total_changed, prior_fiscal_year flag); `BOARD_MINUTE_MAX_LEN` import and re-export removed.
- `src/lib/ledger.ts`: `bankAccountLabel`.
- `src/lib/ledger-sweep-batch.ts`: one `toClassifyInput` (evaluator and `listSweepCandidates`), `inBank = isTransactionReconciled || matchedIds.has` (in memory, no SQL filter); evaluator `fundBalance`, `exceeds_fund_balance`, `gift_account_differs`, `sourceBankAccountId` on `SweepEvalInput`; create order refusals, `no_rows`, `manage_required`, `checkExpectedTotal`; leg insert and copies carry no minute; audit note with `expectedTotalCents`, `priorFiscalYear`, `balanceBefore/AfterCents`, `reconciledCount`, `matchedOpenCount` and a fixed `details` sentence; detail derives labels and `bankStatus` (leg only); `getSweepBatchDetail` and `voidSweepBatch` use `isTransactionReconciled`.
- Routes: header comments rewritten (no approver or `pending` text), `maxDuration = 60` kept with a reworded comment.
- `ledger-correction.ts`: "minuted sweep" now "sweep to the Foundation" (three strings and their three pins).

### Outputs
- Files: `src/lib/ledger-sweep.ts`, `src/lib/ledger-sweep-batch.ts`, `src/lib/ledger.ts`, `src/lib/ledger-correction.ts`, `src/lib/ledger-approval.ts` (comments), `src/lib/ledger-fund-move-policy.ts` (comment), `src/lib/ledger-transfer-policy.ts` (comment), `src/app/api/admin/ledger/sweep-batches/route.ts`, `.../preview/route.ts`, `.../[legId]/route.ts`.
- Tests written and passing: suite A `ledger-sweep.test.ts` (items 1-12), B `ledger-sweep-batch.test.ts` (1-11, incl. agreement, lock-time, no-minute-through-a-cast, audit note, fundBalance, gift_account_differs, candidate/evaluator parity over five bank states, detail bankStatus and labels), C route tests (`route.test.ts`, new cases in `preview/route.test.ts`), F `ledger.test.ts` (`bankAccountLabel`), G `ledger-sweep-consolidation.test.ts`, plus `ledger-correction.test.ts` pins.
- Contracts (all gated as before: create/preview `ledger.record`; detail view/record/manage/approve): create takes `{sourceIds, sourceBankAccountId, destBankAccountId, sweepDate?, expectedTotalCents}` and answers 201 `SweepBatchCreatedResponse` or 400/403/404/409 per the design table (`total_changed` 409 carries `derivedCents` and `expectedCents`); preview takes the same minus `expectedTotalCents` (tolerated) and returns `fundBalance`; detail returns the three new fields.
- Consumers grepped: `grep -rn "needsReason\|typedCents\|total_mismatch\|minute_required\|BOARD_MINUTE_MAX_LEN\|fundBalanceCents\|unmatched_sources\|not_matched_to_deposit" src/components src/app` and `tsc`; e2e specs still reference the old body (qa's step): `e2e/ledger-sweep-batch-api.spec.ts`, `-batch-ui.spec.ts`, `-builder.spec.ts`.

### Gate
- `pnpm test`: 5849 passed, 7 failed of 5856. Every failure is in `src/components/admin/ledger/sweep-*` (6) or is the consolidation scan that lists the components still naming removed concepts (1): `sweep-batch-builder.test.tsx` (2: review step, custom fund name), `sweep-builder-logic.test.ts` (4: `canSubmitSweep`, post controller fix error, `interpretCreateFailure` exhaustive map, `total_mismatch`), `ledger-sweep-consolidation.test.ts` "no sweep component or page names a removed concept" (offenders: `sweep-batch-builder.tsx`, `sweep-builder-logic.ts`, `sweep-review-panel.tsx`). All lib and route suites are green.
- eslint on every changed lib and route file: clean.

### tsc errors left for ux-developer (all in `src/components/admin/ledger/`)
- `sweep-batch-builder.tsx(272)`: `needsReason`.
- `sweep-builder-logic.ts`: line 10 `BOARD_MINUTE_MAX_LEN` import; 77, 107, 144 `needsReason`; 173 `minute_required` in `CREATE_CODE_KIND`; 235 and 238 `total_mismatch` and `typedCents` (now `expectedCents`, code `total_changed`).
- `sweep-review-panel.tsx(313)`: `needsReason`.
- Tests: `sweep-batch-builder.test.tsx` (173, 238 `fundBalanceCents`, 260, 295 `unmatched_sources`), `sweep-builder-logic.test.ts` (59, 83, 93, 102, 185, 240, 401), `sweep-batch-dialog.test.tsx(26)` (detail fixture needs `fromAccountLabel`, `toAccountLabel`, `bankStatus`).
- No error in the sweep page or any file outside the sweep components.

### Open questions / handoff notes
- **Next agent: ux-developer.** The carrier is the contract; `describeFundBalanceAfter`, `describeBankTransfer`, `formatSweepMoney`, `SWEEP_BANK_STATUS_COPY` and `SWEEP_ENTRIES_FIRST_NOTE` are ready. `exceeds_fund_balance` is decided only by the server; the UI prints `describeSweepWarning` and never tests `afterCents < 0` (scan-pinned). `SweepErrorBody.expectedCents` replaces `typedCents`.
- The create route does not return instruction text; build it with `describeBankTransfer` from the 201 body and the labels you already hold (the page's `bankAccountLabel` migration is yours).
- A server that is newer than a stale tab: unknown codes already fall to `verify`.
- The e2e `createBody` needs `expectedTotalCents` and every gift fixture needs `reconciled: true` (or a match), per the design's e2e section.


## Phase 4 — ux-developer handoff — 2026-12-21

**Owner:** ux-developer
**Status:** complete (client half). Gate: `pnpm exec tsc --noEmit` clean; `pnpm lint` 0 errors (2 pre-existing warnings in files not touched: `e2e/santas-workshop-storybook.spec.ts`, `budget-context-panel.tsx`); `pnpm test` 349 files, 5880 tests, all passed (the six red component tests and the red scan are green); `pnpm build:only` passes. No server started, no DB touched, no script run.

### Deviations from the design
1. **No dev-server look at 360px / 1280px.** The sweep page needs a signed-in admin on a database; I did not start one (no safe local DB sign-in). Layout is mobile-first by construction (card `<dl>` is one column below `sm`, `break-words`, 44px targets) but it is **unverified in a browser**: qa should check the done screen and the batch dialog at 360px.
2. **Component tests are static markup (the repo's vitest env is node, no jsdom).** Interactions (Copy amount writes `916.00`, stale_total keeps the selection and re-previews, View the batch opens the dialog) are pinned by calling the function components directly (CopyableAmount's `onClick`, the instruction card's `copyText`), by controller tests in `sweep-builder-logic.test.ts`, and by source scans of the builder; the clicking versions are for qa's e2e.
3. `src/lib/sweep-lump-retired.test.ts` test title renamed (the design lists it; one line, no behaviour).
4. Fixed a pre-existing missing space in the books-register guide ("Community Moneyleaves", a JSX newline after `{labels.activity}`) while rewording the same line.
5. `sweep-batch-summary.tsx`: one comment reworded (no "approver"). Batch dialog falls back to "No bank account recorded" for a null account label in the instruction card.
6. The confirm dialog's description is a small `ConfirmCopy` span tree (the ConfirmDialog wraps it in a `div`, so block spans, not `p`).

### What I did
- `CopyableAmount`: optional `copyText` (copies, toasts and titles what was copied).
- `sweep-builder-logic.ts`: carrier `formatSweepMoney` re-exported; `canSubmitSweep` without typed/minute/reason; new `sweepTierLine` copy; `reviewSignature` adds `fundBalance`; `CREATE_CODE_KIND` (`total_changed: "stale"`, deleted codes gone); `stale_total` in `CreateFailure` and `PostResult` (controller re-armed); `SweepPostBody.expectedTotalCents`; `describeSweepConfirm`.
- New `sweep-transfer-instructions.tsx`; review panel (amber `role="alert"` negative-balance block above the gift list, "Things to know" filters it out, "Date and accounts", no bank amount/minute/reason, wait note only when `willNotifyBoard`); builder (expected total, stale_total in place, ConfirmDialog sentences, done screen with entries-first note, instruction card, reconciliation link, View the batch, empty states a/b/c, Held back opens for waiting-for-bank or a missing preselect); batch dialog (status line; card only while `waiting`); sweep page (`bankAccountLabel`, reconciliation link, intro sentence).
- Guide: itemized-sweep (new steps, "After you post: make the transfer", "Month ends", void line), zeffy-fund-routing, books-register; Move dialog copy and "Open the sweep page".
- Tests: suites D and E (`sweep-builder-logic.test.ts`, `sweep-batch-builder.test.tsx`, new `sweep-transfer-instructions.test.tsx` incl. CopyableAmount `copyText`, `sweep-batch-dialog.test.tsx`, `move-transaction-dialog.test.tsx`, `treasury-guide-labels.test.tsx`).

### Outputs (files)
`src/components/members/copyable-amount.tsx`; `src/components/admin/ledger/{sweep-builder-logic.ts,sweep-transfer-instructions.tsx,sweep-review-panel.tsx,sweep-batch-builder.tsx,sweep-batch-dialog.tsx,sweep-batch-summary.tsx,move-transaction-dialog.tsx}`; `.../guide/{itemized-sweep-section,zeffy-fund-routing-section,books-register-section}.tsx`; `src/app/(dashboard)/admin/ledger/sweep/page.tsx`; tests listed above plus `src/lib/sweep-lump-retired.test.ts`.

### Open questions / handoff notes
- **Next agent: qa (Phase 5).** E2E specs are untouched and stale: `ledger-sweep-batch-api/-ui/-builder.spec.ts` and `ledger-move-transaction.spec.ts` (~257, link now "Open the sweep page"; moved gift lands under Held back), `e2e/helpers/ledger-fixture-cleanup.ts` comment (~160).
- Click through: select step with an unmatched gift (Held back open, note, reconciliation link); review (no typed fields, Post enabled at once); negative-balance alert plus amber confirm sentence; done screen (heading, entries-first note, card, Copy amount, View the batch, Open bank reconciliation); batch dialog on a fresh batch (card) vs a reconciled one (no card); 360px for done and dialog.
- Copy strings the club may refine: the entries-first note and instruction steps (carrier), the empty-state sentences, the guide's "Month ends" paragraph, "Open the sweep page".

## Files Created

- `path/to/file` — purpose

## Files Modified

- `path/to/file` — what changed

## Schema Changes

- [Tables / columns added, or "none"]
- Migration file: `drizzle/migrations/NNNN_*.sql` (idempotent)

## Implementer Notes

[Tradeoffs taken, anything that diverged from the design and why.]

---

# Phase 5 — Verification (qa)

## Phase 5 — Verification — 2026-12-21

**Owner:** qa
**Status:** complete

### Summary
**Verdict: PASS.** Measured on the worktree `claude/sweep-select-and-confirm-258c21` at the merge commit `9bed43f` (main at v1.107.0 plus the Phase 4 WIP), with only the five e2e files listed under Outputs modified on top. tsc, lint, 364 files / 6017 unit tests and `pnpm build:only` are green; 64 e2e tests across the five affected specs ran against a dev server on :3088 and 63 passed, 1 skipped by design (empty state b, see handoff notes); live checks L1 to L7 all observed at their expected rate; the 360px done screen and batch dialog have no horizontal scroll and look right. No implementation defect found.

### What I did
- **E2E specs updated** (qa owns these): `e2e/ledger-sweep-batch-api.spec.ts`, `-batch-ui.spec.ts`, `-builder.spec.ts`, `e2e/ledger-move-transaction.spec.ts` (button "Open the sweep page", moved gift is under Held back; a second test in the same file, the cross-entity "open the sweep builder with the moved gift preselected", was also stale because a cross-entity moved gift is unmatched, so it now asserts Held back), and the comment in `e2e/helpers/ledger-fixture-cleanup.ts`. `ledger-large-payment-notice.spec.ts` needed no change and stayed green.
  - Fixtures: every gift is reconciled by default (the legacy toggle the shared predicate counts); `inBank: "none"` and `"matched"` (an open session, a bank line and a `ledger_reconciliation_matches` row, removed by session in cleanup) in the API spec; `inBank: false` in the builder spec.
  - New API cases: stale expected total 409 `total_changed` (L2, then the same gifts post once the total agrees); unmatched gifts `not_in_bank` on preview and 409 `rows_refused` (3 of 3) on create, nothing written (L1); gift matched in an open session accepted and counted `matchedOpenCount`; stale-tab body 400 `invalid_amount` (L4); new body plus the three legacy keys 201, `board_minute` NULL on the leg and all copies (L4); prior-year gift posts for the admin with no reason and exactly one `sweep_batch_created` row names the actor and the new fields (L5); balance before/after and `exceeds_fund_balance` warning below zero with `canPost` still true (L3 API half); detail returns both account labels and `bankStatus` waiting then cleared, no party/memo/donor key; unmatched leg is a match candidate (L7); the board@ notice contains no "balance" (L6).
  - New UI cases: batch dialog card and "Not yet matched" on a fresh batch, gone once the leg is reconciled (reads "Cleared on a bank statement."); guide text adds "bank deposit" and "the money has not moved until you make the transfer" and no "board-minute" or "amount that reached the bank"; builder: nothing to type (no `#sweep-bank-amount`, `#sweep-board-minute` or reason field), signed amber alert plus the confirm sentence and the sweep still posts (L3), done screen with entries-first note, amount, both account names, reference, Copy amount (clipboard holds the plain `x.xx`), View the batch and the reconciliation link, unmatched gift under Held back (open, reason, reconciliation link, no tick box, a preselected unmatched id is dropped from the review), prior-year gift needs no reason, 360px now also covers the done screen with the card and the batch dialog.
- **Gates**, run in order on the same tree: `pnpm exec tsc --noEmit` PASS; `pnpm lint` PASS (0 errors, the 2 known warnings in `e2e/santas-workshop-storybook.spec.ts` and `budget-context-panel.tsx`, neither touched); `pnpm test` PASS, 364 files, 6017 tests, 8.05s; `pnpm build:only` PASS (route table printed, no errors).
- **E2E run** (single worker, dev server `pnpm dev -p 3088`, `DATABASE_URL` host `ep-orange-sunset-am8erati` verified not the production endpoint; `.env.local` is loaded by the `test:e2e` script, which never sets `PROD_DATABASE_URL`; no `scripts/*` run; no email allowlist touched):

| Spec | Total | Passed | Failed | Skipped |
|------|-------|--------|--------|---------|
| `ledger-sweep-batch-api.spec.ts` | 21 | 21 | 0 | 0 |
| `ledger-sweep-batch-ui.spec.ts` | 6 | 6 | 0 | 0 |
| `ledger-sweep-builder.spec.ts` | 13 | 12 | 0 | 1 (empty state b) |
| `ledger-move-transaction.spec.ts` | 15 | 15 | 0 | 0 |
| `ledger-large-payment-notice.spec.ts` | 10 | 10 | 0 | 0 |
| Total | 65 | 64 | 0 | 1 |

  Durations 1.2 m, 1.9 m (ui and builder together), 1.3 m (move and notice together). Passed on the first run; I did not iterate on any red.
- **Live checks** (observed rates):

| Check | Result |
|-------|--------|
| L1 hand-POST 3 unmatched gifts | 3/3 `not_in_bank` on preview and on the 409 `rows_refused`; 0 rows written |
| L2 total 1 cent off | 409 `total_changed` with `derivedCents` and `expectedCents`, 0 rows; same gifts then post 201 |
| L3 negative balance | alert shown 1/1 (UI), confirm sentence shown 1/1, sweep posted 1/1; Post stayed enabled; API half 1/1 |
| L4 legacy keys | 201 with `board_minute` NULL on the leg and 3 of 3 copies (4/4); stale-tab body 400 `invalid_amount`, 0 rows |
| L5 audit trail | 1 `sweep_batch_created` row for 1 batch, actor = the admin, new fields present (1/1); also read in the matched-in-open-session case (`reconciledCount` 0, `matchedOpenCount` 2). Dev roster: **4 active users hold `ledger.record`** (production roster unmeasured) |
| L6 over-threshold | exactly 1 `blocked_non_production` board@ row per batch; body has count and total; no balance figure, no approval link, no donor or memo |
| L7 unmatched leg | listed by `getCandidateTransactionsForMatching` for the Club account as an expense of the batch total (1/1). The outstanding-payment list in a later session was **not** exercised end to end (it is a pure summary of the same unmatched posted rows, pinned by `reconciliation-outstanding.test.ts`) |

- **360px look** (Playwright screenshots, since deleted with the throwaway spec; viewed by me): select list with the held-back note and a collapsed Held back card; review with the amber negative-balance alert above the gift list; confirm dialog (balance sentence and the amber sentence, fits the viewport); done screen (entries-first note, card with the five rows stacked one column, steps, Copy amount at 44px height, the toast overlaps the links only while it is showing); batch dialog (status line then the card, scrolls inside the dialog). Page overflow is asserted `<= 0` in the 360px e2e for list, review, done screen and batch dialog.

### Regression Tests Added
- `ledger-sweep-batch-api.spec.ts` "should preview an unmatched gift as not_in_bank, refuse a hand-built create with 409 rows_refused, and write nothing" (guards the server-side in-bank gate, not just the page).
- `ledger-sweep-batch-api.spec.ts` "should refuse a stale expected total with 409 total_changed" and the stale-tab and legacy-key cases (guard the replacement for the typed-amount check).
- `ledger-sweep-builder.spec.ts` "should list an unmatched gift under Held back ... and never let it into a review" and `ledger-move-transaction.spec.ts` (two tests) (guard the Move follow-through that would otherwise land the treasurer on a held-back row with a button that promises a sweep).

### Coverage on Critical Modules
Not run (no change to `events.ts`, `permissions.ts` or `members.ts`; the sweep carrier and batch module are covered by the Phase 4 suites, which are green).

### Feature-Gate Audit

| Route or action | `auth()` present? | `hasFeature(...)` present? | Correct `FEATURES.*` key? |
|-----------------|-------------------|----------------------------|----------------------------|
| `POST /api/admin/ledger/sweep-batches` (create) | yes (`authorizeSweep`, 401) | yes (403) | `LEDGER_RECORD`; prior-year tier additionally `LEDGER_MANAGE` (server-side `manage_required`) |
| `POST .../sweep-batches/preview` | yes | yes | `LEDGER_RECORD` |
| `GET .../sweep-batches/[legId]` (detail) | yes | yes | any of `LEDGER_VIEW`, `LEDGER_RECORD`, `LEDGER_MANAGE`, `LEDGER_APPROVE` (unchanged; the three new fields are account names and a status, no PII) |
| `/admin/ledger/sweep` page | yes | yes (`LEDGER_RECORD`, `LEDGER_MANAGE` for the manager controls) | `LEDGER_RECORD` |

Read from the route files, not inferred from tests. 401 signed-out and 403 without the feature are asserted in the API spec's first test for create, preview, detail, void and closeouts.

### Open questions / handoff notes
- **Next agent: analyst (Phase 6).**
- **Unmeasured:** the empty state (b) e2e (all gifts waiting, none ready) skips because the dev database holds 3 real reconciled, unswept Quicken-import gifts, so a ready gift always exists. It is pinned by `sweep-batch-builder.test.tsx` (static markup) and the copy appears in the held-back note screenshot path; I did not see the empty state (b) in a browser. L7's outstanding-payment half is likewise unmeasured end to end.
- **Observation, not a defect:** the negative-balance alert on the review step says "Activity Fund is already -$X. This sweep is ... After it ... will be -$Y" when the balance was already negative, and the confirm dialog shows the same fact twice (the always-printed balance line plus the amber sentence). Duplicative but not wrong; ux may want to drop one when the amber sentence is present.
- **Observation:** the Phase 4 note that the ux step did no browser check is now closed for the done screen, confirm dialog, review and batch dialog at 360px.
- `pnpm dev` regenerated an untracked `AGENTS.md` in the worktree; I deleted it (next dev re-creates it). My throwaway screenshot spec `e2e/tmp-qa-sweep-shots.spec.ts` was deleted; its fixtures (tag `QATEST E2E Sweep Shots`) were removed by its own cleanup and a leftover check on the dev DB returned 0 rows for every `QATEST E2E Sweep%` tag and 0 fixture sessions. Dev server on :3088 stopped.
- Nothing committed.

### Outputs
- Modified (tests only): `e2e/ledger-sweep-batch-api.spec.ts`, `e2e/ledger-sweep-batch-ui.spec.ts`, `e2e/ledger-sweep-builder.spec.ts`, `e2e/ledger-move-transaction.spec.ts`, `e2e/helpers/ledger-fixture-cleanup.ts` (comment).
- This work-log section. No decisions logged (DECISION-133 stays Proposed until Phase 6).

### Verdict: PASS

---

# Phase 6 — Shipped vs Intent (analyst)

**Owner:** analyst
**Status:** complete
**Date:** 2026-12-21

### Summary
I re-read the user's request, my Phase 1, the architect and tech-lead rulings and QA's Phase 5 PASS, then read the shipped diff (45 files under `src` and `e2e` since `3fa9b46`, plus the five uncommitted e2e edits). The feature delivers what the user asked for: select bank-confirmed gifts, confirm once, entries post, the app says what transfer to make, and nothing about an amount, minute or reason is asked. I made one small fix of my own (the duplicated negative balance in the confirm dialog, below), promoted DECISION-133 to Resolved after correcting four sentences against QA's measurements, and found two things QA left unmeasured that I accept and track.

## VERDICT

**SHIP WITH NOTES.** Nothing blocks the ship. Three follow-ups are tracked (B-236 existing, B-238 new, B-233 existing with an added check).

## ONE-LINE TAKE

> The treasurer now ticks gifts whose deposit is already in the bank, confirms once, and is told the exact transfer to make; the controls that used to be typed attestations are now a server-enforced gate, a server-checked total, a loud signed warning and an audit note.

## What's Working

- **The user's verbs are the whole flow.** Select (list shows only reconciled or matched gifts), review (derived total, per-gift category and receipt state, balance after), confirm (one `ConfirmDialog`), done screen (amount with Copy amount, From, To, date, reference, two steps, link to reconciliation, "View the batch"). QA's UI specs assert there is no `#sweep-bank-amount`, `#sweep-board-minute` or reason field, and Post is enabled as soon as the preview can post. I grepped `src` for every removed name (`bankAmountCents`, `minute_required`, `total_mismatch`, `needsReason`, `not_matched_to_deposit`, `unmatched_sources`, the two field ids): the only hits outside tests are the `LEGACY_IGNORED_KEYS` line, one route comment explaining it, and unrelated Santa's Workshop `needsReason`.
- **The gate cannot be bypassed from the API.** L1 hand-posted 3 unmatched gifts: 3 of 3 refused `not_in_bank`, 0 rows written. It lives in the one classifier under the source lock, so the page cannot list what create would refuse.
- **The replacement for the typed amount is real.** `expectedTotalCents` is the figure on screen, typed by nobody; L2 a total 1 cent off gave 409 `total_changed` with 0 rows. The int4 bound is spelled once.
- **The incident that prompted Q5 is now loud.** The review shows a signed amber alert above the gift list; the confirm dialog carries the same sentence; the sweep still posts (L3 1/1). The `-$16.00` signed formatter closes the `Math.abs` trap that made the old warning misprint a negative balance.
- **What the user said stays, stays.** The `board@` notice (L6: one `blocked_non_production` row, count and total, no balance figure), void, the Foundation copies and acknowledgments are untouched, and `ledger.manage` still gates a prior-year gift.

## Intent-vs-Shipped Diff

| Item | Phase 1 said | Shipped | Verdict |
|---|---|---|---|
| Verb: select already-reconciled gifts | Pick bank-confirmed gifts; "reconciled" = reconciled or matched | `not_in_bank` in the one classifier, evaluated in memory under the lock; unmatched gifts stay visible under Held back with the reason and a reconciliation link | matches |
| Verb: confirm and make the entries | Two-step flow kept (select, review, one confirm) | Same; confirm is a non-destructive `ConfirmDialog`, "Post sweep" | matches |
| Verb: instructions to make the bank transfer | Done screen carries amount, from, to, date, reference | `describeBankTransfer()` card plus Copy amount (plain `916.00`), entries-first note, links to both registers and reconciliation | matches |
| No amount, minute or reason asked | Remove all three | None collected or written; `board_minute` NULL on the leg and 3 of 3 copies (L4); legacy keys ignored for one release | matches |
| Q1 restrict sources | Yes, server-enforced | Yes (L1) | matches |
| Q2 what replaces the typed amount | Layered; `expectedTotalCents` "recommended" | Required on create, 409 `total_changed` | matches (firmer than recommended, as Phase 2 ruled) |
| Q3 matching the leg later | Nothing new needed | Leg offered as a match candidate 1/1 (L7); the later outstanding-payment listing not exercised end to end | matches, half measured (note 2) |
| Q4 persist instructions on the batch detail | Yes, derived; plus a "Waiting for the bank transfer" list on the sweep page | Derived detail (`fromAccountLabel`, `toAccountLabel`, `bankStatus`), card in the dialog only while waiting; **the waiting list deferred** | acceptable drift (Phase 2 ruling 8; B-233) |
| Q5 below zero | Warn loudly in review and confirm; never refuse | Delivered; the confirm dialog showed the fact twice, fixed in this phase | matches (after fix) |
| Prior-year gifts | Keep `ledger.manage`, drop the reason | Same | matches |
| Date semantics | Entries booked on the sweep date; keep `future_date`; rewrite guide sentences | Same; guide has "After you post: make the transfer" and "Month ends" | matches |
| Phase 1 Gap 5 from-account check | Non-blocking warning, or B-233 | `gift_account_differs` warning in "Things to know" (unit-pinned; refusing and defaulting is B-234) | matches |
| Phase 1 Gap 2 Move follow-through | Held back until matched, with updated copy | Button is "Open the sweep page"; Move copy and two Move e2e tests updated | matches |
| Phase 1 Gap 4 empty states | Two states | (a), (b), (c) shipped; (b) pinned by static markup only | matches, unmeasured in a browser (note 1) |
| Phase 1 Gap 9 audit | Add balance, counts, prior-year flag | `expectedTotalCents`, `balanceBefore/AfterCents`, `priorFiscalYear`, `reconciledCount`, `matchedOpenCount`, fixed `details` sentence (L5 1/1) | matches |

## Edge Cases

- Empty state: **pass with a note.** (a) and (c) are exercised; (b) "N gifts are waiting for their bank deposit to be matched" is covered by `sweep-batch-builder.test.tsx` (lines 118 to 139) but the e2e skipped because the dev database always holds a ready gift, so I have not seen it in a browser.
- Failure microcopy: **pass.** `invalid_amount` tells a stale tab to reload; `total_changed` has its own in-place re-preview that keeps the selection; `not_in_bank` names reconciliation; a code the page does not know falls to the existing verify path. No stack traces or raw codes reach the user.
- Permission gate: **pass.** Create and preview `ledger.record`, prior-year tier additionally `ledger.manage` (403 `manage_required`), detail view/record/manage/approve, page `ledger.record`; QA read the route files and asserted 401 and 403. No new key, no migration.
- Mobile (360px): **pass.** QA viewed select, review, confirm dialog, done screen and batch dialog at 360px and asserted page overflow `<= 0` for list, review, done screen and dialog.
- Brand: **pass.** No native dialogs in any `sweep-*` component (scan-pinned), no `rounded-full` on a control (the one hit is the non-interactive row chip), copy says "posted" and "emailed", fund names come from `FundLabels`, no donor, party or memo on the instruction card.

## The duplicated negative balance (QA's observation): fixed before ship

QA saw the confirm dialog state a below-zero balance twice in two adjacent paragraphs ("Public Funds will be -$16.00 after this sweep." and then the amber "... After it, Public Funds will be -$16.00."). I decided it should not ship that way: the confirm dialog is the one place the user reads slowly, and a repeated sentence there reads as a rendering bug and teaches people to skim. The fix is two lines in `describeSweepConfirm` (`src/components/admin/ledger/sweep-builder-logic.ts`): when the server's `exceeds_fund_balance` warning is present, the plain balance line is null and the amber sentence carries the balance after; the plain line still prints in every other case. The UI still never computes `afterCents < 0` itself. One test in `sweep-builder-logic.test.ts` changed (the negative case now expects `balance` null and the amber sentence signed). `src/components/admin/ledger/sweep-batch-builder.test.tsx` and e2e L3 (`dialog` contains "will be -$") are unaffected. Re-run: the three affected files 103 of 103, `pnpm test` 364 files / 6017 tests green, `pnpm exec tsc --noEmit` clean, eslint clean on the changed files. I did not re-run the Playwright L3 spec; its assertion matches the amber sentence, which is still in the dialog.

I also corrected one stale comment (`src/lib/reconciliation-queries.ts`, which still pointed at the deleted `not_matched_to_deposit` flag).

## DECISION-133: re-read and promoted to Resolved

Each factual sentence was checked against QA's Phase 5 measurements. Four edits, all in `docs/decisions.md`:
1. **Item 5** said the confirm dialog "always prints the balance after and, when below zero, repeats the warning"; now says it states the balance after once, as the plain line or the amber sentence, never both (the fix above).
2. **Residual risk, L7** said the leg appearing as an outstanding payment was "believed, unmeasured"; now says the match-candidate half is measured 1/1 and the outstanding-payment half was not exercised end to end.
3. **Residual risk, roster** now records the measured dev figure (4 active `ledger.record` holders; production unmeasured).
4. **Impact** said three e2e specs; it is four (three sweep specs and the Move spec).
Also added a "Measured at Phase 5" paragraph with the observed rates for L1 to L6 and the two things not measured, changed the Status from Proposed to Resolved, and changed the cross-reference lines on DECISION-126 and DECISION-058 from "Proposed" to "Resolved". Every other sentence in the decision matches what shipped (item 1 gate and agreement, item 2 `total_changed` and overflow-first, item 3 NULL minute and the audit note's `priorFiscalYear`, item 4 manage tier, item 6 derived instructions and leg-only `bankStatus`, item 7 unchanged list, item 8 legacy keys).

**CLAUDE.md bullet** ("Itemized sweep is entries-first"): accurate against the shipped code and QA's measurements; the sentence "the confirm dialog repeats it" remains true (the dialog carries the same sentence in amber). No edit needed.

## Follow-Ups (SHIP WITH NOTES)

Each gets its own work-log entry when picked up.

1. **B-236 (existing, must-do, small): remove `LEGACY_IGNORED_KEYS` one release after this ships.** It is the only tolerance for a browser tab open across the deploy; leaving it indefinitely keeps three dead request keys alive. Already in `docs/backlog.md` with the right priority.
2. **B-238 (proposed, new): measure the two unseen pieces on the first real sweep, and give empty state (b) a deterministic test.** (a) Empty state (b) (every gift waiting for its bank deposit) was never seen in a browser, because the shared dev database always holds a ready gift; give the e2e a fixture-independent way to reach it (for example, scoping the page to a throwaway fund or session, or asserting via the component with a seeded candidates prop in a page-level test). (b) After the first production sweep and the next Club reconciliation, confirm the unmatched leg shows as an outstanding payment, and record it here; until then DECISION-133 states it as believed. Priority: should-do, low effort.

> **Proposed backlog text for the orchestrator to file (next free id is B-238):** *B-238 — Measure the sweep's two unmeasured pieces. (added 2026-12-21 from `docs/work-log/2026-12-21-sweep-select-and-confirm.md` Phase 6; priority: should-do) The empty state "N gifts are waiting for their bank deposit to be matched" is pinned only by static-markup tests because the shared dev database always has a ready gift; give it a deterministic e2e. After the first entries-first sweep on production, confirm in the next Club reconciliation that the unmatched leg appears as an outstanding payment (`reconciliation-outstanding.ts`) and record the observation in DECISION-133's residual risks.*

3. **B-233 (existing): the "Waiting for the bank transfer" list.** Phase 1 recommended it and Phase 2 deferred it. Until it ships, an unmade transfer is visible only in the batch dialog's "Not yet matched" line and at the next reconciliation. Worth doing after the club has run one sweep this way; no change to its text.

**Not a follow-up, but for the user to know:** Public Funds on production is currently -$16.00 (the 2026-12-21 read). The next sweep's review and confirm will therefore use the "already -$X" wording (unit-pinned, not seen live). This feature does not change those books; correcting them is a separate audited-app-path decision for the user.

## Red Flags

None. Nothing has to change before this ships.

### What I did
- Re-read the work-log in full, the diff stat, DECISION-133, the CLAUDE.md bullet, backlog B-233 to B-237.
- Grepped `src` for every removed concept; read `describeSweepConfirm`, `describeFundBalanceAfter`, the audit note write and the guide's "Month ends" text against the decision.
- Fixed the duplicated confirm sentence (2 lines plus 1 test line), one stale comment, and the DECISION-133 wording; promoted DECISION-133 and flipped the cross-reference statuses.

### Outputs
- `src/components/admin/ledger/sweep-builder-logic.ts` and `sweep-builder-logic.test.ts` (confirm copy), `src/lib/reconciliation-queries.ts` (comment), `docs/decisions.md` (DECISION-133 Resolved plus the DECISION-126 and DECISION-058 status cross-references), this work-log. Not touched: `package.json`, release notes, the backlog file (B-238 text above is for the orchestrator to file), CLAUDE.md. Nothing committed.

### Open questions / handoff notes
- Orchestrator: file B-238; run `/release-notes` at ship time (the draft is under Phase 3); `/pre-push` runs the full e2e once on the combined tree. I did not re-run Playwright after my two-line change; the only e2e line that touches the dialog text asserts "will be -$", which the amber sentence still contains.

---

## Orchestrator close-out (2026-12-21)

- B-238 filed in `docs/backlog.md` (Soon) from the Phase 6 proposal.
- After the Phase 6 confirm-copy change, the orchestrator re-ran the three sweep specs on :3088 (`ledger-sweep-batch-api`, `-batch-ui`, `ledger-sweep-builder`): 39 passed, 1 skipped (empty state (b), see B-238), 0 failed. `tsc` clean, lint 0 errors.
- Not done here, by design: version bump and release notes (the draft is under Phase 3); `/pre-push` and the full serial e2e run on the combined tree at push time. Nothing pushed, no PR opened.
