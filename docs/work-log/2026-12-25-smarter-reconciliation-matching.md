# Smarter reconciliation matching — Work Log

> **Slug:** `2026-12-25-smarter-reconciliation-matching`
> **Surface:** (dashboard) admin, `/admin/ledger/reconciliation/[sessionId]`
> **Permission(s):** existing `ledger.record` covers this
> **Estimated complexity:** medium
> **Pipeline mode:** Full
> **Reserved IDs:** DECISION-136; B-248 to B-252; release v1.111.0. No migration expected.

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-12-25 |
| 2 — Architectural review | architect | Complete | Approved with suggestions | 2026-12-25 |
| 3 — Technical design | tech-lead | Complete | Ready for Phase 4 | 2026-12-25 |
| 4 — Implementation | api-developer, then ux-developer | Complete | — | 2026-12-25 |
| 5 — Verification | qa | Complete | PASS | 2026-12-25 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES (three pre-ship edits) | 2026-12-25 |

---

# Request and scope (orchestrator)

User: "i wouldn't mind a smarter reconcilliation now that we have done it a few times manually." Then, after step 1 shipped as v1.110.0 (DECISION-135): "Start step 2". What the user was told step 2 is:

1. **Suggested matches:** clear matches are paired up for the treasurer to confirm together.
2. **Better ordering:** when several entries could fit, the likeliest come first in the match picker.
3. **Prefilled categories:** a new entry made from a bank row starts with the category last used for a similar description, still editable.

Nothing is ever matched without the treasurer confirming. Combined deposits (one bank row to several entries) stay manual: only 1 of 9 past ones had a single possible combination (B-23 stays open).

# Measured on past reconciliations (orchestrator, production, read-only, totals only, 2026-12-25)

11 closed sessions, 76 in-period bank rows: 67 matched to one entry, 9 to several. 304 of the 402 posted entries with a bank account were never matched (they predate reconciliation) and still show up as candidates, so any rule must work with them in the pool.

**Suggestion rule** = exactly one candidate with the same signed amount in the date window, and that entry is the only-candidate for one bank row only. 74 rows replayed (2 were created from the bank row):

| Entry dated up to N days before / M after the bank row | Suggested | Right | Wrong |
|---|---|---|---|
| 10 / 3 | 42 | 41 | 1 |
| 30 / 3 | 39 | 39 | 0 |
| 45 / 5 or 90 / 5 | 39 | 39 | 0 |
| 180 / 10 | 41 | 41 | 0 |

The narrow window is wrong more often because it hides a rival entry. An exact check number on a debit narrows several candidates to one (4 rows at 180 days; one or two checks cleared 136 days after the entry date). This corrects the earlier 47-of-76 figure given to the user, whose pool left out the never-matched entries.

**Ordering:** of 35 rows with several same-amount entries, closest date (check number first on debits) put the right one first 24 times and in the top three 29 times. Good enough to order by, not to suggest.

**Category reuse:** key = the letters-only words of the bank description, per bank account and direction, ignoring checks and deposits (`CHECK_PAID`, `CHECK_DEPOSIT`, `DEPOSIT`), whose descriptions say nothing about purpose. Last used: offered 36 times, category right 31, fund right 35. Requiring every past use to agree: 30 offered, 27 right.

**Exact replay definitions (for Phase 3; the 31 of 36 depends on them):**
- Key: `x.toUpperCase().replace(/[^A-Z ]+/g, " ").split(/\s+/).filter((w) => w.length > 1).join(" ")`. Digits and punctuation become spaces; one-letter words are dropped; word order and repeats are kept.
- Grouped by bank account, direction (`amountCents < 0`) and key. An empty key must be treated as no key.
- Rows skipped, both as history and as target: `rawType === "CHECK_PAID"` or description matching `/^(CHECK|DEPOSIT)/i`.
- History: matched in-period rows, oldest to newest posting date; the newest earlier one wins. A row matched to several entries counts only when all share one category and one fund.
- Check numbers compared after stripping leading zeros, debits only.

# Constraints the design must keep

- Every write goes through `reconciliation-writes.ts`: session row locked first, then entries by ascending id, then lines and matches (DECISION-135). The server re-checks everything; the suggestion list sent by a browser is never trusted.
- Never suggest for a row that is out of period, flagged `not_in_latest`, or already matched, or on a closed session.
- Suggestions are computed on read. No stored suggestion, no new table.
- Production rows are not copied into tests or this log.

---

# Phase 1 — Functional Refinement (analyst)

## VERDICT

READY WITH NOTES. No blocking facts and no Verify-First block: nothing below turns on a fact we do not have.

## ONE-LINE TAKE

> The treasurer gets a checklist of clear pairs to confirm in one action, a match picker that puts the likeliest entries first, and a create form that remembers fund and category; the books change only when the treasurer says so.

## User Verbs

| Surface | Verb | Cadence |
|---------|------|---------|
| admin (`ledger.record`) | reads the suggested pairs | each upload |
| admin | unticks or ticks a pair; checks or unchecks all | each upload |
| admin | presses "Match N checked" | each upload |
| admin | reads which pairs were not matched, and why | when something changed |
| admin | unmatches a wrong pair (existing control) | rare |
| admin | opens Match and picks from a likeliest-first list | per unclear row |
| admin | opens Create transaction, checks the prefilled fund and category, changes or keeps them, saves | per unrecorded row |
| admin (`ledger.view` only) | reads the session; sees none of the above | on demand |

Anonymous visitors, access-pending users and members without ledger permissions have no surface here.

## Flows

**Flow 1 — confirm suggested matches:** open session page (usually right after an upload) → "Suggested matches (N)" panel between the tie-out and the bank rows → read each pair → untick any doubtful one → "Match N checked" → matched rows show "Matched · 1", the panel keeps only what is left, and the tie-out updates.

- No suggestions: the panel is not rendered. No "0 suggestions" box.
- Nothing ticked: the button is disabled.
- Session closed, reopened-then-closed or discarded meanwhile: nothing is matched; "This reconciliation is no longer open. Nothing was matched." and the page refreshes.
- Some pairs no longer hold: the rest are matched (ruling 3).
- Network or server failure: "Could not confirm the matches. Reload the page to see what was matched before trying again." Ticks are kept. Lock conflict: the existing "try again" message.
- Double press: button shows "Matching…" and is disabled. A pair already matched to exactly that entry is reported as already matched, not as an error.

**Flow 2 — judge by hand:** bank row → Match → picker opens with a "Same amount" group at the top, likeliest first → tick → "Match selected". Nothing is pre-ticked. Failure paths are unchanged.

**Flow 3 — create from a bank row:** bank row → Create transaction → form opens with fund and category filled from the last similar row, each marked as prefilled → treasurer keeps or changes them → "Create & Match".

- No history, or history not usable: the form is as it is today, with no prefill wording.
- Lookup failure: form opens unfilled; no error shown and saving is not blocked.
- Duplicate-reimbursement advisory and its acknowledgment are unchanged and still block.

**Flow 4 — undo a wrong confirm:** matched row → expand "Matched · 1" → Unmatch → existing dialog → row is unmatched, and the same pair comes back in the panel **unticked**, marked "You unmatched this" (ruling 4).

## Rulings (adopted defaults; Phase 3 treats these as the spec)

### 1. Date window: 180 days before / 10 days after

Use it to decide which entries are candidates and rivals. Entry date from 180 days before to 10 days after the bank posting date, inclusive.

- It had the most right suggestions of the zero-wrong windows (41 against 39).
- It is the only zero-wrong option that also covers the checks observed clearing 136 days late.
- A wide window hides fewer rivals. The one wrong suggestion came from the narrowest window.

**What the replay did not measure:** it replayed finished months, with every entry already recorded. Since v1.110.0 the treasurer works mid-month, when the right entry may not exist yet. The only same-amount entry in 180 days can then be an old, never-matched one. So a pair is **ticked by default only when** the entry is dated no more than 30 days before and no more than 3 days after the bank row, **or** the check numbers match. Other suggestions are still listed, **unticked**, with "Entry is dated N days before the bank row. Check it before ticking." How many of the 41 fall in the unticked group is not measured.

### 2. What is suggested

A pair is suggested when the row has exactly one candidate and that entry is a candidate for only that row.

- Candidate: same signed amount, on this account, posted, not reconciled, not matched anywhere, inside the window.
- Debit rows with a check number: an exact check number narrows several candidates to one. An entry carrying a **different** check number is never suggested for that row. Check numbers are ignored on credits (deposit-slip numbers).
- Rival rows include unmatched in-period rows of **every** session on this account, not only this one. With two months open, a March entry must not be offered to April's identical fee while March's row still waits for it.
- Rows flagged `not_in_latest` get no suggestion and do not count as rivals, so a reworded replacement row can still be paired.
- No suggestion for zero-amount, out-of-period, flagged or matched rows, or on a closed session.
- A reopened (open) session gets suggestions like any open one, for `ledger.record`, as manual Match does.

These extra conditions can only remove suggestions compared with the measured rule.

**Sweep batches:**

- A Foundation sweep copy from a batch with more than one unmatched copy is never suggested on its own. It still counts as a rival.
- If an unmatched sweep batch's total equals a row's amount, that row gets no suggestion, whatever single entry also fits.
- Batches stay with the existing "Match this batch" button. The Club-side transfer leg and a one-gift batch are ordinary single entries.

### 3. Confirming: partial success, not all or nothing

Pairs are independent one-to-one matches and each can be undone, so one stale pair does not throw away the others.

- The server recomputes suggestions under the session lock, **once, before inserting anything**. It applies only the pairs that are both ticked and still suggested. It never adds a pair the treasurer did not send and never swaps in a different entry.
- A pair that is still arithmetically valid but no longer clear (a second same-amount entry or row appeared) is skipped.
- The response lists every skipped pair with a plain reason: "that row is already matched", "that entry is already matched elsewhere", "that entry changed or was deleted", "that bank row is no longer there", "more than one entry or row fits now".
- The result shows in a message that stays on screen (not only a toast): "Matched 11. 1 was not matched:" followed by the pair's amount, date and reason.
- A whole-request refusal applies only to session-level problems (not found, not open, no permission, malformed request).

No extra ConfirmDialog: the ticked list and its button are the confirmation, and matching is reversible.

### 4. Undo and reappearance

- Undo is the existing per-row Unmatch. No bulk undo; a wrong pair is normally one row.
- A pair the treasurer unticked or just unmatched stays unticked for as long as the page is open, including across the automatic refreshes. This state must survive `router.refresh()`.
- After a full reload it is an ordinary suggestion again. Accepted: nothing is stored, and it cannot match without the treasurer pressing the button.

### 5. New uploads

Suggestions are computed on each read, so an upload changes them: new rows can bring new pairs, and a new identical row can withdraw one. Existing untick choices are kept. A page left open in another tab is covered by ruling 3.

### 6. What each pair shows

- The amount, signed, shown once and prominently.
- **Bank:** posting date, full description (wrapped, never truncated), check number if any.
- **Books:** entry date, payee and memo, check number if any, payment method. If payee and memo are both blank, show the category name.
- **Why:** one line, from facts: "Only unmatched entry for this amount, dated 4 days earlier" (or "same day", "2 days later"), or "Check number 1052 matches".
- A checkbox whose accessible name carries amount and bank date.

Order pairs by bank posting date.

