# Month-Long Bank Reconciliation — Work Log

> **Slug:** `2026-12-25-month-long-reconciliation`
> **Surface:** (dashboard) admin — `/admin/ledger/reconciliation` and `/admin/ledger/reconciliation/[sessionId]`
> **Permission(s):** existing `ledger.view` / `ledger.record` / `ledger.manage` cover it; no new key
> **Estimated complexity:** medium (schema change, upload rewrite, close hardening, session page)
> **Pipeline mode:** Full

Reserved IDs: DECISION-135; B-241 to B-246; migration 0119 (re-derive at Phase 4)

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-12-25 |
| 2 — Architectural review | architect | Complete | Approved with suggestions | 2026-12-25 |
| 3 — Technical design | tech-lead | Complete | Design complete; implementers named | 2026-12-25 |
| 4 — Implementation | api-developer (step A, then B), ux-developer | Steps A and B complete; see 4C for UI | — | 2026-12-25 |
| 5 — Verification | qa | Complete | PASS | 2026-12-25 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES | 2026-12-25 |

---

## Phase 1 — Functional Refinement — 2026-12-25

**Owner:** analyst
**Status:** complete

### Request

> "i'd like to reconcile transactions throughout the month and then close the month after the statement comes in. what changes would be needed?"

The user approved "step 1". Step 2 (suggested matches, prefilled categories) is a separate later pipeline and is out of scope here.

### Summary

**Verdict: READY WITH NOTES.** No blocking facts.

One-line take: let the treasurer keep one month's session open, feed it newer Chase downloads as the month goes, match as rows arrive, and close it only once the statement balance is entered, the bank has nothing left unmatched and the arithmetic ties out.

Two things the request did not name matter more once a session stays open for weeks instead of minutes, and both are in scope: (a) a ledger entry can still be edited or deleted after it is matched, and Close does not notice; (b) Close reads everything before its transaction, so a second person or a repeat upload can change the session underneath it.

### User verbs

All on the admin surface. No public, `/access-pending` or member-portal surface.

| Who | Verb | Cadence |
|-----|------|---------|
| `ledger.record` | Start a session for the current month, leaving either balance blank | Monthly |
| `ledger.record` | Upload the Chase activity CSV into the open session | Many times a month |
| `ledger.view` | Read "bank activity loaded through <date>" and the balance check | Every visit |
| `ledger.record` | Match / create / unmatch (unchanged) | Throughout the month |
| `ledger.record` | Remove a bank row that no longer belongs | Rare |
| `ledger.record` | Enter or correct the opening and closing balances, Save | Once or twice a month |
| `ledger.record` | Close the session | Monthly |

### Flows