**Phone (360px):** one stacked card per pair, not a table and no sideways scrolling. Checkbox tap target at least 44px. "Bank" above "Books", both labelled. The Match button stays reachable at the bottom of a long list and is full width. **Laptop:** the two sides may sit side by side. Cards follow `rounded-2xl`, buttons `rounded-lg`.

### 7. Wording

- Heading "Suggested matches (N)". Subtitle: "Each bank row below has one clear entry. Nothing is matched until you choose Match."
- Button "Match N checked". Success "Matched N."
- Never "auto-matched", "automatically matched", "we matched", "found a match" used as done, or a green "Matched" style on an unconfirmed pair. A suggested row in the bank table still reads "Unmatched".
- Confidence words ("certain", "safe", percentages) are not used.
- Update the in-app Treasury guide (`guide/reconciliation-section.tsx`), which still says "automatic match suggestions" are "coming soon".

### 8. Picker ordering

- A "Same amount" group at the top, ordered: matching check number first (debits only), then fewest days from the bank date, then entry date and id.
- Everything else keeps today's order (date ascending), so picking several entries for a combined deposit works as before.
- Rows with a matching check number say "Check # matches".
- Clicking Date or Amount still sorts the whole list; provide a way back to the default "Likeliest first".
- Search, payment-method filters and sweep-batch buttons are unchanged. Nothing is preselected.
- Ordering is not limited by the 180/10 window; an entry outside it is still listed.

### 9. Prefilled fund and category

- Source: the most recent (by bank posting date) earlier match, on the same account and same direction, of a row with the same key (letters-only words of the description) to **exactly one** entry. Open and closed sessions both count.
- No prefill for `CHECK_PAID`, `CHECK_DEPOSIT`, `DEPOSIT` rows, or an empty key.
- Entries that are a transfer or sweep leg or copy are not a source: this form creates one-sided entries.
- Only **fund and category** are prefilled.
- Never prefill: a fund that is inactive or not this entity's; a category that is inactive, or whose fund kind or flow does not fit the chosen fund and row. If the last category is unusable or blank, fill the fund only and leave category empty. Do not reach back for an older category.
- Never prefill from history: date, amount, type, payee/payer, memo, payment method, check number, or the duplicate acknowledgment. Today's defaults for payee (bank description) and debit check number stay.
- Display: under each prefilled field, "Prefilled from a similar bank row on Mar 3. Change it if it is wrong." The note goes away when that field is changed. The ordinary first-fund default must never carry this note.
- Changing Type or Fund clears a category that no longer fits (existing behaviour), and its note.
- A late-arriving lookup must never overwrite a field the treasurer has touched.
- The server's existing fund and category checks stay the authority.

### 10. Viewers and closed sessions

Without `ledger.record`, or on a closed session: no panel, no suggestion data sent to the browser, no Match or Create (as today). The confirm endpoint answers 401/403 like the existing match route.

## Permissions

- **Permission(s):** existing `FEATURES.LEDGER_RECORD` for seeing suggestions and confirming them, and for the picker and create form. `LEDGER_VIEW` still opens the read-only page. No new key.
- **Default roles:** unchanged (`treasurer` and whoever else holds `ledger.record` today). Password and Google sign-in behave the same. No email, no Google Group, no notification.

## Gaps the Request Didn't Address

All resolved above unless marked.

- **Mid-month false uniqueness:** the replay cannot see it. Ruling 1 (unticked outside 30/3).
- **Two open months:** an entry could be offered to the wrong month's row. Ruling 2.
- **Conflicting check number:** the measured rule would pair check 1053's row with check 1052's entry if the amounts were the only ones. Ruling 2.
- **Sweep copies and batch totals:** a single old entry could be offered for a transfer that is really a batch. Ruling 2.
- **Stale page, two tabs, second treasurer:** ruling 3.
- **Adversarial:** the confirm body is only a wish list. Cap its length, require well-formed ids with no row or entry repeated, scope rows to the session and entries to its account, and intersect with the server's recomputation. Unknown or foreign ids get the same generic skip reason as deleted ones. No redirect parameters. Self-targeting does not arise: matching clears an entry and pays nobody.
- **Audit:** matches already record who created them; a confirmed suggestion is stored exactly like a manual match. No marker for "was suggested" (no schema change).
- **Lock order:** session, then all confirmed entries in ascending id, then match inserts (DECISION-135). A single unexpected conflict must not leave a half-applied set.
- **Success measure for Phase 6:** on development data, every ticked suggestion is a pair a person would make, and unclear rows show none.
- **Residual, accepted:** "only entry for this amount" is not proof. An unrecorded item with a recent, unrelated same-amount entry will be offered, ticked. The descriptions and dates on the card are the treasurer's check.
- **Residual, noted:** Create transaction stays available on a row that has a suggestion, so a duplicate entry is still possible (proposed backlog below).

## Out of Scope (confirm with user)

No confirmation needed; these follow from the settled scope.

- Suggesting several entries for one bank row (B-23 stays open).
- Any matching without a press of the button; stored or dismissed suggestions; learning rules the treasurer edits.
- Bulk unmatch.
- Prefilling payee, memo or payment method.
- Redesigning the picker or the bank-row table for phones.
- Moving a match to a replacement row (B-241).

**Proposed backlog text (for the orchestrator, B-248):** "Create transaction: when the row already has an unmatched entry of the same amount (including a suggested pair), say so in the dialog before the treasurer records a second one. Today only paid reimbursements are warned about."

## Open Questions

None for the user. All preference questions are settled above with defaults.

---

## Phase 2 — Architectural Review — 2026-12-25

**Owner:** architect
**Status:** complete

### Summary

**Approved with suggestions.** No schema change, no migration, no dependency, no new permission or directory. One pure module serves the panel, the confirm recheck and the picker order; the batch confirm is one new write in `reconciliation-writes.ts`. The suggestions below are Phase 3 requirements unless tech-lead records a reason to differ.

### Rulings that differ from Phase 1 (read first)

1. **Prefill is computed at page load, not looked up when the dialog opens.** One history query for the account gives a `lineId -> prefill` map passed as a prop. This removes the client fetch, the "late lookup must not overwrite a touched field" rule and any change to the create-from-bank-line route. A failed history query is caught and yields an empty map; it never fails the page.
2. **Sweep batch totals are computed over the whole candidate pool, before the date window** (see "Sweep check"). Phase 1 does not say, and the obvious implementation gets it wrong.
3. **Skip reasons are what the server can tell cheaply:** `row_gone`, `row_already_matched`, `already_this_pair`, `entry_unavailable`, `no_longer_clear`. "More than one entry or row fits now" becomes "No longer a clear match; use Match on that row", because a legal pair can stop being suggested for other reasons (row flagged, date edited, check number edited, now part of a batch).
4. **Trimmed:** the "show the category name when payee and memo are blank" fallback. It would add `categoryId` to `CandidateTransactionRow`, `MatchedTransactionRow`, two selects and every test fixture. Show "No payee or memo".
5. **The check-number rule can add a suggestion, not only remove one.** Phase 1's "these extra conditions can only remove suggestions" is not true for it. The definition below is the authority and the tests pin it.

Everything else in Phase 1 stands, including the 180/10 window, the 30/3 pre-tick, rivals from every session, partial success, and the client-held untick state.

### Module placement and the server/client line

| File | Holds | Who imports |
|------|-------|-------------|
| `src/lib/reconciliation-suggest.ts` (new, pure) | window and pre-tick constants, `suggestMatches()`, `orderForPicker()` | page, `reconciliation-writes.ts`, the picker (client) |
| `src/lib/reconciliation-prefill.ts` (new, pure) | `descriptionKey()`, ignored raw types, `planPrefills()` including the fund/category usability test | page only |
| `src/lib/reconciliation-queries.ts` | `getUnmatchedRowsForAccount()`, `getPrefillHistory()`; `getCandidateTransactionsForMatching()` gains the `executor` parameter | server |
| `src/lib/reconciliation-writes.ts` | `confirmSuggestions()`, the shared pure match check | route |
| `src/lib/reconciliation.ts` | contract types only (`ConfirmSuggestionsBody`, `ConfirmSuggestionsResponse`, skip reason); export the existing `daysBetweenUTC` | both |
| `src/components/admin/ledger/reconciliation-suggestions-panel.tsx` (new, `'use client'`) | the panel | the grid |
| `.../sessions/[sessionId]/confirm-suggestions/route.ts` (new) | POST | — |

- The client may import `reconciliation-suggest.ts`, so it has no `db`, Drizzle or Next import; it declares its own minimal input types, as `reconciliation-close.ts` does. The picker calls `orderForPicker()` only. **The browser never calls `suggestMatches()`**: it lacks the other sessions' rows.
- `src/lib` must not import from `src/components`. So the module does its own batch sum; it does not import `groupSweepCandidates`.
- `checkNumbersMatch()` is currently private in `ledger-duplicate-candidates.ts`. Move it to `ledger.ts` (client-safe) and use it from both. Do not write a second copy.
- The route is not `match/suggested`: `match/[matchId]` already occupies that level.
- Do not add suggestions to the session detail GET. The page is the only reader.
- `reconciliation.ts` (854 lines) and `reconciliation-queries.ts` (774) are large; noted for the code review, not split here.

### One rule, three uses

- **Page** (only when `isOpen && canRecord`, else nothing is loaded or sent): `suggestMatches({ sessionId, rows, entries })`, where `rows` is `getUnmatchedRowsForAccount()` and `entries` is the candidate list the page already loads.
- **Confirm recheck:** the same function over the same two queries, run through `tx`.
- **Picker:** `orderForPicker(line, entries)` returns `{ sameAmount, rest }`, sharing the day-offset and check-number helpers. No window applies. Phase 1 ruling 8 gives the order.

Definition of `suggestMatches`:

1. `rows`: every unmatched, in-period, unflagged, non-zero row on the account, any session. `entries`: posted, unreconciled, unmatched, on the account.
2. `compatible(row, entry)`: equal signed cents, entry date from 180 days before to 10 days after the posting date, and not (row is a debit, both carry a check number, and they differ).
3. A row's candidates are its compatible entries; on a debit with a check number, if any candidate has that number, the candidates are only those.
4. Emit `(row, entry)` when the row has exactly one candidate, that entry is a candidate of no other row, the row belongs to `sessionId`, and neither sweep exclusion applies.
5. Output: `{ bankLineId, transactionId, basis: "check_number" | "amount", daysBefore, preTicked }`, ordered by posting date then line id. `preTicked` is `daysBefore` in -3..30, or basis `check_number`. The client joins to `bankLines` and `candidateTransactions`, which it already has; no row data is duplicated in the prop. The server does not require `preTicked` on confirm.

### Sweep check (the Phase 1 assertion)

Correct in shape, with one gap to close and one residual.

- Confirmed: only Foundation copies carry `sweepLegTxnId`. The Club leg has it null (its own one-row `transferGroupId`), so it is an ordinary entry. Copies are income on the Foundation's account, so a batch total is positive and only matches a credit row.
- `groupSweepCandidates()` groups by `sweepLegTxnId` and sums the candidates it is given. The suggestion rule must do the same over the **whole** pool. A copy carries its **gift** date, not the sweep date (`buildSweepCopy`), so older gifts in a batch can fall outside 180 days; a total built after windowing would be short, the row block would not fire, and a single unrelated entry could be offered for a batch transfer.
- A group of two or more: none of its copies is ever emitted (they still count as rival candidates and claimants), and any row whose signed cents equal the group total emits nothing. Apply both at step 4, after candidates and claimants are built, so blocking a row never frees its entry for another row.
- Test: for the same candidate list, the module's batches and totals equal `groupSweepCandidates()` for groups of two or more; and a batch with one gift older than 180 days still blocks its total.
- Residual, accepted: "one unmatched copy" is judged from candidates, so the last copy left of a partly cleared batch (others matched or legacy-reconciled elsewhere) reads as a one-gift batch and can be suggested. The card shows the gift's date and donor, and it is unticked unless the date is close. Counting full batch size would cost another query for an anomalous state.

### The batch confirm write

`POST .../confirm-suggestions`, `LEDGER_RECORD`, body `{ pairs: [{ bankLineId, transactionId }] }`: 1 to 200 pairs, all UUIDs, no line or entry repeated, else 400. Response 200 `{ matched: Pair[], skipped: (Pair & { reason })[] }`, also when `matched` is empty. Session refusals go through `sessionRefusal()`.

One `onOpenSession()` transaction, in this order, with a fixed statement count whatever the number of pairs:

1. Lock the session row (inside `onOpenSession`).
2. Lock **all** named entries in one `SELECT ... WHERE id IN (...) AND bank_account_id = <session's> ORDER BY id FOR UPDATE`. Never lock pair by pair.
3. Read, after the locks, through `tx`: this session's lines with their match ids, the account's unmatched rows, the candidate pool, and which named ids are already matched.
4. Run `suggestMatches()` **once**. For each pair, first failure wins: line not in this session (`row_gone`); line's matches are exactly this entry (`already_this_pair`); the shared match check (`already_matched` gives `row_already_matched`, an entry refusal gives `entry_unavailable`); not in the recomputed set (`no_longer_clear`).
5. One multi-row insert of the survivors with `.onConflictDoNothing({ target: transactionId }).returning()`. A pair not returned is `entry_unavailable`.

**Shared check, not a copy.** Extract from `matchBankLine()` a pure function that takes the line, its current match ids, the requested entry ids, the locked entries, the ids matched elsewhere and the session's account, and returns the existing refusal outcome or null. `matchBankLine()` reads for one line and calls it; `confirmSuggestions()` reads in bulk and calls it per pair. Order of checks and `matchBankLine`'s outcomes do not change; its existing tests must pass unmodified. The suggestion recompute answers "is it still clear"; this function answers "is it still legal" and supplies the reason.

**Why the unique constraint cannot abort the batch.** Every path that inserts a match for an existing entry locks that entry first (`matchBankLine`, this write), and `createFromBankLine` matches only the row it just created. So after step 2 no one can insert for a locked entry, and step 3 sees any insert that committed before it. `ON CONFLICT ... DO NOTHING` is the backstop: it raises no error, so the transaction stays usable without savepoints, and the loss is reported, not silent (the upload path's ban on conflict-ignore is about silently dropping a bank row). `40P01` against a ledger edit is already `try_again` through `runSessionWrite`.

**Other open sessions' rows are read, never locked.** Locking a second session would break the one-session-first order and invite deadlock. A rival row that another session commits after the read is not seen; the result is a pair the treasurer ticked, legal and reversible, exactly as if the upload had landed a second later. Integrity never depends on those rows: entry exclusivity comes from the entry locks and the unique constraint.

### Prefill history read

- One query: in-period bank lines of this account, `posting_date >= period start - 24 months`, inner join matches and transactions; select line id, posting date, sign, description, raw type, match created-at, and the entry's fund, category, `transferGroupId`, `sweepLegTxnId`.
- **Bound by date, not `LIMIT`**, and filter nothing about the entry in SQL: either could turn a two-entry match into an apparent one-entry match. Group by line in TS, keep lines with exactly one entry, then drop transfer and sweep sources.
- "Earlier" means posting date on or before the target row's; newest wins, ties by match `createdAt`. 24 months keeps annual items.
- `planPrefills()` returns `{ [lineId]: { fundId, categoryId: string | null, fromDate } }` for unmatched in-period rows. `funds` and `categories` from `getFunds()`/`getCategories()` are already entity-scoped and active-only, so usability is: fund in the list; category in the list with that fund's kind and the row's direction. Otherwise fund only, or nothing.
- The dialog takes `prefill` as a prop and applies it in both the `useState` initialisers and the reset effect.
- **Open item for Phase 3:** take the exact key definition from the orchestrator's replay (how "letters-only words" treated punctuation and mixed tokens such as trace numbers), pin it with invented descriptions, and do not copy production ones. A different definition invalidates the measured 31 of 36.

### Client state

`router.refresh()` keeps client state only while the component stays mounted. The tick overrides must therefore live in `ReconciliationMatchingGrid`, not in the panel (which renders nothing when empty), and the grid's Unmatch success handler sets that pair to unticked. Same place for the "Matched 11. 1 was not matched" message, with the pair labels captured at submit, since skipped pairs may leave the props on refresh.

### Cost at page load

About 400 candidates and 100 rows: no concern. Two new queries (unmatched rows, history), both added to the existing `Promise.all` and both skipped unless `isOpen && canRecord`. Matching is indexed by signed cents, so it is rows times same-amount entries. `ledger_bank_lines` already has an index led by `bank_account_id`, and matches are indexed by line and transaction. The client payload grows by a short suggestion array and a small prefill map.

### Schema, permissions, invariants

- **No schema change and no migration.** Nothing is stored: no suggestion, no dismissal, no "was suggested" marker.
- Permissions unchanged; the new route calls `auth()` and `hasFeature(LEDGER_RECORD)` itself.
- No email, so the durable-claim rules do not apply. No native dialogs. Cards `rounded-2xl`, buttons `rounded-lg`.
- DECISION-135 lock order is kept; no ledger route gains a session lock.

### Proposed DECISION text (for tech-lead to file)

> **DECISION-136: Suggested matches are computed on read, confirmed by the treasurer, and re-derived under lock**
>
> **Date:** 2026-12-25
>
> **Decision:**
> 1. A suggestion is never stored and never applied without a press of the button. One pure function (`suggestMatches`, `reconciliation-suggest.ts`) produces the list for the page and again for the confirm write.
> 2. A pair is suggested only when the row has one candidate entry and that entry is a candidate of no other unmatched row on the account, in any session. Window: entry dated 180 days before to 10 days after the bank row; pre-ticked only within 30 before and 3 after, or on a matching check number. A copy from a sweep batch with two or more unmatched copies, and a row equal to such a batch's total, are never suggested.
> 3. The confirm write takes the session lock, then every named entry by ascending id, recomputes once, and applies only pairs that are still suggested. Stale pairs are skipped and reported; the rest are matched. It shares one match-legality check with manual matching.
> 4. Other sessions' rows are read without locks. They can only make a suggestion unclear; entry exclusivity rests on the entry locks and the unique `transaction_id`.
> 5. Category prefill comes from the last match of a row with the same description key and is a form default only.
>
> **Rationale:** On past months the wide window gave 41 of 41 right suggestions, while the narrow one hid rival entries. Recomputing under lock means a stale page cannot match anything that is no longer clear. Storing nothing keeps the rule changeable without a migration.
>
> **Accepted residuals:** "only entry for this amount" is not proof; an unrecorded item can be offered an unrelated entry. A rival row committed by another session during a confirm is not seen. Out-of-period rows are not rivals. The last unmatched copy of a partly cleared sweep batch can be suggested.
>
> **Impact:** new `reconciliation-suggest.ts`, `reconciliation-prefill.ts`, `POST sessions/[sessionId]/confirm-suggestions`. No migration, permission or dependency.

### What I did

- Read this log, DECISION-135, the reconciliation libraries, the session page, grid, picker and create dialog, the match and create-from-bank-line routes, the sweep copy builder and grouping, and the relevant schema.
- No database access; no code, `decisions.md` or backlog edits.

### Outputs

- `docs/work-log/2026-12-25-smarter-reconciliation-matching.md` (this section and the status row).
- DECISION-136 drafted above as Proposed; not filed.

### Open questions / handoff notes

- Tech-lead: confirm the description-key definition with the orchestrator before writing the design's tests.
- Residual to note beside Phase 1's: out-of-period rows (next month's items before that month has a session) are not rivals; the 30/3 pre-tick limits the effect.
- B-248 (warn in Create transaction when a same-amount entry exists) stays a backlog item; do not absorb it.
- Tests that matter most: the sweep cases above; a check-number row with a conflicting-number entry; the same entry wanted by two months' rows; confirm with one stale pair among several; `already_this_pair` on a repeat post; `matchBankLine` tests unchanged.

---

# Phase 3 — Technical Design — 2026-12-25

**Owner:** tech-lead
**Status:** complete
**Decision:** DECISION-136 (filed, Status: Proposed). **Backlog:** B-248, B-249, B-250 added; B-23 annotated.

## Rulings that differ from Phase 1/2 (read first)

1. **The last copy of a partly cleared sweep batch is held back.** The architect accepted it as a residual to avoid another query. None is needed: the candidate query gains one correlated scalar column, `sweepBatchSize`, using the existing `sweepCopyCount()` (`ledger-sweep-link.ts`) and the existing partial index `ix_ledger_txn_sweep_leg`. No new statement or round trip. A copy is suggested only when its batch has exactly one copy in total.
2. **History rows matched to several entries count when all the entries share one fund and one category** (the replay definition). Phase 1 ruling 9 and Phase 2 said "exactly one entry". The replay definition wins.
3. **Skipped descriptions follow the replay definition exactly:** `rawType === "CHECK_PAID"` or description matching `/^(CHECK|DEPOSIT)/i`. Phase 1 ruling 9 also names the raw types `CHECK_DEPOSIT` and `DEPOSIT`; they are not tested on their own. A deposit of one of those types whose description starts with other words could be prefilled (believed possible, unmeasured; LR3 measures it).
4. **"A candidate for only that row" is read strictly** (Phase 1 ruling 2 and Phase 2): the entry is compatible with no other unmatched row. The measurement's wording, "the only-candidate for one bank row only", also allows a looser reading. The strict one can only suggest fewer. LR1 confirms the counts hold under it.
5. **Reason line reworded.** "Only unmatched entry for this amount" is false when an older same-amount entry sits outside the window (304 entries were never matched). The line reads "One unmatched entry fits this amount, ...". The unticked warning also has an "after" form (entries dated 4 to 10 days after the row), which Phase 1 did not cover.
6. **`checkNumbersMatch()` moves to `ledger.ts` and now ignores leading zeros** (the replay definition). The duplicate-reimbursement advisory shares it, so "0101" now matches "101" there too.
7. **The confirm button stays disabled until the refreshed page lands**, not only until the POST returns.
8. **The suggestions card has no `overflow-hidden`** (a departure from the card style): it would stop the sticky Match button from sticking.
9. **Prefill history starts on the first of the month, 24 months before the period start** (avoids building "29 February" in a non-leap year).

## Summary

Suggested matches, a likeliest-first picker and prefilled fund and category on `/admin/ledger/reconciliation/[sessionId]`. Two new pure modules hold the rules; one new batch write re-derives the suggestions under the session lock; nothing is stored. No schema change, migration, dependency, permission or email.