**Flow 1 — Start the month.** List page → New session → account, period (defaults to the month after that account's latest session, never later than the current month; previous month if the account has none) → opening balance prefilled from the prior month's closing when known, otherwise blank; closing blank and labelled "enter when the statement arrives" → Create → session page.
- Failure: overlap 409 and gap warning unchanged. A non-numeric balance is refused; blank is allowed and is never stored as zero.

**Flow 2 — Upload, again and again.** Session page → "Upload latest activity" (always present while the session is open) → pick file → result line: "N new rows added, M already loaded, K rows no longer in the file, P pending rows not loaded" → header reads "Bank activity loaded through <date> (uploaded <date>)".
- No new rows: "No new rows. Loaded through <date>." Nothing else changes. Not an error.
- Bad header or bad row: the existing named error; nothing is added or changed.
- Suspected wrong account: the file is refused with a confirm ("This file looks like a different account"). Cancel changes nothing.
- File too large or unreadable: unchanged messages.
- Session closed by someone else meanwhile: "This session is closed", page refreshes.

**Flow 3 — A row is no longer in the file.** After an upload the row shows "Not in the latest download" → if Chase reworded or re-dated it, the replacement is already in the list as a new unmatched row → treasurer clicks Remove on the old row → ConfirmDialog (destructive) says the row is deleted from this session, names how many ledger entries go back to unmatched, says no ledger entry is changed or deleted, and says to match the existing entry to the replacement row instead of creating a second one → the row is gone → match the entry to the replacement.
- If the row is real, uploading a file that contains it brings it back (unmatched), and until then the month cannot tie out.
- Failure: row already removed by someone else → "That row is no longer here", page refreshes.

**Flow 4 — The statement arrives.** Upload a download made after the period ended → enter the closing balance (and opening if still blank) → Save → tie-out fills in → Close.
- Close refuses, each with its own plain sentence: a balance is missing; no upload since the period ended; in-period rows unmatched; a matched row's entries no longer add up to the row; a matched entry is no longer posted or is on another account; does not balance (with the difference).

**Flow 5 — Reopen (unchanged gate).** A reopened session accepts uploads and balance edits like any open session.

### Decisions

**D1. Blank balances.** Both opening and closing may be blank (December starts before November's statement). Close requires both. No override. Blank is distinct from 0.00 everywhere. Entered and changed on the session page in a "Statement balances" form, open sessions only; a value can be cleared back to blank. Closing is never prefilled from the CSV, because the tie-out would then check the file against itself.

**D2. Opening prefill and continuity.** "Prior month" means the session on the same account whose period ends the day before this one starts. A gap means no prefill.
- At creation the form prefills that session's closing, if entered, whether that session is open or closed. The user can edit or clear it.
- If the session was created blank and the prior closing later becomes known, the balances form offers it, filled in but not saved until the user clicks Save. Nothing writes a balance on its own.
- A stored opening is never changed automatically. If it differs from the prior month's closing (edited, or reopened and corrected), the later session shows "Opening $X does not match <Month>'s closing $Y" with a "Use $Y" action when open. It does not block Close; the tie-out is the gate.
- Closing out of order stays allowed (the 2026-07-21 decision to work the backlog in any order stands). The existing rule that an earlier month cannot be reopened under a later closed one is unchanged, so a closed month's prior closing cannot shift under it.

**D3. What counts as missing.** A stored row is flagged when all of these are true: it is in the statement period; its date falls between the earliest and latest posting dates in the file just uploaded; and the file holds fewer rows with that identity (date, description, amount, check number) than the session stores. Compare counts per identity, not stored occurrence numbers; with identical rows, flag unmatched ones first.
- Rows outside the file's date range are not judged. A file that ends earlier than what is already loaded adds its new rows, changes no flags, and says so. Out-of-period rows are never flagged.
- Flags are recomputed on each upload; a row that reappears is unflagged. Flags are advice: they block nothing and delete nothing.
- **Remove** is offered on any flagged row and on any unmatched in-period row, while the session is open. Including unflagged unmatched rows is what guarantees no dead end (a partial download may never cover the bad row). Removing a matched flagged row also removes its match links; ledger entries are untouched. A matched row that is not flagged must be unmatched first.
- A replaced row therefore never leaves a month impossible to close.
- **Partial export:** if the file starts after the latest date already loaded, warn that days between may be missing. The balance check (D5) catches it.
- **Wrong-account file:** ask for confirmation when the Chase file name carries account digits that differ from the account's last four, or when the file's dates overlap stored in-period rows and none of them appear in it. A confirm, not a hard block: the stored last four has no edit screen (B-109) and a renamed file has no digits. The file-name pattern is an assumption for Phase 3 to check.

**D4. Editing the period.** Out. A wrong period is still Discard and recreate. B-116 keeps period editing and a pluggable parser. This feature takes from B-116 only balance editing and additive re-upload, so no existing match is ever re-bucketed. Balance edits touch no rows and no matches.

**D5. "Loaded through" and the running balance.** "Loaded through" is the latest in-period posting date the session holds from any upload, shown with the date of the last upload. The check compares Chase's Balance after the latest in-period row of the newest file with opening + the stored in-period rows up to that date:
- agrees: "Matches the bank's balance through <date>."
- differs: "The rows here differ from the bank's balance by $X. A row may be missing or duplicated."
- cannot check: opening blank, or the file carries no balance.

When a closing is entered and the loaded file reaches the period end, also warn if the entered closing differs from the bank file's period-end balance (catches typos). Both checks are warnings only. Phase 3 note: same-day rows have no stored order, so the newest row's balance must be taken from the file's order at upload time.

**D6. Late back-dated rows (B-225).** A later upload helps only while the owning month is still open: the row is simply added. A reopened month also accepts uploads, but if the statement's closing balance never included the row, adding it stops the month tying out, and the treasurer removes it again. **Do not mark B-225 done**; amend its text. No adopt-a-row feature here. One small related change is in scope: an out-of-period row whose date falls in a month with an open session, or no session yet, should say "Belongs to <Month>" (neutral), not the red "Not in any reconciled month", which otherwise fires constantly mid-month. The red badge stays for dates a closed session covers.

**D7. Close requires a download made after the period ended** (upload date, Eastern, later than the period end). Without it, two offsetting bank rows posted after the last mid-month upload could be missed and the month would still tie out. Added by this review, not asked for; small, no schema beyond the upload timestamp already stored.

**D8. Matches that stop adding up.** Today the transaction routes allow amount or flow edits, and deletion, of an entry matched in an open session (only a bank-account change is refused). Deleting one entry of a batch match leaves the row "matched" and Close succeeds. In scope: Close re-checks that each matched in-period row's entries sum, signed, to the row amount, and the row shows "Entries no longer add up to this row; unmatch and match again". Refusing the edit at the transaction routes is proposed backlog B-242.

**D9. Two people at once, retries, reopened, empty.**
- Upload, Save balances, Remove, match, unmatch, create-from-row and Close are serialized per session and each re-checks "still open" inside its write. Close evaluates every condition inside the same transaction that reconciles.
- Two simultaneous uploads produce no duplicate rows. Two people creating from the same bank row produce one transaction; the second gets "already matched" (today both inserts can succeed).
- Matching or creating against a row another person just removed gives a plain message, not a 500.
- Retrying the same file: no new rows, no flags, no change to matches.
- Existing bank rows keep their identity across uploads (never delete-and-reinsert). Step 2 will depend on this.
- A file with a valid header and no rows is accepted ("No transactions in this file") and counts as a download, so a month with no activity can still close. An entirely empty file is refused as today.
- A file with no rows in the period is accepted with a warning naming the period.
- Reopened sessions: uploads allowed; changing a balance or removing a row needs `ledger.manage` (same two-key idea as Discard).

**D10. Screens while a balance is blank.**
- Tie-out: Opening and Closing show "Not entered"; Cleared activity and matched/unmatched counts still show; Delta shows a dash; message: "Enter the closing balance when the statement arrives." It must not say "Does not balance".
- Close button: present, disabled, with the reason as visible text (a tooltip is invisible on a phone).
- Outstanding panel: both lists still show; the bottom calculation is replaced by "Enter the statement closing balance to see the balance the books should show." Note "bank activity loaded through <date>", since newer entries will look outstanding.
- Session list: blank balances show a dash; "no statement yet" becomes "no bank activity yet", or "loaded through <date>"; an open session missing its closing shows "awaiting statement".
- Before the first upload: "Upload your first download to start matching."

**D11. Permissions.** Confirmed: no new key, no role change.

| Action | Gate |
|--------|------|
| View list, session, loaded-through, checks | `ledger.view` |
| Create session, upload, Save balances, Remove, match, unmatch, create, Close | `ledger.record` |
| Balance change or Remove on a reopened session; Reopen | `ledger.manage` |

Write one `ledger_audit_log` row for each removed row and each change to an already-entered balance (first entry needs none). No bank descriptions in the audit row, matching the discard row.

**D12. No change needed (verified by reading the code).**
- Monthly financial statement: the gate and the one-month column read `ledger_transactions.reconciled`, which only Close and the per-row toggle set. Matches in an open session change nothing on the statement.
- Itemized sweep: `not_in_bank` already accepts a gift matched in an open session and re-checks under the source lock (DECISION-133). Note only that a mid-month match can now confirm a gift for sweeping, which is why pending rows must not be loaded.
- Overlap, gap warning, discard, reopen ordering, the out-of-period match/create refusal: unchanged.

**D13. Text that becomes wrong.**
- `guide/reconciliation-section.tsx`: "opening and closing balances" at session creation; "once per session"; add the month-long routine, Remove, the balance check, the new Close conditions; rows-from-other-months wording (D6).
- `reconciliation-csv-upload.tsx`: heading, "One upload per session", component comment, success toast.
- `new-reconciliation-session-form.tsx`: dialog description, required balances, previous-month default and its comment.
- `reconciliation-tie-out-summary.tsx`, `reconciliation-outstanding-panel.tsx`, `reconciliation-session-list.tsx`: D10.
- Route header comments (create, upload, close, detail), `insertBankLines` / `markSessionUploaded` comments, schema comments on the upload columns and dedupe.

### Pending transactions (a fact to confirm, designed both ways)

I do not know whether this club's mid-month Chase CSV contains pending items. It does not change what gets built, so it is not blocking.

| If the download... | Behaviour |
|--------------------|-----------|
| includes pending rows (blank Balance, at the top) | Do not store them; report "P pending rows not loaded; they load once posted". |
| has only posted rows | The rule never fires. |
| has a blank Balance on a posted row in the middle of the file | Store it. Only blank-Balance rows newer than every row with a balance count as pending. |

Phase 3 must also handle a pending row the parser would reject today (for example a blank amount or date): skip it, do not abort the file.

### Verify-First (orchestrator, read-only, explicit `branchId`, counts only)

Q1 — has D8 already happened?

```sql
SELECT s.status, count(*) AS mismatched_lines
FROM (
  SELECT l.id, l.session_id, l.amount_cents,
         SUM(CASE WHEN t.flow = 'expense' THEN -t.amount_cents ELSE t.amount_cents END) AS matched_cents
  FROM ledger_bank_lines l
  JOIN ledger_reconciliation_matches m ON m.bank_line_id = l.id
  JOIN ledger_transactions t ON t.id = m.transaction_id
  GROUP BY l.id, l.session_id, l.amount_cents
) x
JOIN ledger_reconciliation_sessions s ON s.id = x.session_id
WHERE x.matched_cents <> x.amount_cents
GROUP BY s.status;
```

Zero: ship D8 as described. Non-zero on closed sessions: tell the treasurer; re-closing such a month after a reopen will now ask for a re-match, and the release note must say so. Non-zero on open sessions: same, and fix before that month is closed.

Q2 — do stored rows ever lack a balance?

```sql
SELECT count(*) FILTER (WHERE balance_cents IS NULL) AS no_balance, count(*) AS total
FROM ledger_bank_lines;
```

Zero: the blank-Balance pending rule is safe for posted rows. Non-zero: Phase 3 confirms the rule's "newer than every balanced row" condition against that case.

### Acceptance criteria

1. A session can be created for the current month with opening, closing, both or neither blank. Blank is stored as blank, never zero; an entered 0.00 is kept as zero.
2. The new-session period defaults per Flow 1 and the opening prefills from the adjacent prior month's closing when entered.
3. Balances can be entered, changed and cleared on an open session's page and survive reload. A closed session's balances cannot be changed by the page or the API.
4. An opening that differs from the adjacent prior closing shows the mismatch notice with "Use $Y"; nothing changes without a click.
5. Close is impossible (button disabled with visible reason, and the API refuses) when: either balance is blank; no upload is dated after the period end; an in-period row is unmatched; a matched row's entries do not sum to it; a matched entry is not posted or is on another account; or the tie-out is non-zero. No override.
6. An open or reopened session accepts any number of uploads. Each adds only new rows; existing rows keep their identity, and existing matches are unchanged.
7. Uploading the same file twice adds nothing, flags nothing and reports "No new rows".
8. N identical same-day rows stay N rows across overlapping downloads; a later file with N+1 adds exactly one.
9. A stored in-period row absent from a newer file that covers its date is flagged, not deleted; it is unflagged if a later file contains it. An older or narrower file does not flag rows outside its range.
10. Every flagged row and every unmatched in-period row in an open session can be removed through a ConfirmDialog. Removing a matched flagged row returns its entries to unmatched and changes no ledger transaction. A reworded or re-dated row can always be resolved and the month closed.
11. A suspected wrong-account file requires explicit confirmation; cancelling leaves the session unchanged.
12. Pending rows are not stored and are counted in the result line.
13. The page shows "Bank activity loaded through <date>" and one of the three balance-check states, plus the closing-differs warning when it applies. None of these blocks Close by itself.
14. With balances blank, the tie-out, outstanding panel, session list and Close button read as in D10, and nothing renders "$0.00", "NaN" or "Does not balance" for a missing value.
15. Upload, balance save, remove, match, unmatch, create and Close are serialized per session; a change arriving after Close has committed is refused; two creates from one row yield one transaction.
16. The permission table in D11 is enforced server-side; a view-only user sees no action controls. Non-UUID or foreign-session row ids return 404.
17. Removing a row and changing an entered balance each write one audit row.
18. Out-of-period rows in a month that is still open or has no session read "Belongs to <Month>".
19. The text listed in D13 is updated.
20. New controls work at 360px wide (the bank-lines table's existing sideways scroll, B-91, is not part of this).
21. Existing sessions, open or closed, load and behave as before with their stored balances; the migration is idempotent.

### Adversarial pass

No redirect parameters. Enumeration: unknown, malformed and foreign ids are one 404. Input: balances are integers within int4; upload keeps the 2 MB cap; CSV text and file name are rendered as text only. State shortcuts: Close conditions, open-status and the reopened `ledger.manage` rule are server-side (AC 5, 15, 16). Self-targeting: not applicable. The one manipulation worth naming is making a month tie out by removing real rows or editing balances: the statement balance is the check, removals and changes are audited, and Close still has no override.

### Out of scope

- Step 2: suggested matches, prefilled categories. Nothing here blocks it (stable row ids, rows accumulate unmatched).
- Editing a session's period; a parser for another bank; automatic bank feeds.
- Email or reminders (nothing here sends mail; no Google Group, OAuth-path or `/access-pending` effect).
- Fixing the page's existing sideways scroll on phones (B-91).

### Proposed backlog text (not filed; only the orchestrator or tech-lead edits `docs/backlog.md`)

- **B-241 — Move a match from a replaced bank row to its replacement in one step.** Today: Remove the flagged row, then match again. Matters mostly for batch matches.
- **B-242 — Refuse amount or flow edits and deletion of a transaction matched in an open session** at the transaction routes. Close-time re-check (D8) is the backstop.
- **B-243 — One upload feeds every open session on the account** (a download spanning two open months is uploaded twice today).
- **B-244 — Upload history and a "new since last upload" marker** on bank rows.
- **B-245, B-246 — unused.**
- **Amend B-116:** balance editing and additive re-upload shipped here; period editing and a pluggable parser remain.
- **Amend B-225:** open and reopened months now accept further uploads; a late row the statement balance never included is still unsolved.

### Proposed DECISION-135 text (draft for tech-lead)

A reconciliation session accepts repeated additive uploads and may have blank opening and closing balances while open. Bank rows are never deleted by an upload; absent rows are flagged and removed only by an explicit, audited action. Close requires both balances, an upload made after the period ended, every in-period row matched with entries that still sum to it, and a zero tie-out, all evaluated under a session lock. Supersedes DECISION-036's one-upload-per-session rule.

### What I did

- Read the reconciliation routes, queries, pure functions, session and list pages, components, guide section, transaction PATCH/DELETE/reconcile routes, the statement gate, and the 2026-10-01 discard and 2026-12-03 out-of-period work-logs.
- No production reads, no code, no server started or stopped.

### Outputs

- `docs/work-log/2026-12-25-month-long-reconciliation.md` (this file)
- No decision or backlog entry filed; drafts above.

### Open questions / handoff notes

- **For the user (not blocking):** when you download from Chase mid-month, does the file include pending items? A sample download would settle it; the design handles either answer.
- **Preferences defaulted, object if wrong:** Close needs a download made after month end (D7); changing a balance or removing a row on a reopened month needs `ledger.manage` (D9).
- **Orchestrator:** run Q1 and Q2 and paste counts under "Production facts (orchestrator, YYYY-MM-DD)" directly under this section.
- **Architect / tech-lead:** schema change (nullable balances, a row flag, a stored bank balance or equivalent), upload rewrite and close locking. Do not skip Phase 2. Stored rows must be compared by identity counts, and new rows need the next free occurrence index after any removal, or the unique constraint will silently drop or duplicate rows.

---

# Phase 2 — Architectural Review (architect)

## Phase 2 — Architectural Review — 2026-12-25

**Owner:** architect
**Status:** complete

### Summary

**Verdict: Approved with suggestions.** No structural blocker and nothing returns to Phase 1. No new directory, dependency, permission or role binding. The schema change is five column-level edits, and one session-row lock serializes every reconciliation write without touching any ledger edit route. Suggestions: the four reductions under R7.

### Rulings

**R1. Schema (migration 0119, number tentative; re-derive at Phase 4).** Column names are suggestions.

| Table | Change | Why |
|-------|--------|-----|
| `ledger_reconciliation_sessions` | `opening_balance_cents`, `closing_balance_cents` DROP NOT NULL | D1 |
| `ledger_reconciliation_sessions` | add `bank_balance_cents integer`, `bank_balance_date date`, both nullable | D5. Same-day rows have no stored order, so this cannot be derived later |
| `ledger_bank_lines` | add `not_in_latest boolean NOT NULL DEFAULT false` | D3 flag |

No new table, index, backfill or CHECK. `uploaded_at`, `csv_filename` and `csv_row_count` keep their names and now describe the latest upload. "Loaded through" is derived (latest in-period `posting_date`), not stored. `schema.ts` and the migration change together, or `drizzle-kit push --force` reverts the migration.

**R2. Deploy window: one release, no expand/contract split.**
- DROP NOT NULL is a catalog-only change. While the previous build still serves, only old code can write, and it requires both balances, so it never reads a NULL. A failed `next build` leaves old code on a relaxed schema, which is harmless. New columns are ignored by old selects and defaulted by old inserts.
- The only exposure is a rollback after blank balances exist. Old code computes `null` as `0`: it shows "$0.00", and its close route would close a blank session that has no in-period rows (or matched rows netting to zero).
- Handling: a release note and Phase 6 line, "fill every blank balance before rolling back past this release". No CHECK constraint (this schema has none, DECISION-041) and no sentinel values.

**R3. Locking.**
- One order: (1) the session row, `FOR UPDATE`, first statement, no joins; (2) `ledger_transactions` rows, ascending id, `FOR UPDATE`; (3) bank-line and match writes.
- Every writer takes it and re-checks "open" (or "closed" for reopen) and the reopened `ledger.manage` rule on the locked row: upload, balance save, row removal, match, unmatch, create-from-bank-line, close, reopen, discard. Discard must lock before it counts (its audit counts are read unlocked today).
- Every read inside the transaction uses `tx`, never `db` (a second pool connection gives stale reads and can exhaust the pool). Parse the file before opening the transaction.
- Close: read the matched ids, lock those transactions, then read matches and transaction values again in a later statement and evaluate that second read. A committed delete cascades its match row away, so the first read can be stale. Reopen locks its rows in id order the same way.
- Match: move the exact-sum and `reconciled` checks onto the locked rows (today only account and status are re-read).
- Move, delete, edit, correct, split, void, sweep and the reconcile toggle: **no change**. None takes a session lock, and none may be added. I read each path: match inserts and `reconciled_session_id` writes (the only statements that lock a session row through a foreign key) happen only inside session routes; a transaction delete locks the transaction and then cascades into match rows, while unmatch, removal and discard delete match rows without then locking any transaction. No cycle there.
- One possible deadlock remains: transaction DELETE of a transfer pair (target, then group) and PATCH `?both` (target, then partner) are not in id order, so they can cycle with close or reopen when both legs sit in the same session. Close's bulk update can already do this today. Postgres aborts one side with nothing partial written. Map `40P01` to 409 "try again" in the session writes; accept that the ledger route may instead be the one aborted.

**R4. D8: re-checking at Close is the right place.** Do not widen the edit-route guards here. "Row equals the signed sum of its entries" is a property of the reconciliation, Close is where it becomes durable, and a refusal on the edit routes would add a new lock class beside DECISION-099/106 with its own UI copy (B-242). DELETE is safe against a concurrent Close (it locks, then reads `reconciled_session_id`). PATCH and split read unlocked and write by id, so one that reads before a Close commits can still change a just-reconciled row. That window exists today and this feature does not widen it: add it to the B-242 text.

**R5. Layering.**

| File | Holds |
|------|-------|
| `src/lib/reconciliation-upload.ts` (new, pure) | Whole-file parse (header, rows, pending rows, header-only file) and the merge planner: stored rows + parsed rows in, inserts / flag ids / unflag ids / bank balance / warnings / needs-confirm out. **Yes, a pure unit-tested planner.** |
| `src/lib/reconciliation-close.ts` (new, pure) | `closeBlockers()` and the per-row "entries no longer add up" predicate. One list used by the page (button reason), the detail GET and the close route |
| `src/lib/reconciliation.ts` | `computeTieOut` accepts `number \| null` and returns `deltaCents: null`, `balanced: false`. No `?? 0` anywhere; let `tsc` find the call sites |
| `src/lib/reconciliation-queries.ts` | Reads, with an optional executor argument |
| `src/lib/reconciliation-writes.ts` (new, server-only) | The lock helper and each transactional write, returning a discriminated outcome |
| Routes | `auth()`, `hasFeature()`, `isUuid` on every id, body validation, outcome to HTTP. New: `PATCH sessions/[sessionId]` (balances), `DELETE sessions/[sessionId]/bank-lines/[lineId]` |
| Client | Page stays a Server Component. Balances form and Remove control are client components in `src/components/admin/ledger/` |

Planner rules that are invariants, not style:
- Identity is `bankLineDedupeKey(row, 0)` computed from the stored columns, not by splitting the stored key. A new row takes the lowest unused occurrence index.
- Drop `onConflictDoNothing` on the merge insert. Under the lock a conflict can only be a planner bug, and silently dropping a money row is worse than a 500.
- Existing rows are never deleted, re-inserted or rewritten by an upload; only the flag changes.
- Wrong-account confirm: 409 with a code, and the client re-posts the same `File` with a confirm field. Nothing is staged on the server.

**R6. Audit: `recordLedgerAuditNote()`, not `recordLedgerAudit()`.** `recordLedgerAudit()` is typed to the board-visible "Recent corrections" actions and would need payload types and reader cases. Add `reconciliation_line_removed` and `reconciliation_balances_changed` to `AUDIT_NOTE_ACTIONS` (its test pins the list), write in the same transaction, both targets null, ids, date, amount and before/after cents only, no description or file name. The removed-row note includes the transaction ids it unmatched.

**R7. Rules heavier than the request needs (proposed reductions; tech-lead records the ones taken).**
1. D2: one mechanism, not two. When the prior month's closing is known and this opening is blank **or** different, show one notice with "Use $Y". Creation-form prefill stays; drop the separate offer inside the balances form.
2. D5 / AC13: drop the separate "closing differs from the bank file" warning. The tie-out already refuses a typo. Instead the balance-check line states the bank's figure and its date, so the treasurer can compare by eye.
3. D3: drop the "file starts after the latest loaded date" warning; D5 says the balance check catches it.
4. D3: state one rule for an older file (latest date earlier than loaded-through): it adds its new rows, changes no flags and does not replace the stored bank balance. The two D3 bullets differ slightly on this.

Kept: the wrong-account confirm (a wrong file now costs row-by-row removal; if Phase 3 cannot confirm the Chase file-name pattern, ship the content-overlap test alone), D7, and `ledger.manage` on a reopened month.

**R8. Step 2: nothing blocks it.** Row ids are stable and rows accumulate unmatched. Suggestions can be computed at page load with no storage. Keep the match write in one function so "accept suggestion" reuses it, and exclude flagged rows from suggestions.

### What I did

- Read the session, detail/discard, upload, close, match, unmatch, create and reopen routes; the query and pure libraries; the schema, migration 0059, migration runner and build script; the session page; the lock statements in the edit, delete, split, reconcile, move, correct, void, sweep and closeout paths; the audit writers.
- No code, no database connection, no server touched.

### Outputs

- This section and the status row. No other file.
- Proposed DECISION-135 addition (append to the Phase 1 draft; tech-lead files): "Every reconciliation write locks the session row first, then ledger transaction rows in ascending id; ledger edit routes never lock a session. Match integrity is re-checked at Close, not enforced on the edit routes. Balances are nullable with no sentinel and no CHECK; rolling back past this release requires all balances filled."

### Open questions / handoff notes

- **tech-lead:** pick the R7 reductions. Say how the bank balance is taken from file order, skipping pending rows. D7 uses the upload date as a stand-in for the download date; re-uploading an old file after month end satisfies it, which I accept.
- **Implementer:** test CSVs must be synthetic. Never commit a real Chase download (descriptions name people; public repo).
- **Implementer:** `fund-name-literal-scan.test.ts` fails on a capital-A "Activity" in `components/admin/ledger`. `reconciliation-discard.test.ts` mocks `tx` without `.for` and will need it.
- **qa:** the lock cannot be proved with mocks. Run live: two simultaneous uploads, two creates from one row, upload against Close, and deleting one entry of a batch match before Close.

---

# Phase 3 — Technical Design (tech-lead)

## Phase 3 — Technical Design — 2026-12-25

**Owner:** tech-lead
**Status:** complete

### Rulings that differ from Phase 1/2 (read first)

All four R7 reductions are adopted (orchestrator ruling).

| # | Rule changed | Now |
|---|--------------|-----|
| 1 | D2 had a creation prefill, a "filled in, not saved" offer and a mismatch notice | Creation prefill stays. One notice on the session page when the prior month's closing is known and this opening is blank **or** different. **"Use $Y" saves at once.** Closed sessions show the notice without a button. |
| 2 | D5 / AC13 warned when the entered closing differed from the bank file | Dropped. The balance-check line states the bank's figure and date. |
| 3 | D3 warned about a partial export that starts late | Dropped. The balance check reports the difference. |
| 4 | D3 described an older file two ways | One rule: if the file's latest posted date is earlier than the latest in-period date already stored, it adds new rows, changes no flags and leaves the stored bank balance alone. |
| 5 | D3 wrong-account file-name pattern was an assumption | Confirmed: the club's exports are `Chase<4 digits>_Activity_<date>.CSV` (`docs/work-log/2026-07-21-ledger-reconciliation-sessions.md`, live upload). **Both** tests ship. |
| 6 | Pending = blank Balance "newer than every row with a balance" | Same rule, decided by **position**: the file is normalised to newest-first and the unbroken run of blank-Balance rows at the newest end is pending. This also covers a same-day pending row. If no row in the file has a balance, nothing is pending. |
| 7 | Match route: not-posted and wrong-account were 400 before the lock and 409 under it | One check under the lock, **409** with the existing B-105 codes. |
| 8 | Close stopped at the first failure | Evaluates everything and returns all blockers: 400 `close_blocked` with `blockers[]`. The old `unmatchedBankLineIds` / `deltaCents` fields are gone. |
| 9 | D11 "balance change on a reopened session needs `ledger.manage`" | **Any** balance write on a reopened session needs it, including filling a blank. |
| 10 | D8 "entries no longer add up" | Judged on in-period rows. The posted and same-account checks still cover every match, as today. |

**Adjusted acceptance criteria** (Phase 6 reads these in place of the originals):

- **AC4:** the notice also appears when the opening is blank; a closed session shows it with no button.
- **AC9:** adds "a file that ends before what is already loaded flags and unflags nothing".
- **AC13:** the page shows "Bank activity loaded through <date>" and one of the three balance-check states, naming the bank's figure and date. There is **no** separate closing-differs warning.

All other criteria stand.

### Summary

One open month takes any number of Chase downloads. Each upload only adds rows and sets or clears a "Not in the latest download" flag. Balances may be blank until the statement arrives. Every reconciliation write locks the session row first. Close checks one shared list of conditions inside the transaction that reconciles. No new permission, dependency or directory. Two new pure modules, one new server module, one new route, two new small components. See DECISION-135.

### Permissions

No new key, no role change. `ledger.view` reads; `ledger.record` creates, uploads, saves balances, removes, matches, unmatches, creates and closes; `ledger.manage` additionally for balance writes and removal on a session with `reopenedAt` set, and for Reopen.

### What I did

- Read the reconciliation routes, pure and query libraries, pages, components, guide section, schema, migration 0059, audit-note writer and the existing tests.
- Wrote the design below; filed DECISION-135 (Proposed) and B-241 to B-246; amended B-116 and B-225. No code, no database connection, no server touched.

#### Data model

`drizzle/migrations/0119_ledger_reconciliation_month_long.sql` (re-derive the number at Phase 4 start). Every statement is idempotent; `DROP NOT NULL` on a nullable column is a no-op.

```sql
-- Month-long reconciliation (DECISION-135): balances may be blank while a
-- session is open; repeat uploads flag rows instead of deleting them.
ALTER TABLE ledger_reconciliation_sessions ALTER COLUMN opening_balance_cents DROP NOT NULL;
ALTER TABLE ledger_reconciliation_sessions ALTER COLUMN closing_balance_cents DROP NOT NULL;
ALTER TABLE ledger_reconciliation_sessions ADD COLUMN IF NOT EXISTS bank_balance_cents integer;
ALTER TABLE ledger_reconciliation_sessions ADD COLUMN IF NOT EXISTS bank_balance_date date;
ALTER TABLE ledger_bank_lines ADD COLUMN IF NOT EXISTS not_in_latest boolean NOT NULL DEFAULT false;
```

`src/lib/db/schema.ts`, in the same step:

```ts
// ledgerReconciliationSessions
openingBalanceCents: integer("opening_balance_cents"),          // drop .notNull()
closingBalanceCents: integer("closing_balance_cents"),          // drop .notNull()
bankBalanceCents: integer("bank_balance_cents"),                // Chase Balance after the newest in-period row
bankBalanceDate: date("bank_balance_date"),
// ledgerBankLines
notInLatest: boolean("not_in_latest").notNull().default(false),
```

Update the column comments: `uploadedAt`, `csvFilename` and `csvRowCount` now describe the **latest** upload. No index, backfill or CHECK.

#### Pure functions

All client-safe. **Carrier** for request/response types and the codes the UI branches on: `src/lib/reconciliation.ts`.

`src/lib/reconciliation.ts` (changes and additions):

```ts
export function parseSignedDollarsToCents(raw: string): number | null;   // now exported
export function parseChaseDate(raw: string): string | null;              // now exported

export function computeTieOut(p: {
  openingBalanceCents: number | null; closingBalanceCents: number | null;
  matchedLineAmountsCents: number[]; unmatchedInPeriodCount?: number;
}): TieOutResult;  // deltaCents: number | null; balanced false when either balance is null. Never ?? 0.

export function formatBankDollars(cents: number): string;                // "-$45.00"

export function parseBalanceInput(raw: string):
  { ok: true; cents: number | null } | { ok: false };  // blank -> null; "0" -> 0; non-numeric or past int4 -> not ok

export function defaultSessionPeriod(latestPeriodEnd: string | null, today: string):
  { start: string; end: string };
  // no session: the month before today's. Otherwise the month after latestPeriodEnd,
  // never later than today's month. `today` is easternDateString(new Date()).

export function openingSuggestion(
  accountSessions: { statementPeriodStart: string; statementPeriodEnd: string; closingBalanceCents: number | null }[],
  periodStart: string,
): { cents: number; priorPeriodStart: string } | null;
  // the session ending the day before periodStart, only when its closing is entered

export function loadedThroughDate(
  lines: { postingDate: string; inStatementPeriod: boolean }[]): string | null;

export type BankBalanceCheck =
  | { state: "matches"; date: string; bankCents: number }
  | { state: "differs"; date: string; bankCents: number; differenceCents: number }  // bank minus rows
  | { state: "cannot_check"; reason: "no_opening" | "no_bank_balance" };
export function checkBankBalance(i: {
  openingBalanceCents: number | null; bankBalanceCents: number | null; bankBalanceDate: string | null;
  lines: { postingDate: string; amountCents: number; inStatementPeriod: boolean }[];
}): BankBalanceCheck;  // opening + in-period rows dated <= bankBalanceDate

export function isRemovableLine(l: { notInLatest: boolean; inStatementPeriod: boolean; matched: boolean }): boolean;
  // notInLatest || (inStatementPeriod && !matched). Used by the grid and by removeBankLine.

// classifyOutOfPeriodLines gains a third argument and one kind:
export type OutOfPeriodStatus = /* existing three */ | { kind: "belongs_to"; monthStart: string };
export function classifyOutOfPeriodLines(outOfPeriod, inPeriodElsewhere, closedPeriods: PeriodRange[]);
  // no copy elsewhere: date inside a closed period -> in_no_period, else belongs_to
```

`src/lib/reconciliation-upload.ts` (new):

```ts
export function parseChaseCsv(text: string):
  | { ok: true; rows: ParsedChaseRow[] /* posted only, newest first */; pendingCount: number }
  | { ok: false; error: string };
```

Order of work: split, drop blank lines, validate the header (existing errors). Read each row's date and Balance cells only. If the first readable date is earlier than the last, reverse. The leading run of blank-Balance rows is pending (0 if no row has a balance); they are counted and **never parsed**, so a blank amount or date there cannot abort the file. Every other row goes through `parseChaseCsvRow` with its original row number; the first failure aborts. Header only gives `rows: []`.

```ts
export type UploadPlan = {
  inserts: (ParsedChaseRow & { inStatementPeriod: boolean; dedupeKey: string })[];
  flagIds: string[];    // false -> true
  unflagIds: string[];  // true -> false
  bankBalance: { cents: number; date: string } | null;  // null = leave stored values
  olderFile: boolean;
  noneInPeriod: boolean;            // the file has rows, none inside the period
  alreadyLoaded: number;            // rows.length - inserts.length
  flaggedCount: number;             // rows flagged once the plan is applied
  loadedThrough: string | null;     // after the plan
};
export function planUpload(i: {
  stored: Pick<BankLineWithMatch, "id" | "postingDate" | "description" | "amountCents" |
    "checkOrSlipNumber" | "dedupeKey" | "inStatementPeriod" | "notInLatest" | "matchedTransactionIds">[];
  rows: ParsedChaseRow[];
  periodStart: string; periodEnd: string;
}): UploadPlan;
```

Planner rules (invariants):

1. Identity is `bankLineDedupeKey(line, 0)` computed from the stored columns, never by splitting the stored key.
2. Per identity, if the file holds more than the store, insert the difference, taking the file's newest first. Each gets the lowest occurrence index whose key is unused among stored and planned keys.
3. Flags are judged only when the file is not older, the stored row is in period, and its date lies within the file's earliest to latest posted date. Missing = stored minus file (floor 0). Flag that many, unmatched first, then by `dedupeKey` descending; unflag the rest of the identity.
4. Nothing is deleted or rewritten. Out-of-period rows are never flagged.
5. `bankBalance` is the balance and date of the first in-period row in newest-first order; null if the file is older, has no in-period row, or that row has no balance.

```ts
export function suspectWrongAccount(i: { filename: string; accountLast4: string | null;
  rows: ParsedChaseRow[]; stored: /* as planUpload */ }): "account_digits" | "no_overlap" | null;
```

`account_digits`: the name matches `/^chase(\d{4})_activity/i`, `accountLast4` is four digits and they differ. `no_overlap`: stored in-period rows exist within the file's date range and none of their identities appears in the file.

`src/lib/reconciliation-close.ts` (new). The one list used by the page, the detail GET and the close write.

```ts
// CloseBlocker is declared in reconciliation.ts (carrier)
export type CloseBlocker =
  | { code: "balance_missing"; missing: ("opening" | "closing")[] }
  | { code: "upload_not_after_period_end"; periodEnd: string }
  | { code: "unmatched_lines"; bankLineIds: string[] }
  | { code: "entries_mismatch"; bankLineIds: string[] }
  | { code: "transaction_not_posted"; transactionIds: string[] }
  | { code: "transaction_account_mismatch"; transactionIds: string[] }
  | { code: "out_of_balance"; deltaCents: number };

export type CloseLine = { id: string; amountCents: number; inStatementPeriod: boolean };
export type CloseMatch = { bankLineId: string; id: string /* transaction */; flow: string;
  amountCents: number; status: string; bankAccountId: string | null };

export function linesWithEntriesMismatch(lines: CloseLine[], matches: CloseMatch[]): string[];
export function closeBlockers(i: {
  session: { bankAccountId: string; statementPeriodEnd: string; openingBalanceCents: number | null;
             closingBalanceCents: number | null; uploadedAt: Date | null };
  lines: CloseLine[]; matches: CloseMatch[];
}): CloseBlocker[];  // returned in the order of the union above
export function closeBlockerMessage(b: CloseBlocker): string;
```

`upload_not_after_period_end` when `uploadedAt` is null or `easternDateString(uploadedAt) <= statementPeriodEnd`. `out_of_balance` only when both balances are entered. Flags never block.

`src/lib/reconciliation-outstanding.ts`: `period.closingBalanceCents: number | null`; `adjustedBankBalanceCents: number | null`.

`src/lib/reconciliation-queries.ts` (signatures the other work compiles against):

- `getBankLinesForSession(sessionId, executor = db)`: also orders by `createdAt`, `id` within a date.
- `getMatchedTransactionsForSession(sessionId, executor = db)`: `MatchedTransactionRow` gains `status` and `bankAccountId`.
- `getLaterClosedSessionForAccount(bankAccountId, periodEnd, executor = db)`.
- `ReconciliationSessionListRow`: balances `number | null`, adds `loadedThrough: string | null` (one grouped `max(posting_date)` query over in-period rows of the listed sessions; no N+1).
- `CreateReconciliationSessionInput`: balances `number | null`.
- `getOutOfPeriodStatuses`: same signature; also reads the account's closed periods and passes them on.
- `discardOpenSession`: first statement in its transaction becomes the session `FOR UPDATE`. Everything else unchanged, including the status pin inside the DELETE.

#### Transactional writes: `src/lib/reconciliation-writes.ts` (new, server only)

```ts
lockSession(tx, sessionId)  // select from sessions only, no joins, .for("update"); null if absent
runSessionWrite(fn)         // db.transaction(fn); Postgres 40P01 -> { outcome: "try_again" }
```

**Lock order, everywhere:** (1) the session row `FOR UPDATE`, first statement; (2) `ledger_transactions` rows, ascending id, `FOR UPDATE`; (3) bank-line and match writes. Status and the reopened rule are read from the locked row. Every read inside uses `tx`. Files are parsed before the transaction opens. No ledger edit route takes a session lock.

All functions can also return `not_found`, `not_open` (`not_closed` for reopen) and `try_again`.

| Function | Steps after the lock | Extra outcomes |
|----------|----------------------|----------------|
| `applyUpload({sessionId, rows, pendingCount, filename, confirmAccount})` | read account last4 and stored lines; `suspectWrongAccount` (unconfirmed: return, write nothing); `planUpload`; plain insert (**no** `onConflictDoNothing`); two flag updates; set `uploadedAt`, `csvFilename` (255 max), `csvRowCount`, bank balance if planned | `applied`, `wrong_account` |
| `saveBalances({sessionId, actorUserId, canManage, patch})` | reopened and not manage: stop; write only differing keys; if a key that **had** a value changes (or is cleared), one audit note in the same transaction | `saved`, `manage_required` |
| `removeBankLine({sessionId, lineId, actorUserId, canManage})` | reopened rule; read the line (with session id) and its matches; `isRemovableLine`; delete matches, then line; one audit note | `removed`, `manage_required`, `line_not_found`, `line_matched`, `line_other_month` |
| `matchBankLine({sessionId, bankLineId, transactionIds, actorUserId})` | line; lock transactions; then, on the locked values: line unmatched, all found, posted, same account, not reconciled, matched nowhere, exact signed sum; insert. 23505 maps to `transaction_matched_elsewhere` | `matched`, `line_not_found`, `out_of_period`, `already_matched`, `transactions_missing`, `transaction_not_posted`, `transaction_account_mismatch`, `transaction_reconciled`, `transaction_matched_elsewhere`, `sum_mismatch` |
| `unmatch({sessionId, matchId})` | delete by id and session id, `returning` | `unmatched`, `match_not_found` |
| `createFromBankLine({sessionId, bankLineId, actorUserId, values})` | line; in period; unmatched; amount not 0; insert the posted transaction (date, amount, account and entity from the locked line and session) and the match | `created`, `line_not_found`, `out_of_period`, `already_matched`, `zero_amount` |
| `closeSession({sessionId, actorUserId})` | read matched transaction ids; lock those rows ascending; **then** read lines and matches again; `closeBlockers` on that second read; if empty, reconcile matched rows and close | `closed`, `blocked` |
| `reopenSession({sessionId, actorUserId})` | later-closed check on `tx`; lock rows with `reconciled_session_id = sessionId` ascending; revert them; set open | `reopened`, `later_month_closed` |

Audit: `recordLedgerAuditNote()`, adding `reconciliation_line_removed` and `reconciliation_balances_changed` to `AUDIT_NOTE_ACTIONS`. Removed row: `before = { sessionId, bankAccountId, postingDate, amountCents, flagged, transactionIds }`, `after = null`. Balances: `before`/`after` hold `{ sessionId }` plus only the changed cents. `details` is one plain sentence with dates and amounts. No description, no file name.

Delete the now-unused query helpers (`markSessionUploaded`, `insertBankLines`, `insertMatch`, `deleteMatch`, `getMatchById`, `getTransactionsByIds`, `getMatchesForTransactionIds`, `getMatchedTransactionIdsForSession`) after checking with `grep`.

#### API contract

Base: `/api/admin/ledger/reconciliation/sessions`. Every route: 401 `{error:"Unauthorized"}`, 403 `{error:"Forbidden"}`, 404 `{error:"Session not found"}` for a non-UUID or unknown session id, 500 as today. Every error body is `{ error: string; code?: ReconErrorCode }`; `error` is a sentence the UI can show.

```ts
export type ReconErrorCode =
  | "session_not_open" | "session_not_closed" | "manage_required" | "try_again"
  | "invalid_balance" | "wrong_account_suspected" | "line_not_found" | "line_matched"
  | "line_other_month" | "out_of_period" | "already_matched" | "transaction_matched_elsewhere"
  | "transaction_reconciled" | "transaction_not_posted" | "transaction_account_mismatch"
  | "sum_mismatch" | "close_blocked" | "later_month_closed" | "possible_duplicate";

export type CreateSessionBody = { bankAccountId: string; statementPeriodStart: string; statementPeriodEnd: string;
  openingBalanceCents: number | null; closingBalanceCents: number | null };
export type SaveBalancesBody = { openingBalanceCents?: number | null; closingBalanceCents?: number | null };
export type SaveBalancesResponse = { sessionId: string; openingBalanceCents: number | null; closingBalanceCents: number | null };
export type UploadResponse = { sessionId: string; rowsInFile: number; added: number; alreadyLoaded: number;
  markedNotInFile: number /* rows marked after this upload */; pendingNotLoaded: number; olderFile: boolean; noneInPeriod: boolean;
  loadedThrough: string | null };
export type WrongAccountBody = { error: string; code: "wrong_account_suspected"; reason: "account_digits" | "no_overlap" };
export type RemoveLineResponse = { removed: true; unmatchedCount: number };
export type CloseBlockedBody = { error: string; code: "close_blocked"; blockers: CloseBlocker[] };
```

Common 409s on every write: `session_not_open` ("This session is closed. Reload the page.") and `try_again` ("Someone else was changing these records. Try again.").

| Route | Gate | Success | Errors beyond the common ones |
|-------|------|---------|-------------------------------|
| `POST /` | record | 201, as today (balances may be null) | 400 `invalid_balance` (a string, fraction or past int4; a missing key counts as null); existing 400/404/409 overlap |
| `GET /[id]` | view | 200, as today plus `closeBlockers`; `tieOut.deltaCents` may be null | none |
| `PATCH /[id]` **new** | record, plus manage if reopened | 200 `SaveBalancesResponse`; absent key = unchanged; null = clear | 400 `invalid_balance` (also when neither key is sent); 403 `manage_required` |
| `DELETE /[id]` (discard) | unchanged | unchanged | unchanged |
| `POST /[id]/upload` | record | 201 `UploadResponse`. Multipart `file`, optional `confirmAccount="true"` | 400 parse errors (existing text); 409 `WrongAccountBody`; 413. The "already has an uploaded statement" 409 is removed |
| `DELETE /[id]/bank-lines/[lineId]` **new** | record, plus manage if reopened | 200 `RemoveLineResponse` | 403 `manage_required`; 404 `line_not_found` (also a non-UUID or another session's row) "That row is no longer here. Reload the page."; 409 `line_matched` "Unmatch this row before removing it.", `line_other_month` "Rows from other months can't be removed here." |
| `POST /[id]/match` | record | 201, unchanged | 400 malformed body or non-UUID transaction id; 400 `sum_mismatch` with `selectedSumCents`, `bankLineAmountCents`, `deltaCents`; 404 `line_not_found`, missing transactions (`missingTransactionIds`); 409 `out_of_period`, `already_matched`, `transaction_matched_elsewhere`, `transaction_reconciled`, `transaction_not_posted`, `transaction_account_mismatch` (ids in `invalidTransactionIds`) |
| `DELETE /[id]/match/[matchId]` | record | 200 `{deleted:true}` | 404 match not found (or non-UUID) |
| `POST /[id]/create-from-bank-line` | record | 201, unchanged | as today plus 404 `line_not_found`, 409 `already_matched` under the lock. GET unchanged |
| `POST /[id]/close` | record | 200 `{sessionId, status:"closed", clearedCount}` | 400 `CloseBlockedBody` (`error` = first blocker's message); 409 `session_not_open` "This session is already closed" |
| `POST /[id]/reopen` | manage | 200, unchanged | 409 `session_not_closed`, `later_month_closed` (with `blockingSessionId`, existing message) |

Routes do auth, `isUuid`, body shape and outcome-to-status. The create route keeps its fund, category and duplicate checks (and its early session/line reads, which they need); the lock-held repeat is the authority.

#### Component and page plan, with exact wording

Server Component pages stay server components. `formatDollars` for balances must take `number`; a blank is never formatted.

**List page** `reconciliation/page.tsx`: fetch all sessions once, filter by tab in JS, pass the unfiltered rows to the new-session form.

**Session list:** blank balance shows `—`. Beside the status badge, in gray: never uploaded "no bank activity yet"; open and uploaded "loaded through Mar 11, 2001" (or "no rows in this month yet"); open with a blank closing adds "awaiting statement".

**New-session form:** default period from `defaultSessionPeriod` for the chosen account; opening prefilled from `openingSuggestion` until the user types in it. Balance inputs become `type="text"` with no `required` and no `inputMode` (a number input turns "abc" into blank; an iPhone decimal pad has no minus sign).

- Description: "Pick the account and month. You can leave the balances blank and enter them when the statement arrives. You'll upload the bank activity on the next screen."
- Labels: "Opening balance ($)", "Closing balance ($)". Hint under closing: "Enter when the statement arrives."
- Error: "Enter a number like 1234.56, or leave it blank."

**Session page**, top to bottom: header, `ReconciliationBankStatus` (new), upload card, `ReconciliationBalancesForm` (new), tie-out, grid, outstanding.

*Bank status* (`reconciliation-bank-status.tsx`, no `'use client'`). Upload date = `formatCalendarDate(easternDateString(uploadedAt))`.

| Case | Text |
|------|------|
| uploaded, rows in period | "Bank activity loaded through March 9, 2001 (uploaded March 10, 2001)." |
| uploaded, none in period | "No bank activity for this month yet (uploaded March 10, 2001)." |
| never uploaded, open, can record | "Upload your first download to start matching." |
| never uploaded, otherwise | "No bank activity loaded yet." |
| check matches | "Matches the bank's balance through Mar 9: $1,085.00." |
| check differs | "The rows here differ from the bank's balance by $25.00. The bank shows $1,130.00 at Mar 11. A row may be missing or listed twice." |
| no opening | "Enter the opening balance to check these rows against the bank." |
| no bank balance | "The latest download has no bank balance to check against." |

(Use `formatBankDollars`; no thousands separators, matching the rest of the page. No check line before the first upload.)

*Upload card* (shown for every open session when the user can record):

- Title "Upload latest activity". Text: "In Chase, download this account's activity as a CSV and choose that file here. Upload as often as you like; only new rows are added." Never "one upload per session".
- Result, shown under the input and as a toast; export it as a pure `uploadResultText(r, periodLabel)`:
  - "No transactions in this file." when `rowsInFile` and `pendingNotLoaded` are 0.
  - "3 new rows added, 12 already loaded."
  - "No new rows. Loaded through Mar 9." when `added` is 0.
  - then, when they apply: "1 row is marked Not in the latest download." / "2 rows are marked Not in the latest download." (the count is every row still marked after this upload) ; "2 pending rows were not loaded. They load once the bank posts them." ; "This file ends before what is already loaded, so no rows were marked." ; "None of the rows in this file are dated in March 2001."
- Wrong account (`ConfirmDialog`, destructive; the client re-posts the same `File` with `confirmAccount`): title "This file looks like a different account"; confirm "Load it anyway".
  - digits: "The file name is for a different account than {account} (…{last4}). Load it only if you are sure this is the right file."
  - no overlap: "None of the rows already loaded for these dates are in this file. It may be for a different account than {account}. Load it only if you are sure this is the right file."

*Balances* (`reconciliation-balances-form.tsx`, client).

- Notice (any viewer, when a suggestion exists and differs from the stored opening): blank "February closed at $1000.00." ; different "Opening $900.00 does not match February's closing $1000.00." Button "Use $1000.00" (open, can edit).
- Form (open and can record): heading "Statement balances", "Opening balance ($)", "Closing balance ($)", hint "Enter when the statement arrives.", button "Save balances". Send only the fields the user changed. Toast "Balances saved."
- Reopened session without manage: fields disabled, "Only a ledger manager can change balances on a month that was reopened."

*Tie-out* (`reconciliation-tie-out-summary.tsx`): new prop `blockers`. Blank balance shows "Not entered"; delta shows `—` in gray. Sentence when a balance is missing: closing blank "Enter the closing balance when the statement arrives."; only opening blank "Enter the opening balance to check the totals." Otherwise the existing balanced / does-not-balance sentences. The Close button is disabled whenever `blockers` is non-empty, with no `title`; above it, visible text "Before you can close:" and one bullet per blocker.

| Blocker | `closeBlockerMessage` |
|---------|----------------------|
| balance_missing | "Enter the statement closing balance." / "Enter the statement opening balance." / "Enter the statement opening and closing balances." |
| upload_not_after_period_end | "Upload a download made after March 31, 2001, so nothing from the end of the month is missed." |
| unmatched_lines | "1 bank row is still unmatched." / "3 bank rows are still unmatched." |
| entries_mismatch | "1 matched row no longer adds up. Unmatch it and match again." / "2 matched rows no longer add up. Unmatch them and match again." |
| transaction_not_posted | "A matched ledger entry is no longer posted. Unmatch it before closing." |
| transaction_account_mismatch | "A matched ledger entry is now on a different bank account. Unmatch it before closing." |
| out_of_balance | "Does not balance: off by $12.00." |

*Grid* (`reconciliation-matching-grid.tsx`): new props `canRemove` (`isOpen && canRecord && (!reopenedAt || canManage)`) and `mismatchLineIds`.

- Flagged row: amber badge "Not in the latest download" beside its matched/unmatched status. Match and Create stay.
- Mismatch row: red text "Entries no longer add up to this row; unmatch and match again".
- "Remove" button when `canRemove && isRemovableLine(...)`. `ConfirmDialog`, destructive, title "Remove this bank row?", confirm "Remove row", body from an exported `removeRowDescription()`: "This deletes the Mar 8 row for $25.00 from this session. [Its 1 matched ledger entry goes back to unmatched. | Its 3 matched ledger entries go back to unmatched.] No ledger entry is changed or deleted. If the bank reworded or re-dated this item, match the existing entry to the new row; do not create a second entry. If the row is real, uploading a file that has it brings it back."
- Toasts: "Row removed." / "Row removed. 1 ledger entry is unmatched again." Any failure: show `error`, `router.refresh()`.
- Out-of-period: `belongs_to` renders a gray badge "Belongs to April 2001". Red "Not in any reconciled month" stays for `in_no_period`. Section note becomes: "Your bank files include rows from other months. They aren't part of this statement, don't count toward its totals, and can't be matched here. Each row shows where it belongs. \"Not in any reconciled month\" means the month it is dated in is already closed (often a late, back-dated bank posting): check it against that month's bank statement."
- Empty state: "No bank rows yet. Upload your first download above."

*Outstanding panel:* closing blank replaces the four-line calculation with "Enter the statement closing balance to see the balance the books should show." On an open session with rows, add: "Bank activity is loaded through March 9, 2001. Entries newer than that will look outstanding."

*Match picker and create dialog:* on 409 show `data.error` (today the picker replaces every 409 with "just matched elsewhere"). On `line_not_found` or `session_not_open`, close the dialog and `router.refresh()`.

*Guide* (`guide/reconciliation-section.tsx`). Replace steps 1, 2 and 5 and add:

1. "**Start the month.** Pick the bank account and month. You can leave both balances blank until the statement arrives."
2. "**Upload, as often as you like.** Download the account's activity from Chase and upload it. Only new rows are added, and matches you have made stay. Pending items are not loaded until the bank posts them."
3. "**Rows the bank changed.** If a row is marked Not in the latest download, the bank has usually reworded or re-dated it and the new version is in the list. Use Remove on the old row, then match your entry to the new one. Removing a row never changes your ledger."
4. "**Check as you go.** The page says whether the rows agree with the bank's own running balance. A difference means a row is missing or listed twice."
5. "**Close when the statement arrives.** Upload a download made after the month ended, enter the statement's balances and close. Close needs both balances, every row matched, and totals that agree to the penny. There is no override."

In "Rows from other months", add "**Belongs to** a month (that month is still open or not started)" and reword the red case to "its month is already closed and never had it". `fund-name-literal-scan` rejects a capital-A "Activity" in these files.

#### Edge cases and residuals

Each residual has a Phase 5 live check that records the observed result.

| Residual | Status | Check |
|----------|--------|-------|
| A ledger PATCH or split that reads before Close commits can still change a just-reconciled row (exists today; B-242) | believed, unmeasured | LC5 |
| Matched entries in an open session can still be edited or deleted; Close refuses (`linesWithEntriesMismatch`) | code path; unmeasured live | LC4 |
| Re-uploading an old file after month end satisfies the "download made after the period ended" rule (`uploadedAt` is the upload time) | accepted (architect) | LC6 |
| A file in which **no** row has a balance stores its pending rows (`parseChaseCsv`) | believed, unmeasured that Chase sends the club such a file | LC8 |
| Reopening an earlier month while closing a later one is not serialized (two session locks; B-245) | believed, unmeasured | LC7 |
| Transfer-pair delete or `PATCH ?both` can deadlock with Close/Reopen; the ledger route may be the one aborted (B-246) | believed, unmeasured | LC7 |
| Rolling back past this release with blank balances makes old code read them as 0 | accepted | release note |

Other behaviour to keep:

- A legacy pending row in a reopened month is flagged by the first newer download that covers its date. If the file does not cover it (bank re-dated it past every posted row in the file), unmatch it and Remove it: no dead end.
- A pending row re-dated into the next month shows there as that month's row; the old one is removed here.
- Two identical rows where the bank drops one: one is flagged, unmatched first.
- A header-only file counts as a download, so an idle month can close.

#### Unit tests (one owner each)

**api-developer**

- `reconciliation-upload.test.ts` (new): U1 leading blank-balance rows are counted, not returned; U2 blank balance mid-file is kept; U3 pending row with blank amount or date is skipped; U4 same-day pending above the newest posted row; U5 oldest-first file normalised; U6 no balances at all means none pending; U7 header-only, empty, bad header, bad posted row with its row number; P1 first upload indices; P2 same file twice; P3 N identical stay N, N+1 adds one; P4 lowest free index after a removal; P5 flag then unflag; P6 outside file range and out of period never flagged; P7 older file adds, flags nothing, keeps balance; P8 unmatched flagged before matched; P9 reworded matched legacy pending row: old flagged, new inserted; P10 identity ignores description case; P11 bank balance from file order, null cases; W1 account digits differ, match, renamed file, no last4; W2 no overlap, and nothing in range.
- `reconciliation-close.test.ts` (new): C1 all satisfied; C2 missing balances (0.00 is a value, no `out_of_balance`); C3 upload date null, same Eastern day, next UTC day but same Eastern day, day after; C4 unmatched in period only; C5 batch with an entry gone, flow signs; C6 not posted, wrong account; C7 delta; C8 messages singular and plural.
- `reconciliation.test.ts`: R1 null tie-out; R2 `parseBalanceInput`; R3 `defaultSessionPeriod` (none, January, capped, February); R4 `openingSuggestion` (adjacent, gap, prior blank); R5 `checkBankBalance` states and date cut; R6 `belongs_to` vs `in_no_period` (update existing calls); R7 `isRemovableLine`.
- `reconciliation-outstanding.test.ts`: O1 null closing.
- `reconciliation-writes.test.ts` (new, recording `tx`): T1 every function's first statement is the session `FOR UPDATE`; T2 closed/open refusals write nothing; T3 reopened needs manage for balances and removal; T4 first balance entry unaudited, change and clear audited; T5 remove outcomes, one audit row without description; T6 match locks transactions ascending and checks sum and reconciled on the locked rows, 23505 mapping; T7 close evaluates the second read and updates nothing when blocked; T8 unconfirmed wrong account writes nothing, insert has no conflict clause; T9 40P01 to `try_again`; T10 create on a matched line inserts no transaction.
- `reconciliation-discard.test.ts`: D1 session lock comes first (re-queue the mocked selects). `ledger-audit-notes.test.ts`: A1 pins the two actions.
- Route tests: rewrite `close/route.test.ts` and `match/route.test.ts` as outcome-to-status tables over a mocked writes module; adapt `create-from-bank-line/route.test.ts`; extend `[sessionId]/route.test.ts` (PATCH shape, gate, non-UUID); new `bank-lines/[lineId]/route.test.ts`, `upload/route.test.ts` (parse error before any write, `confirmAccount`, 413), `sessions/route.test.ts` (null kept, 0 kept, string refused).

**ux-developer** (node env, `renderToStaticMarkup` and exported pure helpers)

- X1 `reconciliation-csv-upload.test.tsx`: every `uploadResultText` variant.
- X2 `reconciliation-tie-out-summary.test.tsx`: blank shows "Not entered" and `—`, never "$0.00", "NaN" or "Does not balance"; reasons listed; button disabled.
- X3 `reconciliation-outstanding-panel.test.tsx`: blank closing sentence.
- X4 `reconciliation-session-list.test.tsx`: dashes and the three gray notes.
- X5 `reconciliation-matching-grid.test.tsx`: flag badge, Remove visibility (view-only, reopened without manage, matched unflagged), mismatch text, "Belongs to"; `removeRowDescription`.
- X6 `reconciliation-balances-form.test.tsx`: notice states, no button when closed, only changed keys sent.
- X7 `reconciliation-bank-status.test.tsx`: the eight text cases.

#### E2E scenarios (owner: qa, Phase 5)

`e2e/reconciliation-month.spec.ts` with `e2e/helpers/reconciliation-fixtures.ts`. A throwaway Club bank account "E2E QA Recon Checking" (last4 `0000`), March 2001, book entries with party prefix `E2E RECON`, CSVs built in the helper from invented rows and named `Chase0000_Activity_20010315.CSV`. Delete every fixture row before and after (unreconciled 2001 entries would hold monthly statements). Never a real download.

- **E1 Blank start.** Create in the dialog with both balances blank. "Not entered", Close disabled with reasons, no "$0.00".
- **E2 First upload.** Running balance starts at 1000.00; posted +100.00 (Mar 3), -40.00 (Mar 5, check 101), +25.00 (Mar 8); two pending rows on Mar 10 (-15.00, +60.00). "3 new rows added", "2 pending rows were not loaded". Then save the opening balance 1000.00.
- **E3 Match.** Match two rows to fixture entries; Create transaction from the +25.00 row.
- **E4 Second, overlapping upload.** The -15.00 posts reworded on Mar 10, the +60.00 on Mar 11, and the +25.00 is now reworded on Mar 9. Three added, the Mar 8 row flagged, existing row ids and matches unchanged, balance check differs by $25.00.
- **E5 Remove the flagged row**, confirm; the entry is unmatched; match it to the Mar 9 row. Match or create the rest. Check reads "Matches". Upload the same file again: "No new rows".
- **E6 Balances and close.** Save closing 1130.00; Close; the list shows Closed. A following April session prefills 1130.00, and editing its opening shows the mismatch notice and "Use $1130.00".
- **E7 Reopen.** Change the closing (Close disabled, one audit row), restore it, close again.
- **E8 Reopened month with a pending row.** Fixture inserts a closed session with one matched, in-period row whose `balance_cents` is null. Reopen, upload the posted version reworded: old row flagged, new row unmatched. Remove, match, close. No ledger entry is created or deleted.
- **E9 Guards.** `Chase1111_…` gives the confirm (Cancel changes nothing, "Load it anyway" loads); a current-month session cannot close ("Upload a download made after…"); a closed session refuses upload, PATCH and remove with 409; another session's row id is 404.
- **E10 360px:** upload, balances, reasons and dialogs are usable (B-91 table scroll excluded).

**Phase 5 live checks** (record counts, not just PASS): LC1 two simultaneous uploads of one file, 10 runs, duplicate rows; LC2 two creates from one row, 10 runs, transactions created; LC3 upload and remove against Close, 10 runs, closed sessions with an unmatched in-period row; LC4 delete one entry of a batch match, then Close (refused); LC5 amount PATCH against Close, 20 runs, reconciled rows that no longer sum; LC6 old file after month end, whether Close is allowed; LC7 reopen-earlier against close-later and transfer-pair delete against Close, 10 runs each; LC8 orchestrator, after the first month live, read-only count of balance-less rows created since ship.

#### Implementation order and work split

**Step A, api-developer, alone, first** (includes the database-admin's schema work):

1. `drizzle/migrations/0119_ledger_reconciliation_month_long.sql` (new), `src/lib/db/schema.ts`. Ask the orchestrator for the dev-server restart.
2. `src/lib/reconciliation.ts`, `.test.ts`
3. `src/lib/reconciliation-upload.ts`, `.test.ts` (new)
4. `src/lib/reconciliation-close.ts`, `.test.ts` (new)
5. `src/lib/reconciliation-outstanding.ts`, `.test.ts`
6. `src/lib/reconciliation-queries.ts`, `.test.ts` (signatures above; leave old helpers until Step B)

**Step B, api-developer:**

- `src/lib/reconciliation-writes.ts`, `.test.ts` (new); `src/lib/reconciliation-discard.test.ts`; `src/lib/ledger-audit-notes.ts`, `.test.ts`; dead-helper removal
- Under `src/app/api/admin/ledger/reconciliation/sessions/`: `route.ts`, `route.test.ts` (new test); `[sessionId]/route.ts`, `route.test.ts`; `[sessionId]/upload/route.ts`, `route.test.ts` (new test); `[sessionId]/bank-lines/[lineId]/route.ts`, `route.test.ts` (new); `[sessionId]/match/route.ts`, `route.test.ts`; `[sessionId]/match/[matchId]/route.ts`; `[sessionId]/create-from-bank-line/route.ts`, `route.test.ts`; `[sessionId]/close/route.ts`, `route.test.ts`; `[sessionId]/reopen/route.ts`

**UI slice, ux-developer** (parallel with Step B):

- `src/app/(dashboard)/admin/ledger/reconciliation/page.tsx`, `[sessionId]/page.tsx`
- Under `src/components/admin/ledger/`: `new-reconciliation-session-form.tsx`, `reconciliation-csv-upload.tsx`, `reconciliation-tie-out-summary.tsx`, `reconciliation-outstanding-panel.tsx`, `reconciliation-session-list.tsx`, `reconciliation-matching-grid.tsx`, `reconciliation-match-picker.tsx`, `reconciliation-create-from-bank-line-dialog.tsx`, `reconciliation-bank-status.tsx` (new), `reconciliation-balances-form.tsx` (new), `guide/reconciliation-section.tsx`, and tests X1 to X7

**Parallelism:** not from the start. Step A must land first, because the UI compiles against the nullable row types, the new row fields and the pure functions. After Step A, Step B and the UI slice can run in parallel: no file is in both, the UI imports nothing from `reconciliation-writes.ts`, and it talks to the routes only through the contract above. Between Step A and the end of both, `tsc` is red in files the other side has not finished; report those as concurrent. Typecheck, `pnpm build:only` and e2e are judged on the combined tree.

**qa:** `e2e/reconciliation-month.spec.ts`, `e2e/helpers/reconciliation-fixtures.ts`, live checks. **tech-lead at ship:** release notes, the `CLAUDE.md` Key Features entry, DECISION-135 to Resolved.

#### Release-notes draft (no version number)

"**Reconcile through the month.** Start a month before the statement arrives, upload your Chase download as often as you like, and match as you go. Only new rows are added. Rows the bank reworded are marked so you can remove them. Enter the statement balances when you have them and close. Close now also checks that matched entries still add up and that you uploaded after the month ended."

Operator note: fill every blank balance before rolling back past this release.

### Out of scope

Suggested matches and prefilled categories (step 2); editing a session's period; another bank's parser; adopting a late row into a closed month (B-225); refusing edits at the ledger routes (B-242); the phone sideways scroll (B-91).

### Outputs

- `docs/work-log/2026-12-25-month-long-reconciliation.md` (this section, status row)
- `docs/decisions.md`: DECISION-135 (Proposed); DECISION-036 status line annotated
- `docs/backlog.md`: B-241 to B-246 added; B-116 and B-225 amended

### Open questions / handoff notes

- **Implementer:** `api-developer` (Step A, then Step B) and `ux-developer`, split as above.
- Test CSVs are synthetic only. The repo is public.
- Do not mark B-225 done.
- No question for the user blocks the build.

---

# Phase 4 — Implementation

## Phase 4A — Schema and library (API) — 2026-12-25

**Owner:** api-developer
**Status:** complete (step A only; step B and the UI slice can start)

### Summary

Migration 0119, `schema.ts`, the pure libraries and the query layer are in. All 14 reconciliation test files pass (208 tests; 131 of them in the six `src/lib/reconciliation*` files) and the full unit suite passes (374 files, 6148 tests). `tsc` is red only in later-slice files.

### What I did

- Wrote `drizzle/migrations/0119_ledger_reconciliation_month_long.sql` (0118 was still the latest) and the matching `schema.ts` columns and comments.
- Applied it to the development database only, after confirming the `DATABASE_URL` and `PROD_DATABASE_URL` hosts differ. The runner ran twice, exit 0 both times; the five columns read back with the intended types, nullability and default. No `db:push`, no dev-server restart, nothing committed.
- Extended `reconciliation.ts` (contract carrier), `reconciliation-outstanding.ts`, `reconciliation-queries.ts`; added `reconciliation-upload.ts` and `reconciliation-close.ts`.
- Tests: U1-U7, P1-P11, W1-W2, C1-C8, R1-R7, O1, D1, plus query tests for `loadedThrough`, the new matched-row fields, the executor argument and closed periods. All data invented.

### Deviations from the design

- **D1 is done.** `reconciliation-discard.test.ts` was listed under step B, but the lock it covers is in `queries.ts`, so leaving it would have left the suite red. Step B need not touch it.
- **Extra carrier exports:** `ReconErrorBody` (error, code and the per-code extra fields), `CloseSessionResponse`, `WrongAccountReason`.
- **`checkBankBalance`** reports `no_opening` when both the opening and the bank balance are missing.
- **`parseChaseCsv`** parses posted rows in the file's own order even when it normalises an oldest-first file, so the error names the topmost bad row.
- **`reconciliation-queries.ts` header comment** now points to `reconciliation-writes.ts` (step B creates it).

### Outputs: exported signatures

`src/lib/reconciliation.ts` (client-safe, carrier). Existing exports unchanged unless listed.

```ts
parseSignedDollarsToCents(raw: string): number | null
parseChaseDate(raw: string): string | null
type TieOutParams = { openingBalanceCents: number|null; closingBalanceCents: number|null;
  matchedLineAmountsCents: number[]; unmatchedInPeriodCount?: number }
type TieOutResult = { openingBalanceCents: number|null; matchedTotalCents: number;
  closingBalanceCents: number|null; deltaCents: number|null; balanced: boolean; unmatchedInPeriodCount: number }
computeTieOut(p: TieOutParams): TieOutResult
formatBankDollars(cents: number): string
parseBalanceInput(raw: string): { ok: true; cents: number|null } | { ok: false }
defaultSessionPeriod(latestPeriodEnd: string|null, today: string): { start: string; end: string }
openingSuggestion(accountSessions: { statementPeriodStart: string; statementPeriodEnd: string;
  closingBalanceCents: number|null }[], periodStart: string): { cents: number; priorPeriodStart: string } | null
loadedThroughDate(lines: { postingDate: string; inStatementPeriod: boolean }[]): string | null
type BankBalanceCheck =
  | { state: "matches"; date: string; bankCents: number }
  | { state: "differs"; date: string; bankCents: number; differenceCents: number }
  | { state: "cannot_check"; reason: "no_opening" | "no_bank_balance" }
checkBankBalance(i: { openingBalanceCents: number|null; bankBalanceCents: number|null;
  bankBalanceDate: string|null; lines: { postingDate; amountCents; inStatementPeriod }[] }): BankBalanceCheck
isRemovableLine(l: { notInLatest: boolean; inStatementPeriod: boolean; matched: boolean }): boolean
type OutOfPeriodStatus = reconciled | unmatched_elsewhere | in_no_period | { kind: "belongs_to"; monthStart: string }
classifyOutOfPeriodLines(outOfPeriod, inPeriodElsewhere, closedPeriods: PeriodRange[]): Map<string, OutOfPeriodStatus>
type CloseBlocker =
  | { code: "balance_missing"; missing: ("opening"|"closing")[] }
  | { code: "upload_not_after_period_end"; periodEnd: string }
  | { code: "unmatched_lines"; bankLineIds: string[] }
  | { code: "entries_mismatch"; bankLineIds: string[] }
  | { code: "transaction_not_posted"; transactionIds: string[] }
  | { code: "transaction_account_mismatch"; transactionIds: string[] }
  | { code: "out_of_balance"; deltaCents: number }
type ReconErrorCode   // the 19 codes in the design's API contract
type ReconErrorBody = { error: string; code?: ReconErrorCode; selectedSumCents?; bankLineAmountCents?;
  deltaCents?; missingTransactionIds?; invalidTransactionIds?; blockingSessionId? }
type CreateSessionBody, SaveBalancesBody, SaveBalancesResponse, UploadResponse, RemoveLineResponse,
  CloseSessionResponse, CloseBlockedBody      // as in the design
type WrongAccountReason = "account_digits" | "no_overlap"
type WrongAccountBody = { error: string; code: "wrong_account_suspected"; reason: WrongAccountReason }
```

`src/lib/reconciliation-upload.ts` (pure)

```ts
type ParseChaseCsvResult = { ok: true; rows: ParsedChaseRow[]; pendingCount: number } | { ok: false; error: string }
parseChaseCsv(text: string): ParseChaseCsvResult            // posted rows, newest first
type StoredBankLine = { id; postingDate; description; amountCents; checkOrSlipNumber: string|null;
  dedupeKey; inStatementPeriod; notInLatest; matchedTransactionIds: string[] }   // BankLineWithMatch fits
type PlannedBankLine = ParsedChaseRow & { inStatementPeriod: boolean; dedupeKey: string }
type UploadPlan = { inserts: PlannedBankLine[]; flagIds: string[]; unflagIds: string[];
  bankBalance: { cents: number; date: string } | null; olderFile: boolean; noneInPeriod: boolean;
  alreadyLoaded: number; flaggedCount: number; loadedThrough: string|null }
planUpload(i: { stored: StoredBankLine[]; rows: ParsedChaseRow[]; periodStart: string; periodEnd: string }): UploadPlan
suspectWrongAccount(i: { filename: string; accountLast4: string|null; rows: ParsedChaseRow[];
  stored: StoredBankLine[] }): WrongAccountReason | null
```

`src/lib/reconciliation-close.ts` (pure, client-safe)

```ts
type CloseSessionFacts = { bankAccountId; statementPeriodEnd; openingBalanceCents: number|null;
  closingBalanceCents: number|null; uploadedAt: Date|null }
type CloseLine = { id: string; amountCents: number; inStatementPeriod: boolean }
type CloseMatch = { bankLineId; id /* transaction */; flow; amountCents; status; bankAccountId: string|null }
export type { CloseBlocker }
linesWithEntriesMismatch(lines: CloseLine[], matches: CloseMatch[]): string[]
closeBlockers(i: { session: CloseSessionFacts; lines: CloseLine[]; matches: CloseMatch[] }): CloseBlocker[]
closeBlockerMessage(b: CloseBlocker): string
```

`BankLineWithMatch[]`, `MatchedTransactionRow[]` and `ReconciliationSessionDetail` can be passed to `closeBlockers` as they are.

`src/lib/reconciliation-outstanding.ts`: `summarizeOutstanding(candidates, { start, end, closingBalanceCents: number|null })`; `OutstandingSummary.adjustedBankBalanceCents: number|null`.

`src/lib/reconciliation-queries.ts` (server only; `ReadExecutor = Pick<typeof db, "select">`, not exported)

```ts
getBankLinesForSession(sessionId, executor = db): Promise<BankLineWithMatch[]>   // rows now carry notInLatest
getMatchedTransactionsForSession(sessionId, executor = db): Promise<MatchedTransactionRow[]>  // + status, bankAccountId
getLaterClosedSessionForAccount(bankAccountId, periodEnd, executor = db): Promise<BlockingSession | null>
getReconciliationSessions(opts?): Promise<ReconciliationSessionListRow[]>   // balances number|null, + loadedThrough
createReconciliationSession(input: CreateReconciliationSessionInput)          // balances number|null
getOutOfPeriodStatuses(sessionId, bankAccountId)                              // signature unchanged
discardOpenSession(...)                                                       // locks the session first
```

`LedgerReconciliationSession` now has `bankBalanceCents`, `bankBalanceDate` and nullable balances. The old write helpers are still there for step B to delete.

### Open questions / handoff notes

- **Type errors left, by file** (none in step A files):
  - Step B: `.../sessions/[sessionId]/close/route.ts` (136).
  - UI: `reconciliation/[sessionId]/page.tsx` (177), `reconciliation-outstanding-panel.tsx` (111), `reconciliation-session-list.tsx` (72, 75), `reconciliation-tie-out-summary.tsx` (81, 93, 103).
- **Silent for `tsc`, UI must fix:** `OutOfPeriodBadge` in `reconciliation-matching-grid.tsx` is an if-chain whose fall-through is the red "Not in any reconciled month", so `belongs_to` rows show red until it becomes an exhaustive `switch` with a `never` check.
- **Step B:** `UploadResponse.rowsInFile` is `rows.length` (posted only); `added` = `inserts.length`; `markedNotInFile` = `flaggedCount`. Leave `bankBalanceCents`/`Date` untouched when `plan.bankBalance` is null. `close/route.test.ts` mocks `computeTieOut` and is due for the rewrite already listed.
- **Until step B lands**, the old routes still run: the upload route stays one-shot and does not set the bank balance.
- **Orchestrator:** the dev database already has the columns. Restart the dev server if it holds a stale schema.
- **Next:** `api-developer` (step B) and `ux-developer`, in parallel.

---

## Phase 4B — Writes and routes (API) — 2026-12-25

**Owner:** api-developer
**Status:** complete

### Summary

Every reconciliation write now goes through `src/lib/reconciliation-writes.ts` under the session lock, and the routes match the design's contract. Unit suite 385 files / 6307 tests pass and `tsc` is clean on the combined tree as measured after the UI slice's edits. The locking was proved on the development database.

### What I did

- `reconciliation-writes.ts` (new): `lockSession`, `runSessionWrite`, `applyUpload`, `saveBalances`, `removeBankLine`, `matchBankLine`, `unmatch`, `createFromBankLine`, `closeSession`, `reopenSession`.
- Routes: all eight updated; new `PATCH sessions/[sessionId]` and `DELETE sessions/[sessionId]/bank-lines/[lineId]`.
- Audit: `reconciliation_line_removed`, `reconciliation_balances_changed`.
- Deleted the eight unused query helpers and the two types only they used.
- Tests: T1-T10, A1, and the route tests (close and match rewritten as outcome-to-status tables; create-from-bank-line adapted; new upload, bank-lines and sessions tests; PATCH added).

### Race results (development database, host confirmed different from production; 10 runs each, start order alternated)

| Race | With locks | Violations | Same script, `.for("update")` removed (scratch copy) |
|------|-----------|------------|------------------------------------------------------|
| Close vs upload adding an in-period row | 6 closed then upload refused, 4 upload then close blocked | 0 | 9 closed months with an unadded or unmatched row |
| Two creates from one bank row | 10 of 10 `created` + `already_matched`, 1 transaction each | 0 | 10 of 10 made 2 transactions |
| Match of the last row vs close | 5 close after match, 5 close blocked first | 0 | 0 (not exposed by this timing) |
| Unmatch vs close | 7 close blocked, 3 close then unmatch refused | 0 | 1 closed month with an unmatched row |

All fixtures were invented (throwaway accounts and one `example.invalid` user) and removed; a count afterwards read 0 accounts, 0 transactions, 0 users. No email, no dev-server change, nothing committed.

### Deviations from the design

- **New file `sessions/route-shared.ts`**: the not-found / not-open / try-again responses and the balance check were otherwise repeated in up to seven routes.
- **Step A file touched, additively:** `reconciliation.ts` gains the refusal constants (`SESSION_NOT_FOUND`, `SESSION_NOT_OPEN_REFUSAL`, `TRY_AGAIN_REFUSAL`, `LINE_NOT_FOUND_REFUSAL`, `ALREADY_MATCHED_REFUSAL`). No signature changed.
- **Match "matched elsewhere"** now returns ids in `invalidTransactionIds` (the carrier's field), not `conflictingTransactionIds`. On the 23505 path the list is empty.
- **`matchBankLine` check order** is the design's: posted before account (the old locked re-check had the reverse).
- **`POST sessions`** answers 404, not 500, for a non-UUID `bankAccountId`. The detail GET answers 404 for a non-UUID id.
- **`getTieOutAssembly` is kept**: the detail GET and the session page still use it.

### Outputs

- `src/lib/reconciliation-writes.ts`, `.test.ts`; `src/lib/reconciliation-queries.ts`; `src/lib/ledger-audit-notes.ts`, `.test.ts`; `src/lib/reconciliation.ts` (constants only)
- `src/app/api/admin/ledger/reconciliation/sessions/` (routes, tests, `route-shared.ts`)
- API contracts: as in Phase 3 "API contract". No schema change in this step.

### Open questions / handoff notes

- **Next:** `qa`. The race results above cover the write functions, not the HTTP routes; LC1 (two uploads of one file), LC4-LC7 are still to run.
- Entry delete or edit racing Close was not raced here (LC4, LC5), nor any deadlock path, so `try_again` is proved only by unit test.

---

## Phase 4C — Implementation (UI) — 2026-12-25

**Owner:** ux-developer
**Status:** complete (live check pending on the combined tree)

### Summary

The two reconciliation pages, the listed components and the guide section are built to the Phase 3 wording, with X1 to X7. `src/components/admin/ledger/` plus the fund-name and admin-gate scans pass (40 files, 637 tests), `tsc --noEmit` exits 0 on the tree as measured (with step B present), and lint shows one warning in an untouched file. No dev server, build or browser check was run.

### What I did

- New: `reconciliation-bank-status.tsx` (also the shared "Mar 9" / "March 2001" labels) and `reconciliation-balances-form.tsx` (prior-month notice and form).
- Upload card: repeat uploads, `uploadResultText`, wrong-account `ConfirmDialog` that re-posts the same `File`; the input is cleared on every pick.
- Tie-out: "Not entered" and a dash for blanks; Close reasons as visible text, no tooltip.
- Grid: flag badge, mismatch text, Remove with confirm, exhaustive `OutOfPeriodBadge` switch with `belongs_to`.
- Session list, new-session form, outstanding panel, match picker and create dialog error handling, guide.

### Deviations from the design

- Saving with nothing changed shows the toast "Nothing to save." and sends no request (no wording was designed).
- The upload result for singular counts reads "1 new row added" and "1 pending row was not loaded. It loads once the bank posts it."
- The entries-mismatch text and `mismatchLineIds` are passed only on open sessions (a closed one cannot unmatch).
- A failed unmatch now also calls `router.refresh()`, per "any failure".
- `ConfirmDialog` is unchanged: its Cancel and confirm buttons are under 44px and have no explicit focus ring. It is shared by the whole app; proposed backlog item if wanted. The existing Match, Create, Unmatch and tab controls are also unchanged.

### Outputs

- `src/app/(dashboard)/admin/ledger/reconciliation/page.tsx`, `[sessionId]/page.tsx`
- `src/components/admin/ledger/`: the nine reconciliation components in the design list, `new-reconciliation-session-form.tsx`, `guide/reconciliation-section.tsx`, seven `*.test.tsx` files

### Open questions / handoff notes

- Contract: PATCH, upload and remove-row routes read as matching; nothing to change.
- QA click-through: E1 to E10, especially choosing the same file again after cancelling the wrong-account confirm, "Use $X" with a typed closing still in the field, and 360px.
- Copy the club may want to refine: the guide steps and the Remove confirmation.
- Next: `qa`.

---

## Phase 5 — Verification — 2026-12-25

**Owner:** qa
**Status:** complete

### Summary

**PASS.** The full e2e suite is 470 passed, 3 skipped, 0 failed (473 tests, 29.8 min), unit tests are 6,309 of 6,309, and `tsc` is clean. All 21 acceptance criteria hold, within the Phase 3 adjustments and the notes below. Two residuals the design marked "believed, unmeasured" are now measured and real (B-242: an entry edit racing Close; B-245: Reopen racing Close), and one low-severity design edge was found in the older-file rule. Measured on the uncommitted working tree of `main` at `9c78025`, plus the three e2e files listed under Outputs.

### What I did

**Type check.** `pnpm exec tsc --noEmit`: PASS.

**Unit tests.** `pnpm test`: PASS, 385 files, 6,309 passed, 0 failed, 8 s.

**Coverage** (`pnpm exec vitest run --coverage`, statements). All `src/lib` 81.96%. `events.ts` 94.86, `permissions.ts` 100, `members.ts` 86.84. `reconciliation-writes.ts` 97.87, `reconciliation-upload.ts` 99.09, `reconciliation-close.ts` 96.96, `reconciliation-queries.ts` 82.88, `reconciliation.ts` 98.78, `ledger-audit-notes.ts` 100. (`pnpm test -- --coverage` does not turn coverage on here; the `--` is passed through literally.)

**Production build.** Not run by me (the dev server was up). The orchestrator's review records `pnpm build:only` 0 on the combined tree.

**End-to-end** (against `:3077`, `--workers=1`, one Playwright process at a time).

| Run | Result |
|-----|--------|
| New `reconciliation-month.spec.ts` (21 tests: E1-E10, permissions, legacy sessions) | 21 pass. Two first-run failures were faults in my spec (an inexact text locator; a screenshot style that tripped a hydration warning) |
| New spec plus move, reimbursement-correct, three sweep specs, deposit-in-transit | 78 pass, 1 fail, 1 skip, 5 not run |
| `ledger-reimbursement-correct.spec.ts` after the fixture change | 7 pass |
| Full suite | 470 pass, 3 skip, 0 fail |

The one failure was caused by this change and is intended behaviour: the spec closed a session for the **current** month with no upload, which AC5 now refuses. I changed its fixture for that one session to a finished month with an upload date. No assertion changed.

The 3 skips are conditional skips in the specs: sweep-builder empty state (b) (this database has other gifts ready to sweep), one Santa's Workshop viewport test (only meaningful with a live form), and write-in Test 2 (the section it needs was not present).

**Live HTTP checks** (dev database; invented data; dev server and Neon, so timings are not production's).

| Check | Runs | Observed |
|-------|------|----------|
| LC1 two simultaneous uploads of one file | 10 | 201/201, added 3 and 0; 3 rows every run; 0 duplicates |
| LC2 two creates from one bank row | 10 | 201 + 409 every run; 1 transaction each |
| LC3 upload against Close | 10 | 6 close 400 / upload 201; 4 close 200 / upload 409; 0 closed with an unmatched row |
| LC3 remove against Close | 10 | 5 / 5 either way; 0 violations |
| LC4 delete one entry of a batch match against Close | 10 | 9 close 400 / delete 200; 1 close 200 / delete 403; 0 broken |
| LC5 amount PATCH against Close | 20 | 14 close 400; **6 close 200 and patch 200: closed, reconciled entry no longer equals its bank row** |
| LC6 same mid-month file again after month end | 1 | Close 400, upload 201 (`olderFile` false), Close 200. The accepted residual |
| LC7 reopen earlier month against closing a later one | 10, then 10 more | **10 of 10 both 200** (Reopen sent within 120 ms). Follow-up: one at a time 409 as designed; sent 0/100/400 ms after Close, 6 of 6 both 200; 900/2000 ms, 4 of 4 refused |
| LC7 transfer-pair delete against Close | 10 | 9 close 400 / delete 200; 1 close 409 / delete 200 (body not captured); 0 closed with an unmatched row |
| Discard an open session with a match | 1 | 200; audit row `reconciliation_session_discarded`; ledger entry unchanged |

Permission table: signed out 401 on every route, view-only 403 on every write with no action controls, `ledger.record` without `ledger.manage` 403 `manage_required` on a reopened month (spec tests 8-10, temporary users and role).

**Browser.** A month from blank start to close and reopen, the same file picked again after cancelling the wrong-account prompt, "Use $X" with an unsaved closing balance, entered 0.00, and 360px are all in the spec (driven in Chromium, not by hand). The spec fails on any console error; none in the product.

**Unchanged behaviour.** No financial-statement or sweep file is in the diff; the sweep specs pass. Migration 0119 replayed twice with the full migration set (exit 0 both), and row counts and hashes of the ledger, reconciliation, user and role tables were identical before and after.

**Acceptance criteria.**

| AC | Result | Evidence / note |
|----|--------|-----------------|
| 1, 2, 3 | pass | E1, E2, E6, 0.00 test, closed-session refusals |
| 4 | pass | E6, E10. "Closed session shows the notice with no button": read in `reconciliation-balances-form.tsx`, not asserted |
| 5 | pass, with defect 1 | Reasons shown for blank balance and unmatched rows; API refusal asserted for upload date, out of balance and the three entry blockers. A concurrent amount edit can still slip past (B-242) |
| 6, 7, 8, 9 | pass | E4, E5, E8, identical-rows and older-file test |
| 10 | pass, with defect 3 | E5, E8 |
| 11, 12 | pass | wrong-account test, E2 |
| 13 | pass | matches, differs, cannot-check (both reasons) |
| 14 | pass | E1 |
| 15 | pass | LC1-LC3. Entry PATCH is not in this criterion's list; see defect 1 |
| 16, 17 | pass | permissions tests; one 404 for unknown, malformed, foreign ids; audit-row counts |
| 18 | pass | legacy-session test |
| 19 | pass | guide and components read; no stale "one upload per session" text found |
| 20 | pass | New controls and dialogs fit 360px; the table scroll is B-91 (note below) |
| 21 | pass, seeded only | The dev database had no sessions; legacy-shaped sessions were seeded |

**Defects** (none blocks; no product code edited).

1. **Medium, pre-existing, accepted in design (B-242). An amount edit racing Close leaves a wrong closed month.** Steps: open a finished month with one matched entry of $10.00, send Close and `PATCH /api/admin/ledger/transactions/<id> {"amountCents":1234}` within the same second. Both 200; the session is closed and the reconciled entry reads $12.34 against a $10.00 bank row. 6 of 20. `src/app/api/admin/ledger/transactions/[id]/route.ts:251-254` checks the reconciled lock on an unlocked read and `:756-758` writes by id without pinning `reconciled_session_id`. The route is unchanged by this diff. Not measured on the pre-change tree.
2. **Low, pre-existing (B-245). Reopen racing Close leaves an earlier month open under a later closed one.** Steps: close January, prepare February, send February's Close, then January's Reopen within about half a second. Both 200. `src/lib/reconciliation-writes.ts:645` reads for a later closed session while holding only the January row lock (mechanism is code reading). Needs `ledger.manage` and two people at once.
3. **Low, new, design edge. A month-end download can be judged "older".** Steps: upload a file whose newest row is Mar 20 and match it; after month end upload a download where the bank now dates that row Mar 19 and nothing is later. Result: the new row is added and unmatched, the stale row is not flagged, the upload date does not advance, and Close says "Upload a download made after March 31, 2001" although one was just uploaded. The upload message only says the file "ends before what is already loaded". `src/lib/reconciliation-upload.ts:174`, `src/lib/reconciliation-writes.ts:179-187`, `src/components/admin/ledger/reconciliation-csv-upload.tsx:52-53`. Way out, verified: unmatch and Remove the old row, upload again, match, Close 200. Unlikely, because a Chase download that reaches into the next month is not "older".

**Note on B-91 (pre-existing, not a defect of this change).** At 360px the page itself widens to 1052-1253px (B-91 records 848px), and the session **list** page does the same, which B-91 does not mention. Cause, measured: the screen-reader-only header span escapes the `overflow-x-auto` wrapper (`reconciliation-matching-grid.tsx:254` and `:275`; `reconciliation-session-list.tsx:52`, `:75`, `:118`). Adding `relative` to each wrapper brought both pages to 360px in the browser. Remove and the "Not in the latest download" badge sit inside that table, so a phone user swipes to reach them.

### Regression tests added

All in `e2e/reconciliation-month.spec.ts` (new feature, so none reproduces an old bug): additive and identical-row uploads and the older file, wrong-account re-pick, entered 0.00 against blank, current month cannot close, every mismatch blocker after a ledger edit or delete, closed-session refusals, concurrent creates, the permission table, 360px, legacy sessions.

### Feature-gate audit

Read in each route file; all paths are under `src/app/api/admin/ledger/reconciliation/sessions`, all call `auth()` then `hasFeature()`, and every id goes through `isUuid`.

| Route | `auth()` | `hasFeature` | Key |
|-------|----------|--------------|-----|
| `GET /` and `GET /[sessionId]` | yes | yes | `LEDGER_VIEW` |
| `POST /` | yes | yes | `LEDGER_RECORD` |
| `PATCH`, `DELETE /[sessionId]` | yes | yes | `LEDGER_RECORD`, `LEDGER_MANAGE` for reopened |
| `POST /[sessionId]/upload` | yes | yes | `LEDGER_RECORD` |
| `DELETE /[sessionId]/bank-lines/[lineId]` (new) | yes | yes | `LEDGER_RECORD`, `LEDGER_MANAGE` for reopened |
| `POST /[sessionId]/match`, `DELETE /[sessionId]/match/[matchId]` | yes | yes | `LEDGER_RECORD` |
| `GET`, `POST /[sessionId]/create-from-bank-line` | yes | yes | `LEDGER_RECORD` |
| `POST /[sessionId]/close` | yes | yes | `LEDGER_RECORD` |
| `POST /[sessionId]/reopen` | yes | yes | `LEDGER_MANAGE` |

### Outputs

- `e2e/reconciliation-month.spec.ts` (new)
- `e2e/helpers/reconciliation-fixtures.ts` (new)
- `e2e/ledger-reimbursement-correct.spec.ts` (one seeded session is now a finished, uploaded month)
- This section. Race scripts and logs, not in the repo: `/private/tmp/claude-501/s/194335164225/scratchpad/month-recon/qa/`

Cleanup checked after the full run: 0 QA accounts, entries, users, role, reconciliation sessions or audit rows of mine; no email marked sent. The full run itself leaves rows from older specs in the dev database (2 transactions, 2 categories, audit and queued-email rows); I did not touch them.

### Not verified

- A real Chase download (only invented CSVs in the same column layout), and LC8.
- Production, including its 11 closed sessions. Worth one read-only count before or just after ship: a **reopened** closed month whose last upload is missing or dated on or before its period end cannot be closed again without a new upload (`src/lib/reconciliation-close.ts:80-83`).
- The production build (orchestrator's), and any browser other than Chromium or a physical phone.

### Open questions / handoff notes

- **Next: `analyst`** (Phase 6).
- For `tech-lead` / orchestrator (backlog text, not filed): amend B-242 with "measured 6 of 20 on 2026-12-25"; amend B-245 with "measured; window about the length of Close, over 400 ms on the dev setup"; amend B-91 with the cause and the `relative` fix, and add the list page; consider wording for the older-file message that says the file did not count as the latest download (defect 3).
- Remove the temporary `qa-3077` entry from `.claude/launch.json` before commit.
- CLAUDE.md says the e2e suite takes about 12 minutes; this run took 29.8.

---

### Production facts (orchestrator, 2026-12-25, read-only transaction, counts only)

- **Q1:** 0 mismatched lines. D8 has never happened; ship it as described. 11 sessions, all closed.
- **Q2:** 10 of 1,176 stored rows have no Chase balance. Follow-up aggregates on those 10:
  - All 10 are dated later than every balanced row in their session (0 same-day, 0 older), so the "blank balance and newer than every balanced row" pending rule fits all of them.
  - All 10 have a balanced row on the same account with the same amount within 7 days. Only 2 of 10 have one with the same date and same description. So Chase exports do include pending rows, and Chase usually rewords or re-dates them when they post. This answers the open user question.
  - 9 are out of period and unmatched. 1 is in period and matched, in a closed session: if that month is reopened and a newer file uploaded, the posted row arrives as new and the old one is flagged. Phase 3 must cover this case (AC 10).
- Caveat: "same amount within 7 days" is a proxy for "the same item", not proof.

### Orchestrator review, before Phase 5 (2026-12-25)

- Combined tree: tsc 0, lint 0 errors, 385 files / 6,307 unit tests pass, `pnpm build:only` 0.
- **Fixed:** an older file set `uploadedAt`, so re-uploading a mid-month download after month end satisfied "an upload made after the period ended". An older file now adds its rows but leaves `uploadedAt`, `csvFilename` and `csvRowCount` alone, as it already did the bank balance and flags. Two tests added to `reconciliation-writes.test.ts`.
- **Accepted:** a file whose latest row equals the loaded date cannot be told apart from a fresh download of a quiet month; the tie-out to the statement is the remaining check.
- `.claude/launch.json` has a temporary `qa-3077` entry for Phase 5; remove before commit.

---

## Phase 6 — Shipped vs Intent — 2026-12-25

**Owner:** analyst
**Status:** complete

### Summary

**Verdict: SHIP WITH NOTES.** The treasurer can start a month with blank balances, upload and match as the month goes, and close once the statement arrives, which is what was asked for. No acceptance criterion (as amended in Phase 3) fails on its own terms. Some sentences in the release notes and the guide claim more than the code does and should be corrected before commit; three smaller wording faults in the pages become follow-ups.

Basis: I read the planner, close list, write functions, routes, pages, components, guide section, release notes and the uncommitted doc diffs. I ran nothing and opened no browser or database; behaviour under load, the 360px result and the test counts are QA's and the orchestrator's.

### What's working

- **Balances can wait.** Blank is stored and shown as blank ("Not entered", a dash), and Close lists every reason under a disabled button, readable on a phone.
- **Repeat uploads are safe.** An upload never deletes or rewrites a row, so matches survive; a reworded row is flagged, and Remove says in plain words what it does and warns against creating a second entry.
- **Close is one list.** The page, the detail GET and the close write share `closeBlockers()`, evaluated under lock.

### Intent-vs-shipped diff

| Phase 1 said (as amended) | Shipped | Verdict |
|---|---|---|
| Flow 1: start the month, balances optional, default period, prefilled opening | Same | matches |
| Flow 2: upload repeatedly, plain result line, wrong-account confirm | Same; "Cancel" changes nothing and the same file can be picked again | matches |
| Flow 3: missing row flagged, Remove, rematch | Same | matches |
| Flow 4: statement arrives, upload, enter balances, Close with a sentence per refusal | Same. A file judged older than what is loaded does not count as the upload (orchestrator's fix), and its message does not say so (B-247) | acceptable drift |
| Flow 5: reopen accepts uploads and balance edits; `ledger.manage` for balances and removal | Same | matches |
| D2 / AC4: one notice with "Use $Y", saves at once | Same | matches |
| D5 / AC13: loaded-through plus a balance check | Same, but see follow-ups 1 and 3 | acceptable drift |
| D6 / AC18: "Belongs to <Month>" | Same. The neighbouring "Reconciled in <Month>" badge also shows for a row only matched in a month still open (follow-up 2) | acceptable drift |
| D7: Close needs a download made after the period ended | Checks the upload time, not the download time (accepted residual) | acceptable drift |
| D8 / AC5: entries that no longer add up block Close | Same; an edit sent at the same moment as Close still gets through (B-242, 6 of 20) | acceptable drift |
| D9 / AC15: writes serialized | Same for the listed writes | matches |
| D11 / AC16-17: permissions, audit rows | Same | matches |
| D13 / AC19: stale text updated | Updated. One schema comment still says the upload columns describe "the LATEST upload" (an older file no longer sets them) | acceptable drift |
| AC21: existing sessions behave as before | They load with stored balances, but every one of them now shows "The latest download has no bank balance to check against." (follow-up 1) | acceptable drift |

### Edge cases

| Case | Result |
|---|---|
| Empty state | pass (the grid's "Upload your first download above" also shows on a closed or header-only month: follow-up 1) |
| Failure microcopy | pass |
| Permission gate | pass (read in the pages and routes; live results are QA's tests) |
| Mobile, 360px | pass on QA's browser check of the `relative` fix (present in both files); no automated assertion covers full page width with the tables |
| Brand consistency, ConfirmDialog | pass |

### Wording to correct before commit

Release notes (`docs/release-notes/v1.110.md`):

1. "whether your balance agrees with the bank's" is wrong: it reads as the books' balance. Replace the bullet with: "**See where you stand.** The page shows the date bank activity is loaded through. Once the opening balance is entered, it also says whether the loaded rows agree with the bank's own running balance."
2. "If a row from an earlier download is missing from a newer one, it is marked" overstates: only when the newer file covers that date. Replace with: "**Changed rows are pointed out.** If a newer download covers the date of an earlier row but no longer has it, the row is marked so you can check it and remove it if the bank replaced it. Nothing is removed automatically."
3. "Closing also needs a download made after the month has ended, so late activity isn't missed": the site checks when the file was uploaded. Replace with: "Closing also needs an upload made after the month has ended. Use a fresh download: the site knows when you uploaded a file, not when you downloaded it."
4. Optional: "Start a month early" can read as "a month ahead of time". Suggest "Start before the statement arrives."

Guide (`guide/reconciliation-section.tsx`, product code, orchestrator or implementer):

5. "A difference means a row is missing or listed twice." A mistyped opening balance also causes a difference. Replace with: "A difference means the opening balance is wrong, or a row is missing or listed twice."
6. "**Reconciled in** a month (already done)" is not true while that month is open. Replace the parenthesis with "(matched there; that month may still be open)".

Other documents:

7. `CLAUDE.md`: "Every session write lives in `reconciliation-writes.ts`" omits Discard, which is in `reconciliation-queries.ts`. Say "Every write to an existing session lives in `reconciliation-writes.ts` (Discard is in `reconciliation-queries.ts`) and locks the session row first".
8. `docs/backlog.md`: B-116 and B-225 still say "(not yet shipped)"; change to "shipped in v1.110.0".

### Follow-ups (proposed backlog text; ids for the orchestrator to reserve)

1. **Closed months show a misleading bank-balance line.** Sessions saved before v1.110.0 have no stored bank balance, so each shows "The latest download has no bank balance to check against." although Chase sent one. Hide the check line on a closed session with no stored balance. Also hide "Upload your first download above" where there is no upload card. `e2e/reconciliation-month.spec.ts` asserts the current sentence. Small enough to fix before push if wanted.
2. **"Reconciled in <Month>" for an open month.** The out-of-period badge is chosen from whether the copy is matched, not whether its month is closed. Show "Matched in <Month>" while open. The label predates this change; month-long sessions make it common.
3. **The "rows differ" sentence does not mention the opening balance.** Suggest "Check the opening balance. A row may also be missing or listed twice."
4. **Add to B-247:** the older-file message should say the file did not count as the latest upload, and the schema comment on the upload columns should say the same.

### Verify-First (orchestrator, read-only, explicit `branchId`, counts only)

Before or just after ship: can every closed month still be closed again if reopened?

```sql
SELECT count(*) AS closed_sessions,
       count(*) FILTER (WHERE uploaded_at IS NULL
         OR (uploaded_at AT TIME ZONE 'America/New_York')::date <= statement_period_end)
         AS need_new_upload_if_reopened
FROM ledger_reconciliation_sessions
WHERE status = 'closed';
```

Zero: nothing to do. Above zero: add to the release note "If you reopen a month closed before this release, upload a download again before closing it."

### What I did

- Compared the request, the Phase 1 flows and decisions and the amended acceptance criteria with the code and its wording.
- Promoted DECISION-135 to Resolved after correcting the sentences that did not hold (bank-row scope of an upload, older files, the no-balance exception, Discard, locking scope, measured residuals, B-247).

### Outputs

- This section and the status table; `docs/decisions.md` (DECISION-135). No product code, commit, database connection or server action.

### Open questions / handoff notes

- **Orchestrator:** make edits 1 to 3 and 5 to 8, file the follow-ups, run the query above, and run `/pre-push` on the final tree (the `relative` and wording changes post-date QA's run).
- No question for the user blocks shipping.

### Phase 6 notes resolved (orchestrator, 2026-12-25)

All of Phase 6's wording items are applied, plus its follow-ups except the B-247 behaviour itself: a closed session no longer shows "nothing to check against"; "Upload your first download above" shows only with the upload card; "Reconciled in" now reads "Matched in"; the difference message names the opening balance; the older-file message says it does not count as the latest download; the schema comment has the exception.

Production count (read-only): 11 closed sessions, 0 would need a new upload to close again, so no release-note line is needed.