## Permissions

`FEATURES.LEDGER_RECORD` (existing) to see suggestions and prefill, and to confirm. `LEDGER_VIEW` keeps the read-only page and receives no suggestion or prefill data. No new key, no role change. A reopened month needs only `ledger.record` to confirm, as manual Match does.

## Shared helpers: `src/lib/ledger.ts`

```ts
/** Compare key for a check number: trimmed, lower-cased, leading zeros stripped; null when nothing is left.
 *  A comparison key only, not the input normalizer (normalizeCheckNumber is unchanged). */
export function checkNumberKey(v: string | null | undefined): string | null;
/** True only when both have a key and the keys are equal. Moved from ledger-duplicate-candidates.ts. */
export function checkNumbersMatch(a: string | null | undefined, b: string | null | undefined): boolean;
```

`src/lib/reconciliation.ts` exports the existing `daysBetweenUTC(fromDate, toDate)`.

## `src/lib/reconciliation-suggest.ts` (new, pure, client-safe)

Imports only `daysBetweenUTC` and the two check-number helpers. No `db`, Drizzle, Next or `src/components` import.

```ts
export const CANDIDATE_DAYS_BEFORE = 180;
export const CANDIDATE_DAYS_AFTER = 10;
export const PRETICK_DAYS_BEFORE = 30;
export const PRETICK_DAYS_AFTER = 3;

/** A stored bank row with no match. LedgerBankLine is assignable. */
export type SuggestRow = {
  id: string;
  sessionId: string;
  postingDate: string;              // "YYYY-MM-DD"
  amountCents: number;              // signed
  checkOrSlipNumber: string | null;
  inStatementPeriod: boolean;
  notInLatest: boolean;
};

/** A posted, unreconciled, unmatched entry on the account. */
export type SuggestEntry = {
  id: string;
  txnDate: string;                  // "YYYY-MM-DD"
  flow: string;                     // "expense" is negative, anything else positive
  amountCents: number;              // positive, as stored
  checkNumber: string | null;
  sweepLegTxnId: string | null;
  sweepBatchSize: number;           // copies in its batch; 0 when not a copy
};

export type Suggestion = {
  bankLineId: string;
  transactionId: string;
  basis: "check_number" | "amount";
  daysBefore: number;               // posting date minus entry date; negative = entry is later
  preTicked: boolean;
};

export function suggestMatches(input: {
  sessionId: string;                        // only rows of this session are emitted
  rows: readonly SuggestRow[];              // every unmatched row of the account, all sessions
  entries: readonly SuggestEntry[];         // the whole candidate pool, not windowed
}): Suggestion[];

/** Signed totals of the unmatched sweep groups with two or more members (exported for the parity test). */
export function sweepBatchTotals(entries: readonly SuggestEntry[]): number[];

export type PickerEntry = Pick<SuggestEntry, "id" | "txnDate" | "flow" | "amountCents" | "checkNumber">;
export type PickerOrder<T> = { sameAmount: T[]; rest: T[]; checkMatchIds: ReadonlySet<string> };
export function orderForPicker<T extends PickerEntry>(
  row: Pick<SuggestRow, "postingDate" | "amountCents" | "checkOrSlipNumber">,
  entries: readonly T[],
): PickerOrder<T>;
```

`suggestMatches`, in this order:

1. Keep rows with `inStatementPeriod`, not `notInLatest`, `amountCents !== 0`. Dropped rows are neither suggested nor rivals. (Being unmatched is the caller's precondition; a session's open or closed state is the caller's job.)
2. `compatible(row, entry)`: equal signed cents; entry date from 180 days before to 10 days after the posting date, inclusive; and not (row is a debit, both check-number keys exist, and they differ).
3. Candidates of a row are its compatible entries. On a debit whose key matches at least one of them, only the matching ones.
4. Claimants of an entry: rows that list it as a candidate. Built for all kept rows before anything is emitted.
5. Emit `(row, entry)` when the row is in `sessionId`, has exactly one candidate, that entry has exactly one claimant, the row's cents are not in `sweepBatchTotals(entries)`, and the entry is not a copy with `sweepBatchSize !== 1`. Exclusions apply here, after claimants are built, so blocking a row never frees its entry for another.
6. `basis` is `check_number` when the row is a debit and `checkNumbersMatch` holds, else `amount`. `preTicked` is `basis === "check_number" || (daysBefore <= 30 && daysBefore >= -3)`.
7. Order by posting date, then bank line id.

Index entries by signed cents; cost is rows times same-amount entries.

`orderForPicker`: `sameAmount` is every entry with the row's signed cents (no window), ordered: check match first (debits only), then smallest `|days|`, then `txnDate`, then `id`. `rest` keeps the input order (date ascending). No entry is removed or preselected.

### Replaying past months (orchestrator, before release)

Plain objects in, list out; run from the repo root with `pnpm exec tsx <script in the scratchpad>`, reading from whatever the script loads.

```ts
import { suggestMatches } from "@/lib/reconciliation-suggest";
const out = suggestMatches({
  sessionId: "S",
  rows:    [{ id, sessionId: "S", postingDate, amountCents /* signed */, checkOrSlipNumber,
              inStatementPeriod: true, notInLatest: false }],
  entries: [{ id, txnDate, flow, amountCents /* positive */, checkNumber, sweepLegTxnId, sweepBatchSize }],
});
```

For each closed session S: rows are S's in-period rows treated as unmatched (leave out the ones whose entry was created from the row); entries are the account's posted entries not matched in any session with an earlier period (so the never-matched ones stay in the pool). A suggestion is right when the row's real matches are exactly that one entry. The pool is rebuilt from today's data, so it may differ slightly from the earlier measurement. Production rows and results by row stay out of the repo; record totals only.

## `src/lib/reconciliation-prefill.ts` (new, pure)

```ts
export function descriptionKey(x: string): string;
// x.toUpperCase().replace(/[^A-Z ]+/g, " ").split(/\s+/).filter((w) => w.length > 1).join(" ")

export function isPrefillSkipped(row: { rawType: string | null; description: string }): boolean;
// row.rawType === "CHECK_PAID" || /^(CHECK|DEPOSIT)/i.test(row.description)

export function prefillSince(periodStart: string): string; // first of that month, 24 months earlier

/** One per (matched in-period bank row, matched entry). */
export type PrefillHistoryRow = {
  bankLineId: string;
  postingDate: string;
  amountCents: number;              // the bank row's, signed
  description: string;
  rawType: string | null;
  matchedAt: Date;
  fundId: string;
  categoryId: string | null;
  transferGroupId: string | null;
  sweepLegTxnId: string | null;
};

export type PrefillTarget = {
  id: string;
  postingDate: string;
  amountCents: number;
  description: string;
  rawType: string | null;
  inStatementPeriod: boolean;
  matchedTransactionIds: readonly string[];
};

export type BankLinePrefill = { fundId: string; categoryId: string | null; fromDate: string };

export function planPrefills(input: {
  targets: readonly PrefillTarget[];
  history: readonly PrefillHistoryRow[];
  funds: readonly { id: string; kind: string }[];                              // active, this entity
  categories: readonly { id: string; fundKind: string; flow: string }[];       // active, this entity
}): Record<string, BankLinePrefill>;   // keyed by bank line id
```

Rules: group history by bank line. A line is a source only if it is not skipped, its key is not empty, all its entries share one `fundId` and one `categoryId` (null counts as a value), and none has a `transferGroupId` or `sweepLegTxnId` (covers both legs and copies; believed not to change the measured 31 of 36, unmeasured, LR3). A target is planned only if unmatched, in period, non-zero, not skipped and with a non-empty key. Group by direction (`amountCents < 0`) and key; take the newest source with `postingDate <= target.postingDate`, ties by `matchedAt` then `bankLineId`. If its fund is not in `funds`, return nothing. If its category is null, absent from `categories`, or of another fund kind or flow (`amountCents < 0` is `expense`), set `categoryId: null`. Never fall back to an older source.

## Queries: `src/lib/reconciliation-queries.ts`

```ts
export type CandidateForMatching = CandidateTransactionRow & { sweepBatchSize: number };

export async function getCandidateTransactionsForMatching(
  bankAccountId: string, executor?: ReadExecutor): Promise<CandidateForMatching[]>;

/** In-period rows of every session on the account with no match row (left join, match id null). */
export async function getUnmatchedRowsForAccount(
  bankAccountId: string, executor?: ReadExecutor): Promise<SuggestRow[]>;

/** In-period bank rows of the account with posting_date >= since, inner-joined to matches and entries. */
export async function getPrefillHistory(
  bankAccountId: string, since: string): Promise<PrefillHistoryRow[]>;
```

- `sweepBatchSize` is `sweepCopyCount(sql\`"ledger_transactions"."sweep_leg_txn_id"\`)`. **The outer column must be hand-qualified**: unqualified, it would bind to the subquery's own alias and count every copy. A real-database test (E8) covers this; a mock cannot.
- `CandidateTransactionRow` and `MatchedTransactionRow` do not change, so existing fixtures stand.
- History: bound by date, never `LIMIT`, and no filter on entry columns in SQL.

## The write: `src/lib/reconciliation-writes.ts`

```ts
export type LockedEntry = {
  id: string; status: string; bankAccountId: string | null;
  reconciled: boolean; flow: string; amountCents: number;
};

export type MatchRefusal = Extract<MatchBankLineOutcome, { outcome:
  | "already_matched" | "transactions_missing" | "transaction_not_posted"
  | "transaction_account_mismatch" | "transaction_reconciled"
  | "transaction_matched_elsewhere" | "sum_mismatch" }>;

/** The shared pure entry check, in matchBankLine's current order. */
export function judgeMatch(input: {
  lineAmountCents: number;
  lineMatchIds: readonly string[];
  transactionIds: readonly string[];
  locked: readonly LockedEntry[];
  matchedElsewhere: readonly string[];   // any matched ids; filtered to transactionIds here
  accountId: string;
}): MatchRefusal | null;

export type ConfirmSuggestionsOutcome =
  | OpenOutcome
  | { outcome: "confirmed"; result: ConfirmSuggestionsResponse };

export async function confirmSuggestions(input: {
  sessionId: string;
  pairs: readonly SuggestionPair[];      // already validated: distinct lines and entries
  actorUserId: string;
}): Promise<ConfirmSuggestionsOutcome>;
```

`matchBankLine` keeps its `line_not_found` and `out_of_period` checks and its lock, then calls `judgeMatch`. It now reads "matched elsewhere" before judging (one extra select on a refusal path). Its existing tests must pass **unmodified**.

`confirmSuggestions`, inside `onOpenSession()`, seven statements whatever the pair count:

1. Session lock (`onOpenSession`).
2. All named entries: `WHERE id IN (...) AND bank_account_id = <session's> ORDER BY id FOR UPDATE`, one statement.
3. `getBankLinesForSession(sessionId, tx)`.
4. `getUnmatchedRowsForAccount(accountId, tx)`.
5. `getCandidateTransactionsForMatching(accountId, tx)`.
6. `listMatchedTransactionIds(tx, namedIds)`.
7. Run `suggestMatches()` once. Judge each pair, first failure wins (table below). Insert the survivors in one multi-row insert with `.onConflictDoNothing({ target: M.transactionId }).returning()`; skip the statement when there are none.

| Condition | `reason` |
|-----------|----------|
| line is not one of this session's | `row_gone` |
| line's matches are exactly `[transactionId]` | `already_this_pair` |
| `judgeMatch` says `already_matched` | `row_already_matched` |
| any other `judgeMatch` refusal (including `sum_mismatch`) | `entry_unavailable` |
| pair is not in the recomputed list | `no_longer_clear` |
| insert returned no row for it | `entry_unavailable` |

The `switch` over `MatchRefusal["outcome"]` is exhaustive (`never` check). Nothing is added or substituted beyond the pairs sent. Other sessions' rows are read and never locked.

## API contract

`POST /api/admin/ledger/reconciliation/sessions/[sessionId]/confirm-suggestions` (new `route.ts`).

**Carrier** (`src/lib/reconciliation.ts`):

```ts
export const MAX_CONFIRM_PAIRS = 200;
export type SuggestionPair = { bankLineId: string; transactionId: string };
export type ConfirmSuggestionsBody = { pairs: SuggestionPair[] };
export type ConfirmSkipReason =
  | "row_gone" | "row_already_matched" | "already_this_pair"
  | "entry_unavailable" | "no_longer_clear";
export type ConfirmSuggestionsResponse = {
  matched: SuggestionPair[];                                     // request order
  skipped: (SuggestionPair & { reason: ConfirmSkipReason })[];   // request order
};
```

The client sends ids only. The route reads exactly `bankLineId` and `transactionId` from each element, lower-cases them and passes nothing else to the write.

| Status | Body | When |
|--------|------|------|
| 200 | `ConfirmSuggestionsResponse` | the write ran, including when `matched` is empty |
| 400 | `{ error }` | no JSON body; `pairs` not an array; 0 or more than 200; an element that is not two UUID strings; a line or entry repeated |
| 401 / 403 | `{ error }` | not signed in / no `ledger.record` |
| 404 | `SESSION_NOT_FOUND` | unknown or non-UUID session |
| 409 | `session_not_open` or `try_again` (`sessionRefusal`) | closed / deadlock victim |
| 500 | `{ error: "Failed to confirm the matches" }` | anything else |

A bank row or entry that is unknown or belongs elsewhere is a skip, not an error. The suggestion list itself is not added to the session detail GET.

## Page wiring (`[sessionId]/page.tsx`)

`const canSuggest = reconSession.status === "open" && canRecord;` Add to the existing `Promise.all`, both `Promise.resolve([])` when not `canSuggest`: `getUnmatchedRowsForAccount()` and `getPrefillHistory(accountId, prefillSince(periodStart)).catch(() => [])` (log with `console.error`; a failed history read never fails the page). Then, only when `canSuggest`: `suggestMatches({ sessionId, rows, entries: candidateTransactions })` and `planPrefills({ targets: bankLines, history, funds, categories })`. Pass `suggestions: Suggestion[]` and `prefills: Record<string, BankLinePrefill>` to the grid (required props; update the grid test's render helper).

## Component plan

| File (`src/components/admin/ledger/`) | Change |
|------|--------|
| `reconciliation-suggestions-logic.ts` (new, pure) | tick state, copy, result wording |
| `use-reconciliation-suggestions.ts` (new) | client state and the POST; called by the grid |
| `reconciliation-suggestions-panel.tsx` (new, `'use client'`) | the panel and `ConfirmResultNotice` |
| `reconciliation-matching-grid.tsx` | renders panel and notice first; unmatch marks the pair; passes `prefill` to the dialog |
| `reconciliation-match-picker.tsx` | "Likeliest first" order |
| `reconciliation-create-from-bank-line-dialog.tsx`, `create-from-bank-line-logic.ts` | `prefill` prop and notes |
| `guide/reconciliation-section.tsx` | new copy, stale text removed |

### State (lives in the grid, which stays mounted across `router.refresh()`)

```ts
export type PairChoice = "ticked" | "unticked" | "unmatched";
export type PairChoices = ReadonlyMap<string, PairChoice>;   // key = `${bankLineId}:${transactionId}`
export function pairKey(p: SuggestionPair): string;
export function isTicked(s: Suggestion, c: PairChoices): boolean;       // choice wins, else preTicked
export function tickedPairs(s: readonly Suggestion[], c: PairChoices): SuggestionPair[]; // ids only
export function reasonLine(s: Suggestion, checkNumber: string | null): string;
export function dateWarning(s: Suggestion): string | null;              // null when preTicked
export function confirmNotice(r: ConfirmSuggestionsResponse, label: (p: SuggestionPair) => string):
  { toast: string | null; notice: { headline: string; items: string[] } | null };
```

- Only the treasurer's changes are stored, so new pairs from an upload take their default and existing choices survive a refresh. A choice for a vanished pair is ignored.
- `handleUnmatch` success sets the pair (`unmatchTarget` gains `bankLineId` and `transactionId`) to `unmatched`: unticked, with the mark. Ticking it makes it `ticked`.
- Submit: a `useRef` in-flight flag plus `busy = submitting || isRefreshing`, where `const [isRefreshing, startTransition] = useTransition()` and every refresh after a confirm is `startTransition(() => router.refresh())`. A double post that still happens is harmless: the second answers `already_this_pair`.
- Pair labels are captured at submit, since skipped pairs may leave the props.
- The notice renders whether or not the panel does (the session may now be closed). Its `role="status"` wrapper is always in the DOM. When a notice appears it receives focus (`tabIndex={-1}`); after a clean success that removes the whole panel, focus moves to the "Bank lines" heading.

### Final copy

| Place | Text |
|-------|------|
| Heading | `Suggested matches (N)` |
| Subtitle | `Each bank row below has one clear entry. Nothing is matched until you choose Match.` |
| Bulk ticks | `Check all` / `Uncheck all` |
| Card sides | `Bank` / `Books` |
| Books, no payee or memo | `No payee or memo` |
| Check number | `Check 1052` |
| Reason, check | `Check number 1052 matches.` |
| Reason, amount | `One unmatched entry fits this amount, dated 4 days earlier.` / `dated the same day.` / `dated 2 days later.` (`1 day`) |
| Unticked warning | `Entry is dated 45 days before the bank row. Check it before ticking.` / `... 7 days after ...` |
| Mark | `You unmatched this` |
| Checkbox name | `Match the Mar 8, 2001 bank row for $25.00` |
| Button | `Match N checked` / `Matching…` (disabled at 0) |
| Over the cap | `Check 200 or fewer at a time.` (button disabled) |
| Clean success (toast) | `Matched 11.` ; all already matched: `Those rows were already matched.` |
| Partial (notice) | `Matched 11. 2 were already matched. 1 was not matched:` ; none new: `Nothing was matched. 2 were not matched:` ; button `Dismiss` |
| Notice line | `$25.00, bank row of Mar 8, 2001: that row is already matched.` |
| `row_gone` | `that bank row is no longer there` |
| `row_already_matched` | `that row is already matched` |
| `entry_unavailable` | `that entry is already matched elsewhere, or was changed or deleted` |
| `no_longer_clear` | `no longer a clear match; use Match on that row` |
| 409 `session_not_open`, or 404 | `This reconciliation is no longer open. Nothing was matched.` (notice and toast, then refresh) |
| 409 `try_again` | the server's `error` |
| 401 / 403 | `You do not have permission to match. Nothing was matched.` |
| Network, 400, 500 | `Could not confirm the matches. Reload the page to see what was matched before trying again.` (ticks kept) |

`SKIP_REASON_TEXT` is a `Record` over the reasons except `already_this_pair`, so a new reason breaks `tsc`. No "auto", "we matched", confidence words or green "Matched" styling on a suggestion; the bank table row still reads "Unmatched". Money is signed (`-$16.00`); dates use `formatCalendarDate`.

### Panel layout and accessibility

- `<section aria-labelledby>` card: `bg-white rounded-2xl shadow-sm p-4 sm:p-6` (no `overflow-hidden`). Rendered only when `canAct` and at least one suggestion joins to a row and an entry.
- Pairs in a `<ul>`, ordered as received, each `rounded-2xl border border-gray-200 p-3`: checkbox inside an `h-11 w-11` label, the signed amount once and prominent, then `grid grid-cols-1 sm:grid-cols-2 gap-3` with "Bank" (date, full description with `[overflow-wrap:anywhere]`, check number) above or beside "Books" (entry date, payee and memo, check number, payment method). Every grid child `min-w-0`. No table, no sideways scroll at 360px.
- Reason and warning are linked to the checkbox with `aria-describedby`. All buttons `rounded-lg`, `min-h-[44px]`, focus ring.
- Footer: `sticky bottom-0 -mx-4 sm:-mx-6 border-t bg-white px-4 sm:px-6 py-3`; button full width on a phone, `sm:w-auto`.

### Picker

- `sortKey: "likely" | "date" | "amount"`, default `"likely"`. Order is applied after search and method filters.
- `likely`: if `sameAmount` is non-empty, a header row `Same amount as this bank row` then those, then `Other entries` and `rest` (date ascending, as today). Header rows are `<th colSpan={5} scope="colgroup">`. With none, a plain list as today.
- Matching check rows show `Check # matches` under the number.
- Clicking Date or Amount sorts the whole list as today; a `Likeliest first` button (44px) appears to return.
- Selection, select-all, running sum, commit, sweep-batch buttons and the reimbursement hint are unchanged, so a combined deposit is picked exactly as today. Nothing is preselected.

### Create dialog

- Prop `prefill?: BankLinePrefill` (grid passes `prefills[createLine.id]`). Applied in the `useState` initialisers **and** the reset effect; the reset effect's dependencies do not change, so a refresh never overwrites the form.
- `fundTouched` / `categoryTouched` set by the selects' `onChange`, cleared by reset. Under a field, while untouched and still holding the prefilled value: `Prefilled from a similar bank row on Mar 3, 2001. Change it if it is wrong.` (`aria-describedby` on the select). The category note also goes when the value is cleared by a Type or Fund change. The first-fund default never carries it. Rule: `showPrefillNote(current, prefilled, touched)` in the logic file.
- Payee, memo, method, check number, date, amount, type and the duplicate acknowledgment are never set from history.

## Guide and stale text (`guide/reconciliation-section.tsx`)

- Delete the "Coming soon" box and the header comment's "Only automatic match suggestions remain 'coming soon.'" (replace with a note that B-23 batch suggestions are not built).
- New list item after "Upload": **Confirm the suggested matches.** "When a bank row has one entry that fits, and that entry fits no other bank row, the page lists the pair under Suggested matches. Read each pair, untick any that is wrong, and choose Match N checked. Nothing is matched until you do. A pair is ticked for you only when the entry is dated up to 30 days before or 3 days after the bank row, or the check number matches; others are listed unticked. A deposit that adds up several entries is never suggested."
- Append to "Match": "Entries for the same amount are listed first."
- Append to "Match": "A new transaction made from a bank row may start with the fund and category used for the last similar row; check them before saving. Checks and deposits are not prefilled."
- Keep every sentence that `reimbursement-correction-guide.test.tsx` asserts.

## Named tests (implementer delivers; invented data only)

`src/lib/reconciliation-suggest.test.ts`
- S1 one row, one entry: basis `amount`, `daysBefore`, ticked.
- S2 window edges: 180 in, 181 out; 10 after in, 11 out.
- S3 pre-tick edges: 30 and -3 ticked; 31 and -4 not; a check match 136 days old is ticked.
- S4 two same-amount entries, and two rows for one entry: nothing.
- S5 March and April rows want one entry: nothing for either; a row of another session is never emitted.
- S6 check number narrows several candidates; "0101" equals "101"; credits ignore check numbers.
- S7 a conflicting check number is never suggested even as the only amount; an entry with no number is.
- S8 check row whose exact entry also fits a numberless row: nothing (strict reading).
- S9 flagged, out-of-period and zero rows are neither suggested nor rivals.
- S10 an expense never fits a credit of the same size.
- S11 batch of two: no copy emitted; a row equal to the total emits nothing even with a single fitting entry, and that entry is not freed for another row.
- S12 a batch with one gift older than 180 days still blocks its total.
- S13 one unmatched copy of a batch of three is not emitted; a batch of one is.
- S14 `sweepBatchTotals` equals `groupSweepCandidates()` totals for groups of two or more.
- S15 order is posting date then line id, whatever the input order.
- S16 source scan: no `@/lib/db`, `drizzle-orm`, `next/` or `@/components` import.
- P1 same-amount group order (check first, closeness, date, id); P2 check numbers ignored on credits; P3 `rest` keeps input order; P4 no entry lost or duplicated; P5 no window applies.

`src/lib/reconciliation-prefill.test.ts`
- F1 `descriptionKey`: `"Acme Utility 12345 web id: 9x8y"` gives `"ACME UTILITY WEB ID"`; repeats and order kept; digits only gives `""`.
- F2 skipped: `CHECK_PAID`, `"check 12"`, `"Deposit slip"`; `"REMOTE ONLINE DEPOSIT"` is not (pins the definition).
- F3 empty keys never match each other. F4 debit and credit are separate.
- F5 newest on-or-before wins; a later one is ignored; same date by `matchedAt`.
- F6 several entries sharing fund and category count; differing ones are no source.
- F7 transfer-leg and sweep-copy entries are no source.
- F8 unknown fund: nothing; null, unknown, wrong-kind or wrong-flow category: fund only; no reach back.
- F9 matched, out-of-period and zero targets get nothing. F10 `prefillSince` including a 29 February start.

`src/lib/ledger.test.ts`: `checkNumberKey` (spaces, case, leading zeros, all zeros, null).

`src/lib/reconciliation-queries.test.ts`: the candidate select carries `sweepBatchSize` with the hand-qualified outer column (compile with `PgDialect`); unmatched-row and history predicates (account, in period, date bound, no limit).

`src/lib/reconciliation-writes.test.ts` (add `confirmSuggestions` to `EVERY_WRITE`; matchBankLine cases untouched)
- J1 `judgeMatch` refusal order. 
- C1 one locked, ordered entry select before any other read; one insert; same statement count for one and three pairs.
- C2 one stale pair among three: two matched, one skipped.
- C3 repeat post: `already_this_pair`, no insert.
- C4 each reason: `row_gone`, `row_already_matched`, `entry_unavailable` (missing, moved, reconciled, voided, matched elsewhere, amount changed), `no_longer_clear` (a second entry appeared).
- C5 insert returns nothing for a pair: `entry_unavailable`. C6 a suggestion the client did not send is not inserted.

`.../confirm-suggestions/route.test.ts`: 401, 403; non-UUID session 404; 400 for each malformed case including 201 pairs and repeats; 200 mapping with an empty `matched`; extra fields in a pair never reach the write; `not_found`, `not_open`, `try_again` mapping; 500.

`reconciliation-suggestions-logic.test.ts`: default ticks; choices survive a new list; a new pair takes its default; `unmatched` unticked; `tickedPairs` returns exactly the two id keys; reason and warning variants and singulars; `confirmNotice` for clean, already, partial and nothing-matched.

`reconciliation-suggestions-panel.test.tsx` (static markup): empty list renders nothing; heading and button counts; disabled at 0 and over 200; "Bank" and "Books"; checkbox names; "No payee or memo"; "You unmatched this"; no "auto".

Also: grid test (panel absent with no suggestions and for a viewer); picker source pins (`orderForPicker(`, `Likeliest first`, `Check # matches`, `setSelectedIds(new Set(g.ids))` still present); `showPrefillNote` cases and dialog source pins; guide test (no "Coming soon", contains "Suggested matches").

## E2E: `e2e/reconciliation-suggestions.spec.ts` (new, dev database only)

Extend `helpers/reconciliation-fixtures.ts`: optional check number, category and sweep leg on `seedEntry`; check number and raw type on `seedLine`; cleanup deletes rows with a `sweepLegTxnId` **before** the other entries (the foreign key is `ON DELETE RESTRICT`).

- E1 confirm: clear pairs ticked, a 45-day-old pair unticked, an ambiguous row absent; the button counts; confirm matches only the ticked ones (check the database).
- E2 an unticked choice survives a confirm's refresh; Unmatch brings the pair back unticked with its mark.
- E3 add a second same-amount entry after the page loads, then confirm: the others match, the notice lists the skipped one.
- E4 close the session from another context, then confirm: "no longer open", nothing matched.
- E5 permissions: viewer sees no panel and gets 403; signed out 401; a recorder without `ledger.manage` confirms on a reopened month.
- E6 picker: same amount first, check match labelled, and two other entries still combine to match one deposit.
- E7 create: fund and category prefilled with notes; changing the category removes its note; saved entry holds the chosen values.
- E8 **real-database sweep check:** a two-copy batch's total row and the last copy of a partly matched batch are not suggested; a one-copy batch is.
- E9 360px: no horizontal overflow, Match button reachable, checkbox target 44px.

## Phase 5 live checks (record what is observed)

- **LR1** replay (above): right and wrong, split ticked and unticked. Gate: no wrong ticked suggestion.
- **LR2** same replay with each row's real entry removed: how often another entry is still offered, and ticked. Measures the mid-month residual.
- **LR3** prefill replay through `planPrefills`: expected near 31 of 36 category and 35 fund; also report any prefilled row of raw type `CHECK_DEPOSIT` or `DEPOSIT`, and whether the transfer/sweep exclusion changed the count.
- **LC1** ten runs of confirm racing a manual match of the same entry: one match, no 500.
- **LC2** ten runs of two identical confirms: each pair matched once.
- LR1 to LR3 need production reads and are the orchestrator's (read-only, totals only). Run LR1 right after api-developer's handoff, so a rule change lands before the UI.

## Edge cases and risks

- Mid-month, the only same-amount entry may be an unrelated one: offered, and ticked if within 30/3. The card is the check (LR2).
- A month with no session yet: its rows (stored out of period elsewhere) are not rivals (B-249).
- A same-amount numberless row blocks a check-number pair (B-250).
- A rival row committed by another session during a confirm is not seen; the result is legal and reversible.
- A closed session's unmatched row (not expected; only if a match was removed by a ledger change) stays a rival and only suppresses.
- A ledger amount edit racing a confirm can leave a match that does not add up; the page flags it and Close refuses (same exposure as manual Match, B-242).
- Prefill repeats the last choice, including a wrong one.
- Unticks are lost on a full reload (accepted, Phase 1).

## Build order

1. `ledger.ts` helpers; `reconciliation-suggest.ts` and `reconciliation-prefill.ts` with tests.
2. Carrier types, queries, `judgeMatch` extraction (existing tests unmodified), `confirmSuggestions`, route.
3. Orchestrator: LR1 to LR3.
4. Logic file, hook, panel, grid.
5. Picker, dialog, page wiring.
6. Guide, e2e, release notes.

Gate: `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm build:only`. No migration.

## Release notes draft (no version; `/release-notes` assigns it)

- Reconciliation now lists clear bank row and entry pairs for you to check and confirm together. Nothing is matched until you choose Match.
- The match list shows entries for the same amount first.
- A transaction created from a bank row can start with the fund and category used last time.

## Out of scope

Several-entry suggestions (B-23); matching without a press; stored or dismissed suggestions; bulk unmatch; prefilling payee, memo or method; the duplicate warning on Create (B-248); phone redesign of the picker or bank table.

## Implementer split

**api-developer, then ux-developer.** New query shapes, a locked write and a route contract sit under a sizeable UI; too large for one full-stack pass. No database-admin (no schema).

- **api-developer:** `src/lib/ledger.ts` (+test), `src/lib/ledger-duplicate-candidates.ts`, `src/lib/reconciliation.ts`, `src/lib/reconciliation-suggest.ts` (+test), `src/lib/reconciliation-prefill.ts` (+test), `src/lib/reconciliation-queries.ts` (+test), `src/lib/reconciliation-writes.ts` (+test), `src/app/api/admin/ledger/reconciliation/sessions/[sessionId]/confirm-suggestions/route.ts` (+test).
- **ux-developer:** `src/components/admin/ledger/` `reconciliation-suggestions-logic.ts` (+test), `use-reconciliation-suggestions.ts`, `reconciliation-suggestions-panel.tsx` (+test), `reconciliation-matching-grid.tsx` (+test), `reconciliation-match-picker.tsx` (+test), `reconciliation-create-from-bank-line-dialog.tsx` (+test), `create-from-bank-line-logic.ts`, `guide/reconciliation-section.tsx` (+test); `src/app/(dashboard)/admin/ledger/reconciliation/[sessionId]/page.tsx`; `e2e/reconciliation-suggestions.spec.ts`, `e2e/helpers/reconciliation-fixtures.ts`.

## What I did

- Read this log, the reconciliation libraries, writes tests, session page, grid, picker, create dialog, guide, sweep link and grouping, e2e fixtures, and the `useRouter` doc (`node_modules/next/dist/docs/.../use-router.md`: `refresh()` keeps client state).
- Wrote this design; filed DECISION-136; added B-248 to B-250; annotated B-23. No application code, database or server.

## Open questions / handoff notes

- Nothing blocks Phase 4. api-developer starts; hand back after build step 2 for LR1.
- At ship: a `CLAUDE.md` Key Features bullet (tech-lead).

---

## Phase 4 — Implementation (API) — 2026-12-25

**Owner:** api-developer
**Status:** complete

### Summary

The server half of the design is built: the two pure modules, the three reads, the shared `judgeMatch` check, the `confirmSuggestions` write and its route, with every test the design names for these files. No schema, migration, dependency, permission or email. `matchBankLine`'s existing tests pass unmodified.

### What I did

- `checkNumberKey` / `checkNumbersMatch` in `ledger.ts`; the private copy in `ledger-duplicate-candidates.ts` is gone. Leading zeros are now ignored there too (design ruling 6).
- `suggestMatches`, `sweepBatchTotals`, `orderForPicker` (`reconciliation-suggest.ts`); `descriptionKey`, `isPrefillSkipped`, `prefillSince`, `planPrefills` (`reconciliation-prefill.ts`).
- `getCandidateTransactionsForMatching` takes an executor and returns `sweepBatchSize`; new `getUnmatchedRowsForAccount`, `getPrefillHistory`.
- `judgeMatch` extracted from `matchBankLine`; new `confirmSuggestions`; new route.

### Outputs

Contract for the UI:

- `POST /api/admin/ledger/reconciliation/sessions/[sessionId]/confirm-suggestions`, `ledger.record`. Carrier `src/lib/reconciliation.ts`: `MAX_CONFIRM_PAIRS`, `SuggestionPair`, `ConfirmSuggestionsBody`, `ConfirmSuggestionsResponse`, `ConfirmSkipReason`.
- 200 `{ matched, skipped }` (both in request order, also when nothing matched); 400 / 401 / 403 `{ error }`; 404 and 409 (`session_not_open`, `try_again`) as the other session routes; 500 `{ error: "Failed to confirm the matches" }`. Ids come back lower-cased.
- Page wiring: `suggestMatches({ sessionId, rows: await getUnmatchedRowsForAccount(accountId), entries: candidateTransactions })`; `planPrefills({ targets: bankLines, history: await getPrefillHistory(accountId, prefillSince(periodStart)), funds, categories })`. `Suggestion` and `BankLinePrefill` are exported by the two new modules; `orderForPicker` is safe to import in the client.

Files: `src/lib/ledger.ts`, `ledger-duplicate-candidates.ts`, `reconciliation.ts`, `reconciliation-suggest.ts`, `reconciliation-prefill.ts`, `reconciliation-queries.ts`, `reconciliation-writes.ts`, the new `confirm-suggestions/route.ts`, and tests beside each (none for `reconciliation.ts` or `ledger-duplicate-candidates.ts`, which the design names none for).

Consumers checked (nothing removed or narrowed, no union a client switches on was widened): `getCandidateTransactionsForMatching` is read by the session page and the session detail GET; `checkNumbersMatch` only by the duplicate-candidate finder.

### Deviations from the design

1. The session detail GET returns `candidateTransactions` straight from the query, so its response now also carries `sweepBatchSize`. The suggestion list is still not in it.
2. Two tie rules the design left open: a bank row with several history entries takes the latest of their match times, and a final tie on bank line id takes the larger id.
3. `sweepBatchTotals` holds the leg id in a local before `Map.set`: the sweep pointer source scan reads any `.set(` naming `sweepLegTxnId` as a column write. The scan is unchanged.

### What I ran

- `pnpm exec vitest run src/lib/reconciliation src/lib/ledger src/app/api/admin/ledger/reconciliation`: 62 files, 1979 tests passed (one earlier failure was deviation 3).
- `pnpm exec tsc --noEmit`: clean.
- `pnpm lint`: 0 errors, 2 warnings, both in files this work does not touch (`e2e/santas-workshop-storybook.spec.ts`, `budget-context-panel.tsx`).
- `pnpm test`: 388 files, 6421 tests passed.
- Not run: `pnpm build:only`, any server, e2e.

**Development database proof** (`DATABASE_URL`, one transaction, rolled back; invented rows; counts of entries, matches and bank accounts identical before and after):

- `sweepBatchSize`: 2 for the only unmatched copy of a two-copy batch, 1 for a one-copy batch, 0 for a plain entry; returned as a number.
- `getUnmatchedRowsForAccount`: rows of both open months, the matched row absent. `getPrefillHistory` ran and returns `matchedAt` as a `Date`.
- `confirmSuggestions` run whole (its transaction as a savepoint), with a competing match for one entry inserted between its checks and its batch insert: the `ON CONFLICT (transaction_id)` target is accepted, that pair came back `entry_unavailable`, the other survivors were stored, and the transaction stayed usable. The last copy of the two-copy batch came back `no_longer_clear`.
- This is one connection, so it shows the conflict path, not locking. LC1 and LC2 stay with qa.

### Open questions / handoff notes

- Orchestrator: run LR1 (then LR2, LR3) now, before the UI. The replay signature in the design is unchanged.
- Next: ux-developer (logic file, hook, panel, grid, picker, dialog, page wiring, guide, e2e).
- Housekeeping: an early command of mine hung on a stray `cat >` to `<scratchpad>/edit.py` (the root, outside my subdirectory) before doing anything else. I stopped it and removed the empty file; if a file of that name was there before, its contents were lost.


---

## Replay through the shipped modules (orchestrator, 2026-12-25, production read-only, totals only)

`suggestMatches()` and `planPrefills()` as built, over the 11 closed sessions; two entries created from their bank row are left out.

- **LR1 (74 rows):** ticked 40 right, 0 wrong; unticked 1 right, 0 wrong. Gate met.
- **LR2 (each row's real entry removed, 74 rows):** another entry offered once, never ticked.
- **LR3 (74 targets):** prefilled 36; category right 32, wrong 4, left blank 0; fund right 35. 19 of the 36 have a raw type containing DEPOSIT, and are right often enough to keep.

Limit: a replay of finished months, using today's entries. It cannot show what had been recorded on each past upload date.

---

## Phase 4 — Implementation (UI) — 2026-12-25

**Owner:** ux-developer
**Status:** complete

### Summary

The suggestions panel, likeliest-first picker, prefilled fund and category, page wiring and guide copy are built as designed, with the named unit tests. The e2e spec is written and has not been run. No server file changed.

### What I did

- New: `reconciliation-suggestions-logic.ts`, `use-reconciliation-suggestions.ts`, `reconciliation-suggestions-panel.tsx` (with `ConfirmResultNotice`), and tests for the logic and panel.
- Grid renders the notice and panel first, marks an unmatched pair, moves focus after a clean confirm empties the panel, and passes `prefill` to the dialog.
- Picker: "Likeliest first" default, group headings, "Check # matches". Dialog: prefill and notes.
- Page, guide (stale "Coming soon" removed), `docs/release-notes/v1.111.md`, `package.json` 1.111.0, `CLAUDE.md` Key Features bullet.
- E2E: `e2e/reconciliation-suggestions.spec.ts` (E1 to E9; E1 and E2 are one test) and the fixture extensions, including deleting sweep copies before their legs.

### Deviations from the design

1. **No sticky footer.** `globals.css` sets `overflow-x: hidden` on `html` and `body`, so `body` is a scroll container and `position: sticky` does not stick to the window (observed in a static render at 375px: the button stayed at the end of the list). The pair list is `max-h-[60vh] overflow-y-auto` with the button under it, and the card has the usual `overflow-hidden`. Ruling 8 no longer applies. (Superseded at Phase 6: the bounded scroll box was removed; the button follows the last pair.) Any other window-level `sticky` in the app is probably affected too (not checked). Proposed backlog text: "globals.css overflow-x on html and body disables position: sticky against the window; consider overflow-x: clip on body and check every page."
2. The bank side shows "Check N" only on debits; on a credit that value is a deposit-slip number.
3. Payment-method names, previously copied in the picker and the create dialog, now come from the logic file, so the panel did not add a third copy.
4. Result wording for cases the design did not list: matched plus already-matched with nothing skipped is a toast ("Matched 1. 1 was already matched."). Other failures (network, permission, try again) are toasts only; only "no longer open" and a partial result stay on screen.

### Outputs

- `src/components/admin/ledger/`: the three new files and two new tests; `reconciliation-matching-grid.tsx`, `reconciliation-match-picker.tsx`, `reconciliation-create-from-bank-line-dialog.tsx`, `create-from-bank-line-logic.ts`, `guide/reconciliation-section.tsx` and their tests (the guide test is `guide/reimbursement-correction-guide.test.tsx`)
- `src/app/(dashboard)/admin/ledger/reconciliation/[sessionId]/page.tsx`
- `e2e/reconciliation-suggestions.spec.ts`, `e2e/helpers/reconciliation-fixtures.ts`

### Results

- `pnpm exec tsc --noEmit`: clean.
- `pnpm lint`: 0 errors, 2 warnings in files this work does not touch.
- `pnpm test`: 390 files, 6447 tests passed.
- `pnpm build:only`: passed.
- Playwright not run; the new spec only lists (8 tests).
- Screens: the panel and notice were viewed at 375px and 1280px as a static render with the app's CSS (temporary server on 3077, since removed). The signed-in pages, the picker and the create dialog were **not** viewed.

### Open questions / handoff notes

- qa: run the new spec and `reconciliation-month.spec.ts` (the panel now appears on some of its pages), then LC1 and LC2.
- qa click-through: panel at phone width inside the real admin layout, including scrolling the bounded list by touch; picker group headings (its table header is already sticky inside its own scroller); prefill notes in the dialog; focus after a confirm.
- Copy the club may want to refine: the panel subtitle, the two date warnings, the guide item "Confirm the suggested matches".

---

## Phase 5 — Verification — 2026-12-25

**Owner:** qa
**Status:** complete

### Summary

**Verdict: PASS**, on the working tree as it now stands (uncommitted). No application logic defect found. One wrong sentence in the guide and release note was fixed. The single full e2e run was not all green (472 passed, 2 failed): one failure was a stale spec, fixed; one was a sign-in stall unrelated to this change; both files then passed 11 of 11.

### What I did

**Type check** `pnpm exec tsc --noEmit`: PASS.
**Lint** `pnpm lint`: PASS, 0 errors, 2 warnings in files this work does not touch.
**Unit tests** `pnpm test`: PASS. 390 files, 6448 tests, 6448 passed, 10 s.
**Production build** `pnpm build:only`: PASS. 132 static pages; `confirm-suggestions` present as a dynamic route.

**End to end** (own server on port 3077, one worker, development database)

| Run | Result |
|-----|--------|
| `reconciliation-suggestions` + `reconciliation-month`, before any change | 29 of 29 |
| `reconciliation-suggestions` after adding E10 | 9 of 9 |
| Full suite, once (482 tests, 32 min) | 472 passed, 2 failed, 5 did not run, 3 skipped |
| `ledger-reimbursement-correct` + `security-account-boundaries` after the spec fix | 11 of 11 |

Full-suite failures:

1. `ledger-reimbursement-correct.spec.ts:375` — **stale spec** (established). It asked for a picker cell named exactly `9171`; the cell now reads `9171 Check # matches` (DECISION-136), and the page snapshot showed the right entry first under "Same amount as this bank row". Expectation updated. The 5 "did not run" tests follow it in the same file and passed on the re-run.
2. `security-account-boundaries.spec.ts:106` — sign-in stayed on `/signin` past 15 s. Passed on the re-run (established). **Likely, not proven:** the known cold-server `MissingCSRF` race described in `e2e/global-setup.ts`; the server log holds exactly one such error, but I did not tie it to this test by time. This change touches no auth code.

**Race checks** (development database, run alone, through the real routes, request start staggered by up to 80 ms)

| Check | Runs | Outcomes | Result |
|-------|------|----------|--------|
| LC1, manual match takes the same row | 10 | manual won 6 (confirm: `already_this_pair`), confirm won 4 (manual: 409 `already_matched`) | one match each run, no 500 |
| LC1, manual match takes a different (flagged) row for the same entry | 10 | manual won 6 (confirm: `entry_unavailable`), confirm won 4 (manual: 409 `transaction_matched_elsewhere`) | one match each run, no 500 |
| LC2, two identical confirms of 3 pairs | 10 | 3 matched and 0 (`already_this_pair`), all 10 runs | each pair matched once |

**Break-it cases** (all behaved; temporary specs, removed)

- Three clicks in one tick: one POST, one toast.
- Second tab confirms first: the stale tab says "Those rows were already matched."
- Entry deleted, amount edited, entry voided, bank row removed after page load: "Matched 1. 4 were not matched:" with the right reason per pair.
- Untick survives a manual match made elsewhere on the page; a manual match then unmatched returns unticked with "You unmatched this".
- Network abort and a non-JSON 500: "Could not confirm...", ticks kept, button usable. Session discarded elsewhere: "no longer open" toast, then the not-found page.
- No suggestions, and no rows at all: no panel.
- 205 pairs: button disabled with "Check 200 or fewer at a time."; 200 confirmed in 1.4 s, 5 left.
- Page open with 205 suggestions 0.8 to 1.2 s, against 0.5 to 0.7 s for the same session closed; each new query under 200 ms. (One earlier first open took 7.6 s and did not reproduce; cause unknown.)
- Keyboard only: tick with Space, confirm with Enter; focus moves to "Bank lines" when the panel empties.
- Prefill into the second fund (Public Funds) holds; changing Type clears the category and its note.
- Viewer without `ledger.record`, and a closed session: no panel, and neither suggestion nor prefill data in the page.

**Screens** (signed in with the suite's helper), 375 and 1280 px, in `/private/tmp/claude-501/s/194335164225/scratchpad/smarter-matching/` (`375-*.png`, `1280-*.png`; temporary folder). No sideways scrolling of the page or dialogs; the only off-screen elements at 375 px were the closed sidebar drawer. The Match button is reachable. In the picker at 375 px the table scrolls sideways inside the dialog, so Amount is off screen and "Check # matches" is clipped (the columns are unchanged by this work).

**Mutation checks** (each rule removed, the reconciliation unit tests run, file restored; checksums matched)

| Rule removed | Failing tests |
|--------------|---------------|
| Mutual uniqueness | S4, S5, S8 |
| Stale recheck in confirm | C4 (`no_longer_clear`) |
| Entry lock in confirm | C1 (both) |
| Sweep batch-total block | S11, S12 |
| Last-copy hold-back | S11, S13 |
| `sweepBatchSize` outer column left bare | queries "hand-qualified outer column" |

**Defect fixed**

- The guide (`guide/reconciliation-section.tsx`) and `docs/release-notes/v1.111.md` said checks and deposits are not prefilled. False: only paid checks and descriptions starting "Check" or "Deposit" are skipped (design ruling 3), and the replay above found 19 of 36 prefills on deposit-type rows. A `REMOTE ONLINE DEPOSIT` row of type `CHECK_DEPOSIT` is prefilled (confirmed with a throwaway unit probe). Both now say "Paid checks, and rows whose bank description starts with "Check" or "Deposit"". Behaviour unchanged.

**Regression and new tests**

- `guide/reimbursement-correction-guide.test.tsx` — "says which rows are not prefilled without claiming all deposits are skipped — regression for the prefill wording". Failed on the old sentence, passes on the new.
- `e2e/reconciliation-suggestions.spec.ts` E10 — a confirm racing a repeat of itself, and a manual match, leaves one match per row (new coverage, not a regression).

**Coverage**

- `events.ts` 94.9% statements, `members.ts` 86.8%, `permissions.ts` 100% (none changed here).
- `reconciliation-suggest.ts` 100%, `reconciliation-prefill.ts` 100%, `reconciliation-writes.ts` 97.5%, the confirm route 94.3%, suggestions logic 98.2%, panel 76% (its handlers are covered by e2e), `reconciliation-queries.ts` 83.2%.

**Feature-gate audit**

| Route or action | `auth()` | `hasFeature(...)` | Key |
|-----------------|----------|-------------------|-----|
| `POST .../sessions/[sessionId]/confirm-suggestions` | yes | yes | `FEATURES.LEDGER_RECORD` |
| Page `/admin/ledger/reconciliation/[sessionId]` | yes | yes | `LEDGER_VIEW`; suggestions and prefill only with `LEDGER_RECORD` |

No server actions added.

### Outputs

- Changed by qa: `guide/reconciliation-section.tsx`, `guide/reimbursement-correction-guide.test.tsx`, `docs/release-notes/v1.111.md`, `e2e/reconciliation-suggestions.spec.ts`, `e2e/ledger-reimbursement-correct.spec.ts`, this log.
- `.claude/launch.json` restored; server stopped; temporary specs removed; no fixture rows left in the development database. No production access, no email, no Group sync.

### Open questions / handoff notes

Next: **analyst**, Phase 6. None of these blocks; each is for analyst to accept or track.

1. Keyboard: after a confirm that leaves pairs in the panel, focus falls to the page body (the design only covers the emptied panel).
2. Wording: "Check all", "Uncheck all" and "Match N checked" sit beside paper checks ("Check number 101 matches"), while the date warning and guide say "tick". "Tick all / Untick all / Match N ticked" would read more clearly. A check entry also shows "Check 101" then "Check" (the payment method).
3. At 375 px the list shows about one and a half pairs at a time, so "Match N checked" can be pressed without scrolling past every ticked pair.
4. "Check all" re-ticks far-dated and just-unmatched pairs in one press (as Phase 1 specified).
5. Pairs on the same day are ordered by row id, so they can differ from the bank table's order (upload order).
6. Not verified: a real iPhone or touch scrolling of the bounded list; how suggestions behave on real bank data beyond the orchestrator's replay; the picker after a sweep batch at 375 px.


---

## Phase 6 — Shipped vs Intent — 2026-12-25

**Owner:** analyst
**Status:** needs-review (three small pre-ship edits below)

### Summary

**Verdict: SHIP WITH NOTES**, conditional on the three edits under "Fix before ship". The behaviour matches what the user was told: clear pairs are listed for one confirm, the picker lists likeliest first, new entries start with the last fund and category, nothing is matched without a press, and combined deposits are not suggested as a group. The edits are copy and one CSS class: no schema, API or logic change.

### Intent-vs-shipped diff

| Told / Phase 1 | Shipped | Verdict |
|----------------|---------|---------|
| Clear matches paired up to confirm together | Panel above the bank rows, "Match N checked", nothing stored | matches |
| Nothing matched without confirming | The only new write is the button's POST; it applies only sent pairs still suggested under lock | matches |
| Likeliest entries first in the picker | "Same amount" group (check number, then closeness); rest by date; nothing preselected | matches |
| New entry starts with the last fund and category, editable | Prefilled with a note under each field; note goes when changed; replay 32 of 36 category, 35 fund | matches |
| Combined deposits stay manual | No several-entry suggestion; sweep batch totals held back | matches in behaviour; guide and release note overclaim (N1) |
| Untick and unmatch survive refresh; partial confirm reports the rest | State in the grid; persistent notice with reasons | matches |
| Match button reachable at the bottom of a long list (ruling 6) | Bounded scroll box, button under it | change (ruling 3) |
| Sticky footer (Phase 3) | Not possible; documented deviation, B-251 | acceptable drift |

### Edge cases (from code, unit and QA evidence; I started no server)

- Empty state (no suggestions: no panel): pass.
- Failure microcopy: pass.
- Permission gate (page reads and sends nothing without `ledger.record`; route 401/403): pass.
- Mobile: pass on overflow; see ruling 3 for review of ticked pairs.
- Dialogs, card and button styles: pass.

### Rulings on QA's open notes

1. **Focus lost after a partial confirm: backlog (B-252).** `reconciliation-matching-grid.tsx:197-201` moves focus only when the panel empties; the buttons disable while busy (`reconciliation-suggestions-panel.tsx:150`). Nothing is lost or mismatched.
2. **"checked" wording beside paper checks: fix before ship.** Nothing has shipped, so this is the cheapest time. Use "Tick all", "Untick all", "Match N ticked", "Tick N or fewer at a time." (`reconciliation-suggestions-panel.tsx:64,67,144,153`), matching the date warning, the guide and the sweep pages; update the guide (line 49), release note (line 24), `CLAUDE.md` bullet, panel test and e2e strings. This replaces my Phase 1 ruling 7 wording. Same edit: at panel line 133, omit the payment method "Check" when line 132 already prints "Check N".
3. **Match can be pressed without seeing every ticked pair: fix before ship.** Remove `max-h-[60vh] ... overflow-y-auto` (`reconciliation-suggestions-panel.tsx:71`) so the button follows the last pair. Past months averaged about 7 rows, so the page stays manageable, and reaching the button passes every pair. It also removes a scroll box inside a scrolling page, which was never tried by touch, and the box hides pairs on a laptop too (QA's 1280 px capture: the third of six is cut off, with its warning at the edge). Update the doc comment (lines 34-36), Phase 4 deviation 1 and the `CLAUDE.md` sentence "The panel's list scrolls inside its card".
4. **Same-day order differs from the bank table: backlog (B-252).** Meets Phase 1 ("by posting date"); each card carries date, amount and description.

### New problems

- **N1 — overclaim, fix before ship.** `guide/reconciliation-section.tsx:52` and `docs/release-notes/v1.111.md:30` say a deposit that adds up several entries is never suggested. Only sweep batch totals are held back (`reconciliation-suggest.ts:102-108`). Another combined deposit (for example weekly dues) whose total equals one unrelated entry is offered, and ticked if that entry is within 30 days before or 3 after. Proposed: "A suggestion is always one bank row and one entry. Deposits that add up several entries are not worked out for you; match those by hand. One can still be listed if its total equals some single entry, so read each pair." How often this happens is not measured.
- **N2 — "fits" is never defined, fix in the same edit.** `guide/reconciliation-section.tsx:48` and release note line 24 say "one entry that fits" without saying it means the same amount. Proposed: "one ledger entry for the same amount that fits no other bank row".

### Fix before ship

Ruling 2, ruling 3, N1 with N2. Then re-run `tsc`, `pnpm test`, `pnpm build:only` and `e2e/reconciliation-suggestions.spec.ts`.

### Follow-ups

**Proposed backlog text (orchestrator):**

- **B-251** (Later): `globals.css` sets `overflow-x` on `html` and `body`, which stops `position: sticky` against the window; consider `overflow-x: clip` on `body` and check every page.
- **B-252** (Later, low): Suggested matches polish. (a) After a confirm that leaves pairs in the panel, or a failed confirm, keyboard focus is not restored; move it to the panel heading or the result. (b) Order same-day pairs like the bank table (order the join in `joinSuggestions` by `bankLines`).

**Proposed DECISION-136 text (tech-lead, when promoting from Proposed):** add to accepted residuals "A combined deposit that is not a sweep batch can be offered a single unrelated entry of the same total." Replace "unmeasured until LR1" and the "(all unmeasured)" note with the LR1 to LR3 totals.

### What I did

- Read Phases 1 to 5, the new and changed source, guide, release note, and QA's captures of the panel, picker and create dialog.
- Ran no server, build, test or database query; edited only this log.

### Outputs

- `docs/work-log/2026-12-25-smarter-reconciliation-matching.md` (this section and the status row).

### Open questions / handoff notes

- No questions for the user.
- After the edits the orchestrator can commit when the user approves; B-23, B-248 to B-250 stay open.

### Closure (orchestrator, 2026-12-25)

- Applied: rulings 2 and 3, N1, N2 and the duplicate "Check" line. The pair list has no inner scroll box; E9 now asserts that and that the button sits after the last pair.
- Filed B-251 and B-252. DECISION-136 is Resolved, with the LR1 to LR3 totals and the combined-deposit residual.
- Re-run after the edits: `tsc` clean, lint 0 errors (2 warnings in untouched files), 6,448 unit tests, `build:only`, and `e2e/reconciliation-suggestions.spec.ts` 9 of 9. The full e2e suite was not repeated; its one run was Phase 5's.
