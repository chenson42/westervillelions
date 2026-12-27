# Decisions Log

Architectural and implementation decisions for the Westerville Lions Club website. Newest first. Each decision is numbered; the number does not change once assigned.

## Format

Each decision uses this shape:

```markdown
## DECISION-NNN: [One-line title]

**Status:** Resolved | Superseded by DECISION-MMM | Under review
**Date:** YYYY-MM-DD

**Decision:** [What we decided.]

**Rationale:** [Why we decided it — the tradeoff named out loud.]

**Impact:** [What changes in the codebase as a result; any follow-ups.]

---
```

- **Architectural decisions** (new top-level directories, new npm dependencies, structural changes) are owned by the architect agent.
- **Implementation decisions** (data shape, API surface, where logic lives, library choice within already-approved deps) are owned by the tech-lead agent.

Both kinds live in this single file, newest first. Numbers are assigned in order and never reused.

---

## DECISION-136: Suggested matches are computed on read, confirmed by the treasurer, and re-derived under lock

**Status:** Resolved (2026-12-25, after Phase 6)
**Date:** 2026-12-25
**Design:** `docs/work-log/2026-12-25-smarter-reconciliation-matching.md` (Phases 1 to 3).

**Decision:**
1. A suggestion is never stored and never applied without a press of the button. One pure function (`suggestMatches`, `reconciliation-suggest.ts`) produces the list for the page and again for the confirm write.
2. A pair is suggested only when the row has one candidate entry and that entry is compatible with no other unmatched row on the account, in any session. Window: entry dated 180 days before to 10 days after the bank row; pre-ticked only within 30 before and 3 after, or on a matching check number. A debit never takes an entry carrying a different check number.
3. A sweep copy is suggested only when its batch holds exactly one copy in total (`sweepBatchSize`, a correlated column on the existing candidate query), and a row equal to the total of two or more unmatched copies of one batch is never suggested.
4. The confirm write takes the session lock, then every named entry by ascending id, recomputes once, and applies only pairs that are sent and still suggested. Stale pairs are skipped and reported; the rest are matched. It shares one match-legality check (`judgeMatch`) with manual matching. The client sends id pairs only, at most 200.
5. Other sessions' rows are read without locks. Entry exclusivity rests on the entry locks and the unique `transaction_id`.
6. Fund and category are prefilled from the newest earlier match of a row with the same letters-only description key, per account and direction, computed at page load, as a form default only. Check and deposit rows are excluded by the replay's test (`CHECK_PAID`, or a description starting CHECK or DEPOSIT).

**Rationale:** Replayed through the shipped modules on 74 past rows (production reads, 2026-12-25; finished months, using today's entries): 41 suggested, all right, 40 of them ticked. With each row's real entry removed, another entry was offered once and never ticked. Prefill filled 36 of 74: category right 32, fund right 35. Re-deriving under lock is meant to stop a stale page matching something no longer clear. Storing nothing keeps the rule changeable without a migration.

**Accepted residuals (unmeasured in live use):** "one entry fits" is not proof, so an unrecorded item can be offered an unrelated entry. A combined deposit that is not a sweep batch can be offered a single unrelated entry of the same total. A rival row committed by another session during a confirm is not seen. Rows of a month with no session are not rivals (B-249). Prefill repeats the last choice, including a wrong one.

**Impact:** New `reconciliation-suggest.ts`, `reconciliation-prefill.ts`, `POST sessions/[sessionId]/confirm-suggestions`; `checkNumbersMatch()` moves to `ledger.ts` and ignores leading zeros (also used by the duplicate-reimbursement advisory). No migration, permission or dependency. B-23 stays open.

---

## DECISION-135: A reconciliation session stays open all month, takes repeated additive uploads, and closes on one locked, shared list of conditions

**Status:** Resolved (2026-12-25; promoted at Phase 6 after each sentence was re-read against the code and QA's Phase 5 results; items 2 to 5 and the residuals amended at that re-read). Amends DECISION-036 (one upload per session).
**Date:** 2026-12-25
**Design:** `docs/work-log/2026-12-25-month-long-reconciliation.md` (Phases 1 to 3).

**Decision:**
1. Opening and closing balances may be blank while a session is open. Blank is stored as NULL, never 0, with no sentinel and no CHECK. Rolling back past this release requires every balance filled.
2. An upload never deletes, re-inserts or rewrites a bank row: it adds rows and sets or clears `not_in_latest`, judged only for in-period rows dated within the file's own date range. Rows are compared by identity counts (date, description, amount, check number); a new row takes the lowest unused occurrence index, and the insert has no conflict-ignore clause. A file whose latest date is earlier than the latest in-period row already loaded adds its new rows but changes no flags, keeps the stored bank balance, and does not update `uploadedAt`, `csvFilename` or `csvRowCount`, so it never counts as the upload made after the period ended.
3. Pending rows (the unbroken run of blank-Balance rows at the newest end of the file) are not stored; if no row in the file has a balance, none is treated as pending. A file whose name carries other account digits, or whose date range holds stored in-period rows none of which it contains, needs confirmation.
4. A single row leaves a session only by an explicit, audited Remove, on an open session: any flagged row, or any unmatched in-period row. Discarding a session still removes all its rows.
5. Every write to an existing session locks the session row first; where it also locks `ledger_transactions` rows it takes them next, in ascending id, before writing bank lines and matches, and it re-checks status on the locked row. Ledger edit routes never lock a session. Postgres 40P01 maps to "try again" in these writes, except Discard.
6. Close requires both balances, an upload dated (Eastern) after the period end, every in-period row matched with entries that still sum to it, every matched entry posted on the session's account, and a zero tie-out. One pure list (`closeBlockers()`) serves the page, the detail GET and the close write. No override.
7. Match integrity is checked at Close, not enforced on the ledger edit routes (B-242).
8. A removed row, and a change to an already-entered balance, write an audit note without descriptions.

**Rationale:** The treasurer wants to work through the month. Flag-and-remove keeps row ids and matches stable, which the later suggested-match work depends on, at the cost of one manual step when the bank rewords a row (B-241). Refusing edits at the ledger routes would add a new lock class there; re-checking at Close keeps the rule in the reconciliation.

**Accepted residuals (QA, 2026-12-25, development database):**
- Measured: an amount edit sent at the same moment as Close left a closed month whose reconciled entry did not equal its bank row, 6 of 20 runs (B-242; the split route is unmeasured). Item 6 therefore does not hold against a concurrent ledger edit.
- Measured: re-uploading the same mid-month file after month end satisfies item 6's upload date when its latest date is not earlier than what is loaded.
- Measured: reopening an earlier month while closing a later one succeeded on both sides in 10 of 10 runs (B-245).
- Measured: a month-end download whose newest row the bank re-dated earlier is judged older, so the stale row is not flagged and Close still asks for an upload; unmatch, Remove and upload again clears it (B-247).
- Unmeasured: transfer-pair delete or `PATCH ?both` deadlocking with Close or Reopen (B-246; one unexplained 409 in 10 runs); whether Chase ever sends the club a file with no balance on any row, whose pending rows would be stored (LC8, after the first live month).

**Impact:** Migration 0119 (two balances nullable, `bank_balance_cents`, `bank_balance_date`, `not_in_latest`); new `reconciliation-upload.ts`, `reconciliation-close.ts`, `reconciliation-writes.ts`; new `PATCH sessions/[id]` and `DELETE sessions/[id]/bank-lines/[lineId]`. No new permission or dependency. Backlog B-241 to B-247.

---

## DECISION-134: The session follows the database, and member data needs a linked member

**Status:** Resolved
**Date:** 2026-12-23

**Decision:**
1. `getAccountState(userId)` in `src/lib/permissions-server.ts` is the one loader of roles, features, member link and active flag, cached for 60 seconds per server process. Permission checks and the session (`refreshSessionToken()`, called by the NextAuth `jwt` callback on every read) both use it.
2. A suspended or deleted account has no features and its session ends. A session also ends when the account's password has changed since it began; the token holds a short hash of the password hash, never the hash.
3. On a database error the session keeps its last known state.
4. Reading other members' data requires `canViewMemberData()`: `members.view` **and** a linked member record, or `members.edit`. `members.view` alone is held by every Google account that has ever signed in.
5. Registration never accepts a password. The set-password link goes to the address on file.

**Rationale:** Copying roles into a 30-day token made suspension and role removal ineffective until sign-out. A database session table would also fix it, but adds a table and a write per request; a cached read costs up to three queries a minute per active user and process. Failing closed on a database error would sign out the whole club during an outage, while pages already fail on their own query.

**Impact:** Closes B-131 and unblocks B-136. New member-data pages must call `canViewMemberData()`. Any route that changes roles, the member link, the active flag or a password calls `clearUserPermissionCache()`.

---

## DECISION-133: An itemized sweep is recorded entries-first from bank-confirmed gifts, with no typed bank amount, board minute or prior-year reason

**Status:** Resolved (2026-12-21; promoted at Phase 6 after each factual sentence was re-read against QA's Phase 5 measurements; one wording amended at that re-read, see item 5 and the L7 residual). Amends DECISION-126 item 1 (the leg keeps "the board minute"), item 5 (the typed bank amount as a confirmation) and item 6 ("with a required reason"); supersedes DECISION-058's "board-minute-on-Sweep creation citation" for itemized sweeps (the lump path is already closed by `use_sweep_batch`). **DECISION-130 is unchanged and re-pinned** (see item 7).
**Date:** 2026-12-21
**Design:** `docs/work-log/2026-12-21-sweep-select-and-confirm.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead).

**Context:** Until now a sweep was recorded after the money moved: the treasurer typed the amount that reached the bank (which had to equal the derived total to the penny), a board-minute reference, and, for a prior-year gift, a reason. On 2026-12-21 the user (the club treasurer) said: "i think the sweep should not require an amount to be entered. i think it should just allow you to select the already reconciled transactions and then confirm and make the ledger entries and then instruction on make the actual bank transfer. we ruled earlier that we don't need board minute meetings or reason for sweeps. it is part of the natural flow of money from zeffy to the foundation." No earlier ruling is recorded in this repository (searched decisions, work-logs, backlog and release notes in Phase 1; DECISION-130's "No board vote or minute" was about removing approvals and left the sweep's minute citation standing), so **this message is the ruling**: approved by Chris Henson on 2026-12-21 as the user's decision, with no board vote or minute. The same day's production read (counts only) found a sweep of five gifts ($916) that took Public Funds to -$16.00 because two 2025 gifts had already been spent; the existing gray warning did not stop that and nothing repeated it at the confirm step. Those books stand and are not changed here (CLAUDE.md workflow rule 10).

**Decision:**
1. **Bank-confirmed sources only, one classifier.** A gift is sweepable only when it is reconciled (legacy toggle or a closed session) **or** matched to a bank line in any session, including an open one. The rule is the new row refusal `not_in_bank` inside `classifySweepRow` (between `closed_out` and `no_category`), fed by one in-memory predicate (`isTransactionReconciled(row) || matchedIds.has(id)`) evaluated on the rows locked `FOR UPDATE` on create, so a hand-built POST of unmatched ids gets 409 `rows_refused`. **Never a SQL pre-filter** (it would hide unmatched gifts from the Held back list, where the treasurer is told what to do) and never a client-only gate. A matched-in-an-open-session gift counts because the match is the treasurer's own verification and a later unmatch does not endanger a posted sweep (only void is blocked while matched); the strict closed-session variant is a one-line change to the same helper. The flag `not_matched_to_deposit` and the warning `unmatched_sources` are deleted as unreachable.
2. **The total is derived, displayed and server-checked, never typed.** The request carries `expectedTotalCents`, the total of the latest preview the page just re-checked and displayed; create answers 409 `total_changed` (body: `derivedCents`, `expectedCents`) if the locked rows now sum differently, and 400 `total_too_large` first when the derived total exceeds the int4 bound (one `sweepTotalFits` definition, replacing three spellings). Missing or out-of-range is 400 `invalid_amount` (copy: reload the page). The source lock, the id-order lock, the one claim per source (partial unique index), the 200-row cap and "destination resolved from the database" stand (DECISION-126 item 5 minus the typed-amount clause).
3. **No minute, no reason; `board_minute` is NULL on new legs and copies; the column stays.** `SweepCopyValues.boardMinute` is the literal type `null`; no write call in the batch module names `boardMinute` (scan-tested). `minute_required` and `total_mismatch` are deleted from `SweepErrorCode`; `reason_required` stays for void and closeout but create never returns it. Historical batches still show their minute. The audit note replaces the free-text "Prior-year reason" with `priorFiscalYear` (boolean).
4. **`ledger.manage` still gates a gift or sweep date from a prior fiscal year** (`manage_required`, row refusal and 403); only the reason is gone. The user did not ask to remove it, the treasurer baseline already holds it (DECISION-115), and it is the one human-role control left on adding a past-period gift to the Foundation's books. `period_filed`, `gift_after_sweep` and the sent-statement warning stand.
5. **Public Funds below zero is a warning, never a refusal, and it is loud.** The evaluator computes the posted fund balance before and after once (`SweepPreviewResponse.fundBalance`, `exceeds_fund_balance` carries `{ beforeCents, afterCents }`, emitted iff after is below zero). The review shows a signed amber alert above the gift list; the confirm dialog always states the balance after (as a plain line, or, when it is below zero, as the same amber sentence, never both: QA saw the fact printed twice and Phase 6 removed the plain line in that case); the audit note records both figures. A refusal needs an override, and the only overrides that exist are the minute and reason this decision removes; and gifts legitimately stay sweepable while their dollars were spent (the FIFO premise of DECISION-126). The signed formatter (`-$16.00`) replaces two `Math.abs` formatters that printed a negative balance as positive.
6. **Entries first; the app tells her what transfer to make.** The date semantics flip: the entries are booked on the sweep date (default today; the `future_date` refusal and back-dating stay, because `gift_after_sweep` and the monthly statement depend on a real booking date). After posting, the done screen shows derived instructions (amount with a Copy amount control, From account, To account, date, reference `sweepLegMemo(count)` plus the date), built by one pure `describeBankTransfer()` shared with the batch dialog. `SweepBatchDetail` gains `fromAccountLabel`, `toAccountLabel` and `bankStatus` (`waiting | matched | cleared`, leg only; the instruction card shows only while `waiting`). **Nothing is stored**; the instructions are derived from the leg, the copies and the match rows. The accounts the gifts were deposited in are compared with the chosen From account as a non-blocking warning (`gift_account_differs`).
7. **Unchanged:** the `board@` notice (DECISION-130: `notifyBoardOfLargePayment()`, one `>` in `exceedsNoticeThreshold()`, `not_needed | queued | failed`, not a durable-claim path; the new balance figures never enter its input type), void, closeouts, the Foundation copies and their category and donor mapping, acknowledgments, `pending` as a legacy read-only status, the schema.
8. **Legacy request keys are accepted and ignored for one release** (`LEGACY_IGNORED_KEYS`: `bankAmountCents`, `boardMinute`, `priorYearReason`): never validated, never read, never written, never aliased to `expectedTotalCents`. A stale browser tab then gets a clear 400 `invalid_amount` instead of an opaque `invalid_body`. Removal is B-236.

**Residual risks accepted (each has a Phase 5 check that records its observed rate):**
- Any `ledger.record` holder can post any sweep to the Foundation with no attestation. The controls are the in-bank gate (L1), the audit note (L5), the over-threshold `board@` email (L6) and void. This is the same stated consequence as DECISION-130. Measured at L5 on the dev database: 4 active users hold `ledger.record`; the production roster is not measured by this feature.
- Entries precede money: an unmade or wrong-amount transfer is an unmatched leg that must be voided and re-swept. The batch dialog's "Not yet matched" line is the reminder; the unmatched leg is **measured** to be offered as a match candidate on the Club account (check L7, 1/1), but its appearing as an outstanding payment in a later Club reconciliation session was **not exercised end to end** (it is believed from `reconciliation-outstanding.ts`, a pure summary of the same unmatched posted rows, pinned by `reconciliation-outstanding.test.ts`). A leg dated in one month that clears in the next holds that month's Statement of Financial Condition until matched; the guide says to make the transfer the same day.
- The negative balance can be created on purpose. The warning is advisory and the balance read inside the create transaction is not locked, so the audit figures can differ from the screen by a concurrent write.
- A Move's follow-through "sweep now" waits for the moved gift's deposit to be matched (a cross-entity Move requires an unreconciled, unmatched row), so the Move dialog, the button ("Open the sweep page") and the guide say so.
- Launch-day effect of the gate is **measured**: the 2026-12-21 production read found 2 unswept Public Funds gifts, both reconciled, 0 matched in an open session, 0 neither, 0 without a bank account, so nothing is held back on day one.

**Measured at Phase 5 (2026-12-21, dev database, single worker):** L1 3 of 3 hand-posted unmatched gifts refused `not_in_bank` with 0 rows written; L2 a total 1 cent off gave 409 `total_changed` with 0 rows and the same gifts then posted; L3 the negative-balance sweep showed the alert 1/1 and the confirm sentence 1/1 and posted 1/1 with Post enabled; L4 the new body plus the three legacy keys gave 201 with `board_minute` NULL on the leg and 3 of 3 copies, and a stale-tab body gave 400 `invalid_amount` with 0 rows; L5 one `sweep_batch_created` row per batch naming the actor and the new fields (1/1); L6 exactly one `blocked_non_production` board@ row per over-threshold batch with no balance figure. Not measured: the empty state where every gift is waiting for its bank deposit (the dev database always holds a ready gift; pinned by static-markup tests only) and the outstanding-payment half of L7.

**Rationale:** The typed amount, the minute and the reason were attestations the treasurer made about things the app could not check at posting time, in a flow the user describes as the natural movement of money from Zeffy to the Foundation. Each is replaced by something the app can enforce or trace: a server-enforced gate on what may be swept, a displayed total the server re-checks, a loud warning where the books can be hurt, an audit note, the over-threshold email and void. The honest limit, stated in the guide: nothing at posting time compares the total to the bank any more, because the money has not moved yet; that comparison happens at the match step, where a wrong amount shows as an unmatched leg. Putting the gate in the one classifier keeps the list, the preview and create unable to disagree; putting the figures in the warning payload keeps the UI from re-deriving a money condition.

**Impact:** No schema, no migration (0119 released), no new route, permission or dependency. Carrier `src/lib/ledger-sweep.ts`, batch module `src/lib/ledger-sweep-batch.ts`, the three sweep-batch routes, `bankAccountLabel()` in `ledger.ts`, the builder, review panel, batch dialog, a new `sweep-transfer-instructions.tsx`, `CopyableAmount` (optional `copyText`), the sweep page, three guide sections, the Move dialog copy, four e2e specs (three sweep specs and the Move spec) and about ten unit suites. Follow-ups: B-233 (waiting list), B-234 (default and refuse the From account), B-235 (From account book balance), B-236 (remove the legacy keys), B-237 (shared bank-account label).

---

## DECISION-132: A reimbursement request owns 1 to 20 receipts in a child table; the paid transaction never copies a key; the pay guard becomes a row lock plus a receipt fingerprint (amends DECISION-106 item 4)

**Status:** Resolved (2026-12-21, v1.107.0; Phase 5 PASS, Phase 6 SHIP WITH NOTES, each factual sentence re-read against QA's results). Proposed at Phase 3, 2026-12-21. Amends DECISION-106 item 4 (the receipt-key pin in the pay UPDATE). Extends DECISION-020 and DECISION-040 (the storage interface gains a batch existence check).
**Date:** 2026-12-21
**Design:** `docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` (Phase 1 analyst, Phase 2 architect R1 to R11, Phase 3 tech-lead D1 to D13).

**Context:** A request carried exactly one receipt (`ledger_reimbursements.receipt_storage_key`, NOT NULL), so a member with ten independent receipts for one event filed ten requests and the treasurer paid ten times (user, 2026-12-21). The paid ledger expense never held the request's receipt: the pay route does not write `ledger_transactions.receipt_storage_key`; the register, `isReceiptMissing` and the SQL filter all reach it through `ledger_reimbursements.ledger_transaction_id`.

**Decision:**
1. **One total, many receipts.** A request has one amount, one description, one optional cause and 1 to 20 receipts (cap 20 and "no partial payment, reject and resubmit" are defaults adopted from the user's standing instruction; per-receipt amounts and partial pay are B-228). Receipts live in `ledger_reimbursement_receipts` (`id`, `reimbursement_id` ON DELETE CASCADE with the explicit short FK name `ledger_reimb_receipts_reimbursement_fk` because the derived name is 74 characters, `storage_key`, `sort_order`, `created_at`), unique on `(reimbursement_id, storage_key)`, read `ORDER BY sort_order, id`. No global unique on the key, no FK to `ledger_receipt_files`, no key-format CHECK (the app validates on write).
2. **The paid transaction does not copy or reference a receipt key.** The link stays derived through `ledger_reimbursements.ledger_transaction_id`. A copied key would let the transaction edit route's delete-on-replace (DECISION-040 fix a) destroy the request's receipt; the register and the missing-receipt check keep working unchanged.
3. **One reader, one-release compatibility.** `src/lib/ledger-reimbursement-receipts.ts` is the only module that touches the child table or the legacy column. The legacy column is nullable and unread except by that module: a request with zero receipt rows shows the legacy key as one synthetic receipt (served only by `/receipt`), creates and replaces dual-write the first key into it, and POST/PATCH accept the single `receiptStorageKey` field as a one-element list. Reason: the migration runs in the build while old code still serves, and a code rollback must still find a receipt. B-229 removes all of it after one release. The reimbursement row TYPE omits the legacy key (`ReimbursementRow`), so tsc finds any other reader.
4. **Migration is replay-safe.** The backfill inserts one row per request that has **no receipt rows at all** (never "key not present", so a replay cannot resurrect a removed receipt), inside a block guarded by `information_schema.columns` for the legacy column, so the later column drop does not break every deploy replay.
5. **Pay-time concurrency (amends DECISION-106 item 4).** The receipt-key pin leaves the atomic UPDATE (a child set cannot be pinned reliably by a sub-select, and timestamp pins are a documented precision trap). Instead, inside the pay transaction: lock the request row `FOR UPDATE`, then, as a separate later statement, read the receipt fingerprint (ordered receipt ids) and compare it with the fingerprint the handler took, throwing the existing conflict (409) on difference. **The handler reads the fingerprint before it reads the row**, because the reverse order leaves a window in which a committed receipt change is invisible to both checks. Every receipt-set writer locks the request row first, then changes children, then bumps `updated_at` in the same transaction (lock order is always request row then children). Amount, description, cause and status pins are unchanged. (The ordering is pinned by call-order unit tests; the race itself is not reproduced live.)
6. **Storage gains `existingKeys(keys)`** (batch, key column only, never `read()` as a probe) on both adapters. Submit and PATCH verify every key before writing (400 "did not finish uploading"); this is a typo and never-uploaded guard, not a security boundary: keys are still not bound to the uploader and an unguessable UUID remains the only protection (accepted residual, Phase 5 live check C1). The list DTO carries `available: boolean` from one `existingKeys` call per list, fail-open.
7. **Shared helpers.** `receiptResponse()` in `receipt-storage/index.ts` is the one bytes-streaming `Response` (the four existing copies had identical headers); two reimbursement routes plus the two new ones use it now, the other two copies are B-231 (a scan test allowlists exactly those two). `src/lib/receipt-upload-client.ts` is the single home of the client prepare/upload decision (HEIC, resize, 413 mapping); `ReceiptFileInput` takes a required `uploadUrl`.
8. **Emails.** The treasurer email and the board notice each gain "Receipts: N attached"; no attachments, no file links. Still best-effort after the commit and not a durable-claim path (DECISION-102/103 do not apply; adding a "notified" marker would flip that and return to Phase 2).

**Rationale:** A child table is the smallest shape that stops ten requests becoming ten payments without changing what a payment is; leaving the transaction receiptless keeps the one place that deletes bytes away from the request's files. The one-release compatibility costs one file to delete and removes two failure windows (rolling deploy, rollback). Locking the row and comparing a fingerprint is the only mechanism that also covers a set-valued field; reading the fingerprint first is what makes it sound.

**Impact:** New table and migration (0118 unless taken), `schema.ts`, the carrier/parser/reader modules, two new byte routes, member and admin route changes, a multi-file member form, a Receipts dialog, e2e fixture edits. CLAUDE.md "Expense Reimbursements" bullet is updated at release prep. Follow-ups: B-228 to B-231.

---

## DECISION-131: A typed sticker number is the club sticker's link (narrows DECISION-121's opaque tag code)

**Status:** Resolved
**Date:** 2026-12-19
**Design:** `docs/work-log/2026-12-19-crew-checkin-old-phone.md` (accelerated at the user's request; filed by the orchestrator, not tech-lead).

**Context:** The 2026 stickers' QR codes encode `https://westervillelions.org/t/NNNN` and print NNNN. The crew app compared a typed code with the stored one byte for byte, so typing the printed number never found a scanned stuffy, and "Tag it now" bound the bare number as a second code for the same sticker.

**Decision:** A bare typed number (spaces, dashes, dots and a leading `#` ignored) is stored as that link, padded to four digits. Any sticker-shaped input is resolved within the session to the stored code with the same serial: the current code first, then a retired one; if more than one matches, nothing is resolved. Every other sticker text stays opaque and is kept verbatim. `src/lib/santas-workshop/sticker-code.ts` is the one home of the format; if the club orders stickers in another format, change it there.

---

## DECISION-130: A large payment notifies the board by email instead of waiting for approval; the approval and co-sign surfaces are removed and their data kept

**Status:** Proposed (filed at Phase 3, 2026-11-21; promote to Resolved at Phase 6 after re-reading each factual sentence against QA's "Established" list). Supersedes DECISION-117 in full; DECISION-116 items 1, 3 and 4 (items 2 and 5 stay in force); DECISION-058's over-threshold approval gate and approve/reject pair rule; DECISION-126 item 3 and its over-threshold-waits clause. Extends DECISION-106. Relies on DECISION-082, 099 item 4, 102/103, 114.
**Date:** 2026-11-21
**Design:** `docs/work-log/2026-11-21-large-payment-notification.md` (Phase 1 analyst, Phase 2 architect R1 to R8, Phase 3 tech-lead).

**Context:** Since DECISION-058 an expense, Transfer or Sweep over `disbApprovalThresholdCents` sat `pending` until one `ledger.approve` holder posted it, with later co-signs (117) and an itemized-sweep decision group (126). On 2026-11-21 the user asked to drop the approval requirement and instead send a notification to `board@westervillelions.org` when a large payment is made; expenses, transfers and sweeps all stop going pending, the Approvals page and nav entry go now, and the recipient is `board@` only. No board vote or minute: approved by Chris Henson on 2026-11-21 as the user's decision. Reimbursements already post with no board step (DECISION-106).

**Decision:**
1. **No payment waits.** Every expense, Transfer/Sweep pair and itemized sweep batch inserts `posted`; no code path produces `pending` (source-scan-tested on the four write sites). `pending` stays a legal status that existing rows may hold; the register, the guardrail, reports and the lock table still render and exclude it from posted balances, with copy that points at no removed screen.
2. **One decision, one notice.** `exceedsNoticeThreshold(amountCents, thresholdCents)` in the client-safe `ledger-board-notice.ts` is the only `>` (strictly greater; 0 notifies on every payment). `notifyBoardOfLargePayment()` in `ledger-large-payment-notice.ts` is the only code that sends: after the write commits, one `sendEmail()` to the `BOARD_EMAIL` constant, never an address from input, no cc, no bulk path. Sites: expense, Transfer/Sweep pair (one message), itemized sweep batch (count, total, date and fund names only; the input type has no party, memo or donor), and a paid reimbursement over the threshold. **Only money going out notifies:** income never emails the board. The first QA pass reproduced a large donation notifying (the transactions route called the notifier for every created row); the fix is a `flow === "expense"` guard at the call site, and the notifier input union has no income kind, so no other caller can reach it with income (regression test in the route's unit tests and a Phase 5 e2e case). Out of scope: expenses created from a bank line, split children, dues, and amount edits after posting (a residual measured, not assumed, at Phase 5 check L3).
3. **Best effort, isolated, visible.** The notifier never throws and logs with `console.error`; it returns `not_needed | queued | failed`, carried as a non-persistent `boardNotice` in the 201/200 bodies so the recorder's toast (and the sweep builder's result card) can say so. `queued` includes a `blocked_non_production` queue row; copy says "queued" and "emailed", never "delivered". Nothing records that a notice was sent, so this is not a durable-claim path (DECISION-102/103); adding such a record would trigger that exception.
4. **Escaped, header-safe.** The body is built in `email-compose.ts`; every free-text field (payee, memo, fund names, recorder name) goes through the one `escapeHtml`; the subject is built from integer cents only (`Large payment recorded - $X`); the recorder is shown by `displayDeciderName()`, never an email address. Wording: "recorded", "posted", "No approval is needed".
5. **Surfaces removed, data and shared helpers kept.** Removed: the Approvals page, approve/reject/co-sign routes and libraries, `boardApprovalPredicate`/`boardDecisionPredicate`, `getPendingApprovals`, the dashboard pending badge, the nav entry (the proxy rule goes with it, DECISION-082), the approver email. Kept: `ledgerTxnCosigns` and every decision column in `schema.ts` (a `drizzle-kit push --force` would drop them otherwise), `lockDecisionGroup()` (void of a batch), `classifyDecisionGroup`, `displayDeciderName`, `BOARD_MINUTE_MAX_LEN`, `ledger.approve` (budget approve/unlock; description narrowed), `safeCallbackPath()`, `RejectReimbursementDialog`. No migration; `disbApprovalThresholdCents` keeps its name and is relabelled "Large payment notice threshold" (and now documented as "more than", which is what the code always did; the old "at or above" copy was wrong). `/admin/ledger/approvals[...]` is a 307 to `/admin/ledger` (measured at Phase 5 check L1: Next applies it before the proxy, signed out and signed in, with no sign-in bounce). **The 307 preserves the query string**: Next keeps it, so an old emailed `?txn=x` link lands on `/admin/ledger?txn=x`, where nothing reads the parameter (harmless). The design's earlier sentence that the query is dropped was wrong. The void-block code `pending_use_reject` becomes `pending_legacy`.
6. **New rows carry no `approved_at`.** The stamp means a human approved; the unconditional `approvedAt` guards (DECISION-099 item 4, 106, 114) are unchanged, so existing approved rows stay locked and new large payments are recorder-editable until reconciled.
7. **Deploy gate.** Leftover `pending` rows are decided in the current app before the push by a non-recorder `ledger.approve` holder; the count must be 0 before and after deploy. A straggler created by the old deployment is handled by instant rollback (safe because no migration ships and `schema.ts` is untouched), never by hand SQL or a "post leftovers" write path.

**Rationale:** The control is replaced by a trace, as the user chose; the cheapest honest way is to stop writing `pending` and send one escaped message, and the cheapest safe removal is to delete write paths and surfaces while leaving the schema alone so rollback and history survive. Keeping the helpers other code still imports avoids breaking void, budgets and sign-in. Putting the threshold comparison in one pure function lets the sweep preview and the notifier agree by construction.

**Consequences:** A recorder can post any amount, including to themselves, with only an email as a trace (the self-decision refusal is gone). Payments just under the threshold never notify. Whether a queued notice reaches the board in production is believed, unmeasured until the first real large payment after deploy (Phase 5 check L2 records the dev rate; the orchestrator reads the queue status after deploy). A recorder who does not read a `failed` warning leaves nobody told (believed rare, unmeasured). There is no reader for past board decisions (B-217 draft; dropping the table and columns stays B-159). Board members removed from the `board@` Google Group stop receiving notices.

**Impact:** new `ledger-board-notice.ts` and `ledger-large-payment-notice.ts`; `email-compose.ts` builders replaced; `transactions/route.ts`, `reimbursements/[id]/route.ts`, `ledger-sweep-batch.ts`, the `ledger-sweep.ts` carrier, settings form/guide copy, `permissions.ts` (nav entry, `LEDGER_APPROVE` description), `next.config.ts` (two 307s), register/lock/guardrail/report copy; deletions per the work-log; CLAUDE.md edits per its Phase 3 list; release notes at ship.

---

## DECISION-129: A Santa's Workshop session is cloned through the existing create path, with every uncopied field read from the source row on the server and written through an explicit column allowlist

**Status:** Resolved (2026-11-04: clone shipped as v1.100.5, Phase 5 PASS, Phase 6 SHIP WITH NOTES; item 4 completed by v1.102.0, scenes Slice B). Item 6 stays believed, unmeasured until it is tried with a real Zeffy form.
**Date:** 2026-11-04
**Design:** `docs/work-log/2026-11-04-session-clone.md` (Phases 1 to 6); scenes copy in `docs/work-log/2026-11-04-group-photo-scenes.md` (Slice B).

**Context:** After the first practice run the user asked to clone a session's setup "minus the pictures", choosing a new Zeffy form and practice or real.

**Decision:**
1. Clone is `cloneFrom` on `POST /api/admin/santas-workshop/sessions`, not a second route, so token minting, retention defaults and the audit row exist once. The create path is one transaction (session row and `created` audit row).
2. The read and write column lists are explicit and scan-tested; the worker-code, collage-token, Zeffy and stamp columns are never loaded or written. The Zeffy form is connected afterwards on the Connect page.
3. Quota follows the new kind unless the kind is unchanged; the frame file prefix is never copied (the default derives from the new slug); the crew-closes and purge dates copy only when the pickup date is unchanged. The form always opens on Practice.
4. Clone core never writes `sw_scenes` itself. Since v1.102.0, an "Include the N scenes" checkbox (default on, shown only when the source has scenes) calls `copyScenes(tx, …)` from `scene-admin.ts`, the only writer of scene rows, inside the clone transaction; a failed copy creates no session.
5. Purged and closed sources are allowed, because neither purge nor reset writes any copied column (`retention.ts`; QA check 5-2 cloned a force-purged source).
6. The claim that a duplicated Zeffy form needs no re-mapping is believed, unmeasured (QA check 5-3 needs a real form). Measure it the first time a session is cloned onto a duplicated Zeffy form.

---

## DECISION-128: Santa's Workshop group-photo scenes: the public collage carries admin-typed scene title and caption for scenes that have an approved picture, and nothing else

**Status:** Resolved (2026-11-04, Slice A shipped as v1.101.0; Phase 5 PASS on re-verification, Phase 6 SHIP WITH NOTES; real-phone offline and iOS checks still open, tracked as B-212). Proposed at Phase 3, 2026-11-04. Amends DECISION-125 (item 3: the public collage DTO and "every sentence is a fixed string") and DECISION-121 (item 6: what a crew response may contain). Reopens, narrowly, the 2026-10-12 "no multi-scene book" ruling for a free session-level storybook that is a print-styled page.
**Date:** 2026-11-04
**Design:** `docs/work-log/2026-11-04-group-photo-scenes.md` (Phase 1 analyst, Phase 2 architect R1 to R14, Phase 3 tech-lead T1 to T10).

**Context:** The practice test asked for preset titles and text for each staged group photo. A scene is a session-level section (title, caption) with an order; a group photo holds only an optional reference to one. The public collage must present the storyline, which makes it carry admin-typed prose for the first time, against the documented rule that its DTO is "a photo id and a kind only".

**Decision:**
1. New table `sw_scenes` (session-scoped configuration, `ON DELETE CASCADE` from the session) and nullable `sw_photos.scene_id` (`ON DELETE SET NULL`). No new permission: `santas_workshop.manage` (held by `admin` and `board_member`) authors scenes; the crew code can choose a scene on a group upload and read its own session's scene list, and can never create, edit or delete scene text. No new dependency.
2. The public DTO grows exactly one type, `CollageScene { title, caption, tiles }`, present only for scenes with at least one picture that `decidePhotoAccess({ kind: "public" })` already approved. `CollageTile` stays `{ id, kind }`. No scene id, count, position or timestamp is public. Scenes are grouped after the single approval pass from its output only (`decidePhotoAccess(` appears once in `collage-queries.ts`); `decidePhotoAccess`, `PhotoFacts`, `photoFactsFrom` and the photo door are unchanged and `sceneId` is not a visibility fact. `pending` and `removed` return no scenes before the scenes query runs.
3. Scene text is plain text (title 1 to 60, caption 0 to 280, at most 20 per session), validated server-side in one module (`scene-input.ts`) for create, update and copy; it rejects email-, link- and 7+-digit-shaped text, is rendered only as React text nodes (never in `alt`, `title` or metadata), and is never written to the audit log (ids and counts only).
4. The crew picks, never types: the group-photo route parses a UUID and the scene is resolved inside the INSERT; an unknown, deleted, foreign or malformed id stores no scene and returns the identical response (no enumeration signal), and a delete racing an upload never fails the photo (retry once on `23503`).
5. Text edited after publish is live at once; the review-before-publish gate covers pictures only. Accepted: the same holders can already hide, unhide and publish.
6. Retention: scenes are club copy; the personal purge does not touch them; the public purge leaves the rows and the collage serves none (state `removed`); practice reset keeps them. **Accepted residual:** an admin who types a family name into a scene leaves it in the database after the purge; the editor warns, and the retention card must not claim every typed word is gone.
7. Storybook (Slice C): `/santas-workshop/c/[token]/book`, a second Server Component over `getCollage()`'s approved view, reading `view.scenes` only (no "Other" page, never portraits or check-in photos); images through the one photo door at the `full` variant; non-live or scene-less redirects to the collage; same token, `noindex`, no-referrer, `force-dynamic`. No PDF library (client generation risks phone memory; server generation would be a second reader of photo bytes). The privacy page gains "A copy you save stays on your device."

**Rationale:** The smallest structure that gives Howard a storyline is a pointer from photo to scene, with grouping done after the visibility decision so a scene can never reveal a photo, count or title the door would refuse. Letting the crew only choose keeps public prose behind `santas_workshop.manage`, not behind a code shared by many phones. The tradeoff named out loud: the collage's "nothing typed by a person" guarantee becomes "nothing typed by a person except two bounded fields from one table", enforced by build-failing scans rather than convention; and the review gate does not cover text, which we accept because the same holders can already publish.

**Unmeasured (rule (a)):**
- *"Deleting a scene is cheap without an index on `sw_photos.scene_id`"* is believed, unmeasured (hundreds of photos per event). Live check L2 times a delete on a practice session.
- *"The `23503` retry plus the in-statement sub-select leaves no failed upload under a racing delete"* is believed, unmeasured. Live check L2 records failed uploads in a 20-upload race (expect 0).
- *"Browser Save as PDF produces a usable book on iPhone Safari"* is believed, unmeasured. Live check L7 records it on a real device.

**Accepted residuals and the checks that record them:** (i) admin-typed public prose can contain a name the validator cannot detect: live check **L5** records how many of ten name-shaped titles are accepted (expect 10 of 10, by design) and how many of ten contact-shaped strings are rejected (expect 10 of 10). (ii) A scene id unknown, deleted or foreign must be indistinguishable to a crew device: live check **L1** records the number of distinguishable responses (expect 1). (iii) No scene text before publish or after the public purge: **L4** records the matches (expect 0).

**Impact:** New `scene-contract.ts`, `scene-input.ts`, `scene-queries.ts`, `scene-admin.ts`; migration (number re-derived at Phase 4 start, likely 0117); `schema.ts`; `collage-contract.ts`, `collage-queries.ts`, `crew-contract.ts`, `photo-service.ts`, `session-log.ts`; admin scenes card, photos-page reassign, crew scene picker, collage storyline sections, Slice C book route. `collage-contract-no-pii.test.ts` is amended to an allow-list plus a parity property test; `crew-contract-no-contact.test.ts` gains the `CrewScene` holder test and a no-write scan. CLAUDE.md (collage, crew and retention bullets) is updated at ship time.

---

## DECISION-127: The Activity fund is displayed as "Public Funds" by changing the stored name only, read through one labels module

**Status:** Resolved for Increment 1 (2026-10-17, v1.99.0; each factual sentence re-read against QA's Established list in `docs/work-log/2026-10-17-itemized-sweep-inc1-rename-and-mirrors.md`; items 2, 3, 4 and 5 amended as marked below and the Phase 5 results recorded in the Shipped note). Companion DECISION-126 was Resolved at the B-172-wide Phase 6 (2026-10-19, v1.100.0); Increments 2a and 2b change nothing in this decision, and the lump-era copy its Shipped note describes was removed when the lump sweep was retired (DECISION-126 item 9).
**Date:** 2026-10-17
**Design:** `docs/work-log/2026-10-16-itemized-sweep-public-funds.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead, Increment 1). Companion to DECISION-126.

**Context:** The user decided on 2026-10-12 that the Activity fund is called "Public Funds" (the Lions International "Activities account"). The literal "Activity Fund" is in about 15 non-test `src` files (31 including tests): two pure policy files that build refusal reasons without database access, about five exported warning constants the move and delete dialogs read, two guardrail messages, the transaction form, the register page, and four Treasury guide sections. The register subtitle and three badges also print the raw fund `kind` ("activity fund"). Renaming only the stored name would fix the headings and leave every one of those strings contradicting the page.

**Decision:**
1. **Stored name only.** `ledger_funds.name` changes; `kind = 'activity'` and slug `activity` never change (both are consulted by `ledger-transfer-policy.ts`, `ledger-fund-move-policy.ts`, the budgeting routes and the category fund-kind column).
2. **One client-safe labels module, `src/lib/ledger-fund-labels.ts`:** `FundLabels` (kind to display name), `DEFAULT_FUND_LABELS` (fallback only; `activity` defaults to "Public Funds"), `buildFundLabels(rows)`, `fundLabel(kind, labels)`, `fundKindBadge(kind)` (a static kind noun, "Public" for `activity`, used wherever the raw kind was printed), `fundExplainer(kind, labels?)` (the one-sentence "Lions International Activities account" copy, UI text only). `ledger-fund-labels-queries.ts` exports `getFundLabels()` (one query, request-cached) for the two pages that have no fund rows in hand (the Treasury guide and Settings).
3. **Pure policy functions take descriptors, not a database.** `FundRef` gains an optional `name`; the denial reasons in `checkTransferDirection()` and `checkFundMove()` are built from `source.name` / `dest.name`, falling back to the default. No signature churn and the mutual-exclusion test is untouched. The exported warning constants in `ledger-correction.ts` become functions of `FundLabels`, `buildMoveWarnings()` gains an optional `labels` input (shipped optional, not required as first designed: it falls back to the defaults, and the Move preview query passes the real labels), and `guardrails()` takes an optional `fundLabels`.
4. **A scan test makes it one source.** `fund-name-literal-scan.test.ts` fails on a capital-A `Activity` or a case-insensitive `activity fund(s)` in string literals and JSX text across the ledger surfaces (comments stripped, a short allowlist, a negative control); it also fails if the register subtitle renders `{fund.kind} fund`. Test files and e2e fixtures are exempt because they carry stored-name fixtures. **Amended at Phase 6 (delivered under N2 in v1.99.0, not deferred to B-198):** the scan also bans the literal `Public Funds` outside `ledger-fund-labels.ts` (comments stripped, test files exempt, with a negative control covering string, JSX and template shapes), so a hard-coded replacement fails the build as the old name does. The two strays it found (`category-merge-dialog.tsx`, the `donor_not_applicable` message in `transactions/route.ts`) now read the stored name. The scan allowlist is empty.
5. **Production is renamed by the user in the audited fund editor** (`PATCH /api/admin/ledger/funds/[id]`, `LEDGER_MANAGE`, writes a `fund_updated` audit row), as a release-checklist step right after deploy. No migration rewrites the existing row. Fresh installs seed "Public Funds": the literal in the original fund-seed statement (`0044`) changes, which is a no-op everywhere that statement already ran (`WHERE NOT EXISTS`). Until the rename every string reads the stored "Activity Fund", so the app is self-consistent in the window (apart from the static kind badge "Public" on the budgeting pages, which reads "Public" beside "Activity Fund" until the rename). **Amended at Phase 6:** the app does not prompt for the rename; the release notes (`docs/release-notes/v1.99.md`) and the post-deploy checklist state the step (Public Funds register at `/admin/ledger/activity`, Edit fund), and nothing else tells the treasurer to do it.
6. **No `description` column.** `ledger_funds` has none; the explanatory sentence is static UI copy from the labels module, shown under the register heading and in the guide.

**Rationale:** A hard-coded replacement ("Public Funds" in 15 files) would be consistent after the rename and wrong before it, and would have to be redone the next time the club renames anything. Reading the stored name means the one human action (the fund editor) changes the whole product at once, and the scan test turns a future stray literal into a failing build instead of a review comment. The cost is a prop (`labels`) on five guide sections and a required argument on `buildMoveWarnings()`; `tsc` finds every caller.

**Unmeasured (rule (a)):**
- *That nothing outside `src` text renders the old name* (emails, the printed Treasury guide, release notes, CLAUDE.md, `docs/`) is believed, unmeasured; the scan covers source only. Documentation is updated by hand at ship, and Phase 5 check **S2** loads the register, approvals, move dialog, categories, reports, entity detail and guide pages against a dev database whose fund has been renamed through the fund editor, and records the count of rendered "Activity" occurrences (expect 0).
- *The e2e suite still reads "Activity Fund"* in seven specs because the dev database keeps the old stored name; they are corrected in Phase 5 to resolve the name from the database rather than a literal. **Resolved:** the seven specs resolve the name through `e2e/helpers/fund-names.ts`, which reads the stored name with the app's own `buildFundLabels()`.

**Impact:** New `src/lib/ledger-fund-labels.ts`, `src/lib/ledger-fund-labels-queries.ts`; changed `ledger-transfer-policy.ts`, `ledger-fund-move-policy.ts`, `ledger-correction.ts`, `ledger.ts`, `ledger-fund-move-queries.ts`, `transaction-form.tsx`, the register page, `ledger-entity-detail.tsx`, `reports/page.tsx`, `pay-reimbursement-dialog.tsx`, `ledger-settings-form.tsx`, five guide sections and the guide page; changed original seed literal in `0044_ledger_books.sql`. Follow-up: none.

**Shipped (Increment 1, v1.99.0, 2026-10-17; established by QA unless marked):**
- *S2 observed.* Renaming the dev fund to "Community Money" and loading 20 pages rendered "Activity" **2** times on the first run, both the Budgeting kind badge (`fundKindLabel` capitalised the raw kind); fixed by `fundKindBadge()` at both call sites and pinned by `fund-kind-badge-scan.test.ts`; after the fix both Budgeting pages render 0 (kind badges `Administrative` / `Public`). The one other word on Compliance, "partisan activity", is unrelated.
- *Production state at deploy (orchestrator read, 2026-10-17).* Every Club `activity`-kind category is **inactive** in production (14 of 14, the 2026-08-08 retire-unused pass, `scripts/deactivate-unused-categories.ts`). Migration 0115 filters the Foundation side on `is_active = true` and the Club side on name only, so both Club pairs (`Public donations`, `White Cane`) link on deploy even though the Club categories are inactive; the gift form picks from active categories only, so no Public Funds income category is pickable until the treasurer reactivates the ones she uses. This is pre-existing and not caused by the rename; the release notes say so. A Club `Zeffy Donations` category exists inactive and unmirrored (the treasurer chooses its counterpart when reactivating it, before Increment 2b).
- *Seed.* Migration 0115 is a one-shot: a `category_mirrors_seeded` marker row in `ledger_audit_log` guards it, so a replay never re-links a pair the treasurer cleared (S1: 3 of 3 replays stayed cleared, marker stayed at 1 row).
- *Lump-era copy.* The counterpart and the Foundation-bound hint say plainly that today's lump sweep ignores the counterpart (N1, `LUMP_SWEEP_NOTE` in `ledger-category-mirror.ts`); nothing in Increment 1 reads `mirrors_category_id` except display and the category write guard.
- *Deviations from the design.* `buildMoveWarnings()` `labels` and `fundExplainer()` `labels` shipped optional; the transaction-form pages build a `mirrorHints` record from `loadMirrorProjections()` (no new route).

---

## DECISION-126: Itemized sweep: a batch is one Public Funds expense leg plus N Foundation copies; the leg's id is the batch's identity; elimination is by marker, not by changing the fund model

**Status:** Resolved (2026-10-19, v1.100.0; promoted at the B-172-wide Phase 6 after each factual sentence was re-read against QA's Established list in the 2a and 2b work-logs; all ten items are delivered across Increments 1, 2a and 2b; items 1, 3, 4, 5, 6, 9 and 10 as amended below). Amendment trail: items 1, 3, 4, 5 and 6 amended 2026-10-19 by the Increment 2a Phase 3 confirmation (`docs/work-log/2026-10-17-itemized-sweep-inc2a-sweep-batch-core.md`, A1, A5, A6, A9, A10); items 6 and 9 further amended by the Increment 2b Phase 3 confirmation (`docs/work-log/2026-10-17-itemized-sweep-inc2b-sweep-batch-ui.md`, rulings B5 and B13); items 4, 9 and 10 amended at the Phase 6 re-read (2026-10-19), marked "(amended 2026-10-19, Phase 6)". **Item 3 and the over-threshold-waits-for-approval clause are superseded by DECISION-130 (Proposed, 2026-11-21); item 10 survives for historical rows; items 1, 2, 4 to 9 stand.** **Items 1 (the leg's board minute), 5 (the typed bank amount as a confirmation) and 6 ("with a required reason") are amended by DECISION-133 (Resolved, 2026-12-21).**
**Date:** 2026-10-17
**Design:** `docs/work-log/2026-10-16-itemized-sweep-public-funds.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead; increments in `2026-10-17-itemized-sweep-inc1-rename-and-mirrors.md`, `...-inc2a-sweep-batch-core.md`, `...-inc2b-sweep-batch-ui.md`). Amends DECISION-058 (the pair rule generalizes to a decision group), DECISION-116 item 3 and DECISION-117 item 5 (`lockDecisionPair()` becomes `lockDecisionGroup()`). Reads DECISION-082 (derive, never mark), 099 item 4 and 106 (the `approvedAt` guards stay unconditional), 109 and 112 (the two policies stay unmerged; Move's prior-year refusal is untouched), 114 (refuse what hides a sent statement, warn on what restates one), 116/117 (one decision write path).

**Context:** A sweep today is one Transfer/Sweep pair: one Public Funds expense leg and one anonymous lump Foundation income leg (DECISION-058). The Foundation is the receipt issuer, yet its donor history, acknowledgments queue and 990 prep never see the gifts that make up the lump. The user decided (2026-10-12) that every online dollar lands in Public Funds first and the Foundation's share is swept, so the itemized sweep is the normal path, and (2026-10-16) that the Foundation copy carries the original gift date and that the club sends the written acknowledgment from the portal.

**Decision:**
1. **Shape.** A batch is the Public Funds expense leg (keeps a fresh single-row `transfer_group_id`, the **sweep date**, the board minute and the derived status) and N Foundation income rows (`transfer_group_id NULL`, the **gift date**, each with write-once `swept_from_txn_id` and `sweep_leg_txn_id`, both `ON DELETE RESTRICT`, the former in a partial unique index over non-rejected rows). There is no Foundation credit row (the N copies are the Foundation's side of the one bank credit) and no batch table; "swept", "copy", "source" and "batch" are derived from those columns, never marked. Constraint and index names are explicit and 63 characters or fewer; the migration is idempotent. **(amended 2026-10-19)** The leg's `category_id` is the Club expense category `Transfer to Foundation`, seeded **inactive** so no ordinary form can offer it (the picker lists active categories only) and found by name with a null fallback; the fund report still shows a deactivated category that has posted actuals (`ledger-queries.ts` lines 843-860), so Public Funds gets a labelled line. A copy's category is its Club category's mirror target; `Transfer from Club` is never used by a batch and never a fallback. The leg's memo is generated (`Itemized sweep: N gifts`), never free text.
2. **Elimination.** The leg keeps its `transfer_group_id`, so every existing roll-up that excludes transfer legs (giving, 990 prep, gross receipts, category queries) still excludes it. The copies carry none, so they reach the Foundation's 990 prep, gross receipts, donor history and acknowledgments worklist, which the lump never did. Any cross-entity income sum excludes copies through the one fragment `notSweepCopy` in `ledger-sweep-link.ts`; a scan fails any other spelling. A Club row that was swept stays Club income.
3. **One decision write path, generalized.** `decideTransaction()` remains the only code that approves or rejects. `lockDecisionPair()` becomes `lockDecisionGroup()` (select `id = X OR transfer_group_id = group(X) OR sweep_leg_txn_id = X`, `ORDER BY id`, `FOR UPDATE` or `FOR SHARE`), and one pure `classifyDecisionGroup()` returning `single | pair | sweep_batch | fault` replaces the two copies of the "exactly two legs" count. Approve stamps the leg fully and sets the copies to `posted` with the final board minute only (no `approved_at` on a copy); reject rejects every row. Two pinned UPDATEs, each count compared with the locked count, the existing rollback sentinel. A decision keyed on a copy id is a fault: decide answers 400 `decide_the_batch`, co-sign 409 `not_board_decision` **(amended 2026-10-19)**. Co-sign stays keyed on the leg.
4. **Locks.** New derived lock kinds `sweep_batch`, `swept_copy`, `swept_source` precede `transfer_leg`. Amount, date, category, fund, bank account, flow, delete, split and move are refused on all three. On a copy only the donor link and the memo may change; on the source and the leg nothing (the copy is the single editable truth about the donor). **(amended 2026-10-19, Phase 6)** On a copy the server allows the donor link and the memo; 2b exposes only the donor link (B-201). The swept-copy move block lives in `moveBlockKind()`, not in either direction policy; the two policies stay unmerged and the mutual-exclusion test stays true. **(amended 2026-10-19)** `editLockKind()` is unchanged (it disables Edit and Delete outright, which must stay available on a copy for donor and memo); the sweep locks are `sweepLockKind()` and `sweepEditAllowance()`, called by the PATCH, DELETE and split routes through one server loader. `moveBlockKind()` gains `swept_copy` only: a swept source needs no move block because `checkFundMove` allows no move out of `activity`, and a unit test pins that, so a future cell fails the test and forces the block.
5. **Total.** Derived from the locked source rows; the typed bank amount is a confirmation that must equal it exactly (no tolerance, no plug). One claim per source under `FOR UPDATE` in id order, the partial unique index as backstop (a violation maps to a typed 409 naming the rows). Cap 200 rows. **(amended 2026-10-19)** A derived total above the integer column's maximum is refused (`total_too_large`); the destination fund is resolved from the database (the one active charitable fund of the donations-deductible entity), never from the client.
6. **Period verdict per copy** (`sweepCopyPeriodVerdict`): gift date in the current fiscal year at `ledger.record`; in a prior fiscal year only at `ledger.manage` with a required reason; refused when the Foundation's filing for that year is `filed`; refused when after the sweep date; a month whose statement was already sent is a warning and an audit field, never a refusal. A batch may span fiscal years (one bank movement, not one period). **(amended 2026-10-19)** "Filed" means a Foundation `ledger_filings` row with `agency = 'IRS'` and `status = 'filed'` for the gift's fiscal year; an absent row is not filed (migration 0048 seeds FY2026 only), an accepted residual recorded by S13. The leg's own date gets the same prior-year tier test. **(amended 2026-10-19, 2b)** A sweep date after today (the Eastern date) is refused 400 `future_date` by the shared request parser, so preview and create agree; back-dating stays allowed. Recorded by **S21**.
7. **Category mirror.** `ledger_categories.mirrors_category_id` (nullable self-FK, `ON DELETE SET NULL`) is set only on a Club Public Funds income category and points at an active Foundation charitable income category. The Foundation category is the only source of the receipt flag and `counts_as_giving` on a copy; on a mirrored category those two flags are read-only (a typed 400); the Club category keeps its own editable `form_990_line` because the Club files its own return. A category without an active mirror is not sweepable. The seed links only unambiguous pairs by name, once, guarded by an audit-log marker so a replayed deploy never re-links a pair the treasurer cleared.
8. **Receipts follow the issuer.** A copy of a gift whose original already has a sent acknowledgment is excluded from the pending-acknowledgments worklist and the acknowledge route refuses it (409), by one shared predicate; the sent row is never touched.
9. **No new `FEATURES` key.** `ledger.record` builds and posts, `ledger.manage` voids, closes out and edits mirrors, `ledger.approve` decides. Void is a dedicated audited route that refuses an approved, reconciled, matched or receipted batch; the `approvedAt` guards stay unconditional. The lump-sum sweep mode is closed (`use_sweep_batch`), closed in v1.100.0. **(amended 2026-10-19, Phase 6)** The void refusals as shipped also include a pending batch (`pending_use_reject`: reject it from Approvals), an already-rejected batch (`already_rejected`), a batch whose leg is dated in a prior fiscal year (`prior_fiscal_year`) and a batch holding a gift in a year the Foundation's IRS filing marks filed (`period_filed`), per ruling 7 and A7; an approved batch is not voidable in v1 (B-192). **(amended 2026-10-19, 2b)** Exactly: `handleTransfer` answers 400 `use_sweep_batch` for any direction `checkTransferDirection()` resolves to `mode: 'sweep'`, before the board-minute and bank-account checks, writing nothing and notifying no one; the sweep-only code (the board-minute requirement, `destCategoryId`, the `Public donations` fallback) is deleted; a same-fund Transfer is unchanged in every observable way; the transfer policy still returns `mode: 'sweep'` because the batch module uses it as its direction gate; a pair sweep recorded before the refusal stays decidable, co-signable and listed (only creation closes). Recorded by **S15**.
10. **Rejected batches keep their copies as `rejected` rows** (like every rejected row); the partial unique index excludes them, so the sources are claimable again with no cleanup write. A source with a rejected copy cannot be hard-deleted (a typed 409 says why). **(amended 2026-10-19, Phase 6)** A rejected copy stays in the Foundation register and in a donor's history, and until B-207 lands the donor page counts it (and a pending batch's copies) in Total Giving: consumers that show history must filter on `status`. This is the residual cost of keeping rejected rows, display only; acknowledgments, the worklists and every roll-up already require `posted`.

**Rationale:** The alternatives that look simpler each fail one invariant. A batch table needs a status and a total kept equal to its rows (a fourth writer inside the decision helper). A Foundation credit row doubles the fund and bank balance. Reusing `transfer_group_id` on the copies hides them from the very roll-ups the feature exists to feed. A pointer on the source would make a sweep UPDATE rows a Club reconciliation session may own. Pointers on the copy alone mean a batch writes no source row at all. The cost accepted is two columns on the widest table (every `LedgerTransaction` projection gains them; `tsc` finds them) and a one-row transfer group, which the firewall counter already ignores because it needs two fund kinds in a group.

**Measured (rule (a); observed in Phase 5, 2026-10-19, by QA in the 2a and 2b work-logs; the design's "believed, unmeasured" wording is retired for these):**
- *Two concurrent batches over one source.* **S3** over HTTP: 19 of 20 passes gave exactly one 201 plus one 409 `rows_claimed`, and a second run gave 6 of 6; the one miss was a Neon pooler connection reset, with exactly one live copy in the database. **S18** repeated it: 10 of 10 API races (201 plus 409, one leg). Global check over every row on the branch: 0 sources with more than one live copy, 0 copies with `approved_at`.
- *A decision never leaves a batch half decided.* **S4** approve against reject, 20 of 20 passes, batches with mixed statuses: 0.
- *An approved batch's copy refuses amount, delete and move but accepts a donor change.* **S5** observed the three refusals and the one success on posted, approved and rejected batches; the lock codes (`sweep_batch` on the leg, `swept_copy` on the copy with the memo still 200, `swept_source` on the source) held in all four batch states, and a rejected source is freed (amount PATCH 200, DELETE 409 `sweep_history`).
- *`drizzle-kit push` and the new objects.* **S6**: the push output never names the sweep index, the two self-FKs or the closeouts table. (A different finding, B-200: the push drops ten migration-only indexes on a dev branch; production was read and holds all ten.)
- *Aged-funds warning on back-dated copies* (accepted residual on a money invariant, a warning and never a block). **S7**: the Club fund read $84.52 before and after each batch; the Foundation showed no warning under the headroom and a warning at the exact $1,500 overshoot (the positive control), so the warning fires at the arithmetic boundary and not earlier.
- *A posted batch leaves giving, the Club's 990 prep and the firewall counter unchanged and adds exactly the batch total to the Foundation's gross receipts.* **S8** observed exactly that, and a pending batch changed nothing until approved.
- *A June gift swept in July restating a sent statement.* **S10**: the month is listed with the dollar change and nothing is refused.
- *A mirror re-pointed or cleared between review and create.* **S11**: the copy is filed under the counterpart current at create time, and a cleared counterpart is refused 409. **S20**: 5 of 5 changed-list passes wrote 0 rows.
- *`period_filed` protects only years the tracker knows about* (accepted residual: an absent filing row reads as not filed). **S13**: allow with a reason when there is no filing row or the status is `in_progress`, 409 `period_filed` when `filed`. The residual is real and is told to the treasurer in the release notes; B-208 adds the same sentence to the review.
- *A double click or a slow create never produces two batches or a false "failed" screen.* **S18**: page double click 10 of 10 (one request, one batch, no failure text); lost-response replay 3 of 3 (neutral panel, one leg, no retry button). **S21**: a sweep date after the Eastern today is refused `future_date` from preview and create, back-dating is allowed.

**Still unmeasured (rule (a)):**
- *Production latency of a pending create* (**S19**). Observed on the 16-approver dev branch: 10.9, 11.7 and 12.1 s through the API and 15.7 s through the page, no timeout, against `maxDuration = 60`; production, believed shorter, is unmeasured. The first production batch over the threshold records it (release notes, checklist item 5; B-202).
- *The live 8 p.m. Eastern boundary of `future_date`.* Proved through the real parser only; a live server clock cannot be moved. Believed correct, unmeasured.

**Impact:** Schema (Increment 2a): `swept_from_txn_id`, `sweep_leg_txn_id`, the `ledger_sweep_closeouts` table and one inactive seed category (`Transfer to Foundation`); (Increment 1): `mirrors_category_id`. New `ledger-sweep.ts` (client-safe carrier), `ledger-sweep-link.ts`, `ledger-sweep-batch.ts`, `ledger-approval-notify.ts`, routes under `src/app/api/admin/ledger/sweep-batches/`, the builder, review, void and closeout components. Changed: `ledger-board-decision.ts`, `ledger-approval-decision.ts`, `ledger-cosign.ts`, `ledger-approval.ts`, `email-compose.ts`, `ledger-approval-queries.ts`, `ledger-queries.ts`, `ledger-transaction-lock.ts`, the PATCH, DELETE, split and acknowledge routes, `handleTransfer`. Follow-ups: B-190 to B-208 (B-190 and B-194 rode inside Increment 2; B-206 to B-208 are the Phase 6 notes).

---

## DECISION-125: Santa's Workshop retention, visibility and the practice/real asymmetry

**Status:** (item 3 amended by DECISION-128: the public collage DTO also carries admin-typed scene title and caption for scenes with an approved picture) Resolved (2026-10-13, Slice 5 delivered the retention engine and practice reset; the S5-D1/D2 fixes are implemented and QA re-verification was in progress when this was filed; the chair/board nod and three other lines stay unmeasured, below)
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 1 retention and dry-run tables, Phase 3 "Retention and purge"). Relates to DECISION-120 (the public sign-up page): the session's dates and windows are copied once from `WORKSHOP_2026` by the "New session" form, and the session row carries no `is_public` column, so DECISION-120's database-free page is unchanged. Live checks named SW-Ln are row Ln of that work-log's Phase 5 live-check table (not DECISION-120's L1 to L5).

**Decision:**
1. **Retention.** Parent and child personal data (parent name, email, mobile, child first name, snack, care note, note to Santa, raw form answers, pickup notes, the stored webhook snapshot) and **check-in photos and superseded retakes** are removed 30 days after pickup day. Portraits and published group photos stay through **January 31 of the following year** (printed frames carry the collage QR for years), after which the collage shows "These photos have been removed" and the family page the same. Both dates are columns on the session (`purge_personal_on`, `purge_public_on`), defaulted by `defaultRetention(pickupDate)` and editable by an admin. **For the 2026 event (pickup Dec 20) they are Jan 19, 2027 (personal) and Jan 31, 2027 (public), and the retention mechanism is a manual reminder for each of those two dates**, because no cron exists.
2. **Purge is an admin action** (`santas_workshop.manage`; no cron exists in this project), delivered in Slice 5 as `getRetentionPreview`, `purgeSession` and `resetPracticeSession` in `retention.ts` over a pure `retention-policy.ts`. It has two scopes, **`personal`** and **`public`**, each resumable and time-boxed per request. Eligibility is computed on the server, not by a disabled button: the session must be `closed` and the Eastern date on or after that scope's date, **or** the request carries `force: true` with a typed `reason`, which is stored in the purge audit row and is **the only free text in `sw_session_log`** (the dialog tells the admin not to type family names). Each photo is deleted from the store first (a 404 counts as success), then a pinned UPDATE stamps `purged_at` and nulls the keys; only when no photo of the scope remains does one transaction null the personal columns. **Tombstones are kept:** Zeffy payment id, item key, tag code, family token, state timestamps and stuffy name, so a stale Sync cannot resurrect people and a printed QR still resolves to the "removed" page; a payment for a purged order is refused. **The photo door refuses every photo once `public_purged_at` is set, and check-in photos once `personal_purged_at` is set.** Each step writes an `sw_session_log` row of counts with no personal fields.
3. **Photo sharing is opt-in.** An absent, false, blank or unrecognized answer means no. It governs only the public collage. A non-consenting stuffy's portrait is withheld from the collage but still appears on its family page and in its frame: **the family sees its own current, unhidden portrait before the publish batch; publish gates only the public collage and the collage link** (S5-D1; the printed frame already shows the portrait at pickup). **A hidden portrait is withheld from every non-admin surface, including the family page and the frame zip.** Group photos are unpublished until an admin reviews them and publishes; any photo can be hidden at any time; check-in photos are never public, never in the zip, never on a family page.
4. **Practice versus real.** A session's `kind` is fixed at creation (no update path, rejected by the validator). Only practice sessions can be reset (server-checked, `403 practice_only` otherwise) and only practice sessions allow a crew revert; real sessions have the dated purge and an admin revert with a reason, **never reset, and `purged` is terminal for them**. **Practice reset** (Slice 5) deletes the bytes and the order, stuffy, event and photo rows immediately, returns `status` to `draft`, clears both purge markers and the publish stamp, and keeps the configuration (windows, Zeffy mapping, dates, worker code and version), so the drill is restartable (S5-D2). Practice collage and family pages are noindex with a PRACTICE banner, and practice frames carry a PRACTICE band.

**Rationale:** The check-in photo is a condition record for the loss-or-damage acknowledgment, so it is kept as long as a dispute is plausible and no longer; personal contact data is needed only for lost-tag, damage and unclaimed-stuffy follow-up. Public portraits outlive the weekend because the printed QR does. Without a cron, an admin action with a server-computed date (or an explicit, reasoned `force`) and a manual reminder is the smallest control that cannot be bypassed by a UI edit; it is a process control, not an automatic one. Tombstones trade a few opaque ids for a guarantee that purge is not undone by the next Sync. Asymmetry between practice and real is what lets the dry run be repeated while a real session can never be wiped or flipped.

**Unmeasured (rule (a)):**
- *A Drive-backed purge:* the engine has run against the local and in-memory adapters; the Drive adapter has only run against a fake client (S1 outstanding), so permanent delete of real files, and the time it takes, are unmeasured.
- *The chair/board nod:* the 30-day and January 31 dates are the analyst's recommended defaults, not a club decision.
- *A time-boxed resume on a real-sized session:* the per-request time box and the resume loop have not been exercised on a session of about 200 stuffies and about 700 photos.
- *Deleted rows and files may persist in Neon restore history and Workspace trash or retention for a while* is believed, unmeasured; the privacy copy says "we will take it down", not "erased everywhere".

**Accepted residual on a privacy invariant and the checks that record it:** a hidden photo stays visible up to 5 minutes in a browser that already loaded it (user, 2026-10-12). Live check **SW-L3** records the seconds until a fresh fetch returns 404 (expect immediate) and the seconds a cached browser keeps showing it (expect up to 300). Live check **SW-L4** records the number of distinguishable responses for unknown, malformed and expired tokens (expect 1).

**Impact:** New `src/lib/santas-workshop/retention.ts` and `retention-policy.ts`; `sw_sessions` columns `purge_personal_on`, `purge_public_on`, `personal_purged_at`, `public_purged_at`; `POST /api/admin/santas-workshop/sessions/[id]/purge` and `/reset`; `photo-access.ts` and `family-queries.ts` encode the visibility rules. Tests: `retention.test.ts`, `photo-access.test.ts`, `collage-queries.test.ts`. Follow-ups: the two manual reminders (Jan 19, 2027 personal; Jan 31, 2027 public) are the orchestrator's; a scheduled purge or cron remains backlog text in the work-log.

---

## DECISION-124: Santa's Workshop frames are composited in the admin's browser

**Status:** Resolved (2026-10-13, Phase 6 Slice 4 SHIP WITH NOTES; items 1 to 6 re-read against QA's "Established" list and amended below to match what shipped; four lines stay unmeasured, below)
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 2 Ruling 8, Phase 3 "Frame export"). Live checks named SW-Ln are row Ln of that work-log's Phase 5 live-check table (not DECISION-120's L1 to L5).

**Decision:**
1. A frame is a 1200 x 1800 (portrait, 4x6 at 300 dpi) JPEG drawn on a canvas in the admin's browser: the portrait is fetched through the photo door, cover-cropped into a window, the frame art is drawn over it (`frame_art_key`, default `plain`, drawn in code; a PNG asset must be exactly 1200 x 1800), the stuffy name is drawn with `fillText` (never SVG or HTML), and the collage QR is drawn from `qrcode` module data at integer pixels per module (7 or more) with a 4-module quiet zone on a solid plate inside a 75 px safe margin. **The QR encodes the manifest's `qrPayload` exactly** (the same string the admin Photos page shows), and its printed caption is "Scan to see the whole day's photos · westervillelions.org": words, never the link. **Each frame prints a small frame number** inside the safe margin (S4-N1), so a print can be matched to its row in the index and two stuffies with the same name are distinguishable on paper. Practice sessions get a PRACTICE band. The JFIF density bytes are rewritten to 300 x 300 by `jpeg-dpi.ts`.
2. Frames are zipped with `fflate` **`zipSync` at level 0 (stored, not recompressed), one part at a time, in parts of `frame_part_size` (default 100)**, each part built in memory once and downloaded as it finishes; the streaming `Zip` + `ZipPassThrough` originally proposed was not used (simpler and measured, SW-L11). **The zips contain pictures only.** `sharp` is not added. Nothing about a frame is stored in Drive or Postgres.
3. File names are `ssw-<slug>-NNN.jpg` (ASCII, no personal data). **Frame numbers are persisted per stuffy** at the first manifest call (allocated alphabetically by parent last name, stuffy name, id within the batch; a late portrait gets `max + 1`), unique per session by index; a frame exported once before gets the portrait's short id appended on re-export (`ssw-<slug>-NNN-<id>.jpg`, S4-N6) so a photo counter never de-duplicates a retake against the first print, while the frame number stays stable. **The index is a separate admin-only CSV download, never inside the zips** (post-Phase-6 fix S4-N2: the photo counter is a third party, so no parent name may ride in what is uploaded). It is browser-built through `csvCellSafe()` with columns frame number, file name, stuffy name, parent last and first name, drop-off window, `produced` (`yes` or `no`), `reason` (always filled when `produced` is `no`) and photo consent, sorted in pickup-table order (parent last name, stuffy name, frame number); the parent name is acceptable there because the download is admin-only and never enters a zip. A part is never presented as complete when frames are missing.
   Frame numbers are allocated by the manifest call **under a lock on the session row** (`FOR UPDATE`), persisted, and stable thereafter.
4. "Portraits taken since the last export" compares the current portrait id with `sw_stuffies.frame_exported_photo_id`, which is set only for frames actually produced.
5. A real session's manifest is refused (`409 collage_url_not_production`) unless the collage URL is on the production origin and the deploy is Vercel production or off Vercel, because `getAppUrl()` falls back to the production origin when `NEXTAUTH_URL` is unset. Practice sessions are exempt. The dev override `SW_ALLOW_NON_PRODUCTION_FRAME_ORIGIN=1` is honoured only outside production and never changes the practice exemption.
6. A hidden portrait is withheld from frames and listed in the manifest; an opted-out portrait is included (DECISION-125).

**Rationale:** In the browser there is no Vercel function timeout or response cap to design around, no server font hazard for names with emoji or non-Latin script, no SVG-injection vector from untrusted names, and no stored frames to go stale. The cost is that the layout is verified by a real zip uploaded to the chosen photo service in the dry run, not by a server test; geometry lives in a pure `frame-layout.ts` that Vitest covers. Persisted numbers are exact where a clock comparison or a re-derived order is not. The caption under the QR is words ("Scan to see the whole day's photos · westervillelions.org"), not the 22-character token URL, because a token is not typeable. The index stays out of the zips because what is uploaded to the photo service is seen by a third party.

**Measured (Phase 5, SW-L11, QA's machine, headless Chromium):** 200 frames exported in **37.9 s** as two parts of 100, **41.4 MB each**, with about **+104 MB** browser memory. A 100-frame part (41.4 MB) came in under the 70 MB planning estimate. The same 1 MB image was fetched 200 times, which may flatter the network. Emoji and accented captions were checked in Chromium on macOS only; Windows and Safari are a dry-run check.

**Unmeasured (rule (a)):**
- *A photo counter accepts the zip's pictures* (1200 x 1800 JPEGs, these file names, these batch sizes, after the admin unzips them) is unknown; the dry run uploads a real batch, and name prefix and part size are session settings so the answer needs no deploy. Orientation or size changes are a one-file change in `frame-layout.ts`.
- *A printed 4x6 is scanned by a phone* (the QR at its size floor, with a 2 to 3 percent trim) is unmeasured until a test print at the photo counter.
- *The chair's laptop timing and memory for 200 frames* are unmeasured; Stop keeps finished parts and nothing is stored, so the failure mode is slow, not lost.
- *The chair's art overlay* (a 1200 x 1800 PNG over the portrait window) has not been seen; the default plain frame is what was verified.

**Impact:** New dependencies `qrcode` (+ `@types/qrcode`) and `fflate` (neither was in `package.json` before this feature; the White Cane poster QR was generated with `npx`). New `frame-layout.ts`, `frame-names.ts`, `frame-origin.ts`, `frame-manifest.ts`, `frame-export.ts`, `zip-parts.ts`, `jpeg-dpi.ts`, `csv-index.ts`, the admin frames page, `POST .../frames/manifest` and `.../frames/exported`; env `SW_ALLOW_NON_PRODUCTION_FRAME_ORIGIN` (development only); `sw_stuffies.frame_number`, `frame_exported_photo_id`, and `sw_sessions.frame_art_key`, `frame_file_prefix`, `frame_part_size`. Tests listed in the work-log.

---

## DECISION-123: Santa's Workshop registrations arrive by signed Zeffy webhook plus API fetch, through a reusable `src/lib/zeffy/`; the CSV importer is deferred

**Status:** Proposed (filed at Phase 3; promote to Resolved at Phase 6 after re-reading each factual sentence against QA's "Established" list). Supersedes the spec's "No Zeffy API exists" (`docs/features/santas-workshop.md`) and the "Zeffy 403s server-side fetches" gotcha as applied to `api.zeffy.com` (that note concerns `www.zeffy.com` pages).
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 2 Ruling 7, Phase 3 "Zeffy ingestion"). Live checks named SW-Ln are row Ln of that work-log's Phase 5 live-check table (not DECISION-120's L1 to L5).

**Decision:**
1. `POST /api/zeffy/webhook` (Node runtime, dynamic, no `auth()`; the signature is the authentication) reads the **raw bytes**, caps the body at 256 KB, verifies `Zeffy-Signature: t=...,v1=...` as HMAC-SHA256 over `"{t}." + rawBody` with `ZEFFY_WEBHOOK_SECRET` using a length check then `timingSafeEqual`, accepts a 300 s tolerance both ways, then claims the event in `zeffy_events` (primary key = Zeffy's event id), processes inline, and answers 2xx. A bad signature, stale timestamp, oversize or malformed body gets one identical 400 with no database write and no body logged; a missing secret fails closed with 500.
2. **Dedupe applies to terminal outcomes only.** A `processed`, `ignored_*`, `invalid` or `unsupported_version` event is a 200 no-op; a `received` or `failed` event re-runs the consumer, because Zeffy's retries (12 attempts over 3 days, same event id, each re-signed with a fresh timestamp) exist for exactly the event whose first processing returned 500.
3. `payment.completed` carries the full payment; `payment.updated` and `payment.deleted` carry only `{ id }`, so the consumer fetches `GET /api/v1/payments/{id}` (404 means deleted) with `ZEFFY_API_KEY` and applies the **fetched snapshot**. A snapshot whose `fetchedAt` is older than the stored `snapshot_at` is refused, so a late retry cannot un-refund an order. The HTTP call happens outside the transaction.
4. **The webhook is organization-wide.** A payment whose campaign is not mapped to a session (`sw_sessions.zeffy_campaign_id`, unique) is logged as `ignored_unmapped` with ids and times only: no payload, no buyer data, nothing stored. Only `status = 'succeeded'` ticket items whose `rate_id` the admin marked become stuffies; donation items never do. Refunds flag and never delete; a partial refund flags the order (the API does not say which ticket), a full refund or deleted payment is a derived worker badge, and nothing blocks a hand-over.
5. **One write path.** `applyPaymentSnapshot()` (webhook, "Sync from Zeffy" and Reprocess) takes `pg_advisory_xact_lock(hashtext(paymentId))` first, then upserts **import-owned columns only**; worker-owned columns (state, stamps, tag code, frame fields, withdrawn fields, family token) never appear in a SET list (source-scan test).
6. **Questions are matched by admin-mapped normalized text** (NFKC, case-fold, whitespace, trailing `*`, `:`, `?`), per session, several strings per field; the answer type interprets but is not part of the key. An unmatched question or an unmapped required field sets an attention flag with the raw text kept; nothing is dropped. Photo consent is opt-in. Question strings are learned from stored payments.
7. The stored data is a **whitelist projection** (`PaymentSnapshot`): no address, receipt URL, payment method or dispute. The Zeffy key column on a stuffy is the neutral `zeffy_item_key` (`item.id`, or `{paymentId}#{index}` if S2 shows ids are unstable).
8. `src/lib/zeffy/` is generic: consumers are injected by the route, the dependency points from the workshop to the module (scan-tested), `toEmbedUrl()` moves there from `src/components/campaigns/zeffy-url.ts` (DECISION-120 left it in place deliberately), and `listPayments` requires a campaign by type and at runtime. **Outside production the client refuses any campaign not in `ZEFFY_DEV_CAMPAIGN_ALLOWLIST`** and discards other payments unread, so a dev server holding a production key cannot pull real parents into a dev database.
9. A CSV adapter is **not built**. Trigger: S2 shows the payload lacks per-ticket answers, or the club's Zeffy account cannot issue an API key. It would map into the same `PaymentSnapshot` (about half a day).

**Rationale:** A CSV parser is a second mapper into the same shape, kept alive for a path used rarely, which is the code that rots; the fallback chain is webhook, then "Sync from Zeffy" for missed events, then the admin's manual add. A webhook failure is silent, so visibility is part of the design (last valid event on the checklist and session list; a Friday-morning Sync on the checklist). Zeffy allows one webhook URL per organization, so dev and preview never receive real events.

**Unmeasured (rule (a)):** all items are believed from the OpenAPI text and settled by S2a/S2b, not assumed: `Item.id` stability across an order edit; whether list responses include `items[]` and `questions[]`; the exact question strings, checkbox shape (`false` versus absent) and consent-affirmative strings; whether a $0 ticket fires `payment.completed`; delivery latency; what a partial refund does to `items[]`; whether a second webhook URL can be set; whether `GET /campaigns/{id}` lists questions.
**Accepted residual and the check that records it:** the 5-minute timestamp tolerance admits a validly signed capture replayed inside five minutes; the event-id dedupe absorbs it. Live check **SW-L8** records the counts of 400s and duplicate no-ops against the deployed route.

**Impact:** New `src/lib/zeffy/{signature,types,snapshot,client,events-queries,webhook-handler,embed-url,test-helpers}.ts` and `src/lib/santas-workshop/{zeffy-consumer,payment-mapper,payment-apply,question-fields}.ts`; `src/app/api/zeffy/webhook/route.ts`; the generic `zeffy_events` table; env `ZEFFY_WEBHOOK_SECRET`, `ZEFFY_API_KEY`, `ZEFFY_DEV_CAMPAIGN_ALLOWLIST`; scripts `zeffy-webhook-fixture.ts`, `zeffy-replay.ts` (dev database only), `spike-zeffy.ts`. Unblocks B-120. Stale statements to fix at ship time are listed in the work-log (CLAUDE.md Integrations, spec lines 139 and 185).

---

## DECISION-122: Santa's Workshop photo bytes live in a private Google shared drive behind a `PhotoStore` interface; the database keeps metadata only

**Status:** Proposed (kept Proposed at Phase 6 Slice 2: the Drive adapter has only run against a fake client, and the delete role, cold start and latency are still believed, not measured; S1 outstanding). Supersedes "bytes in Postgres" (spec §7) for this feature only; DECISION-094 (Club Files in Postgres) stands.
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 2 Ruling 4, Phase 3 "Photo store"). Live checks named SW-Ln are row Ln of that work-log's Phase 5 live-check table (not DECISION-120's L1 to L5).

**Decision:**
1. Photo bytes are stored in an organization-owned Google Workspace **shared drive**, reached by a **service account that is a member of that drive**, through `PhotoStore` (`ensureFolder / put / get / delete / list / ping`) with Drive, local-filesystem and in-memory adapters. `sw_photos` holds opaque `storage_key` / `thumb_storage_key` and `storage_kind` (default `'drive'`), never bytes and never a `bytea` column.
2. Credentials are one env var, `GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON` (the key file minified to one line), plus `GOOGLE_DRIVE_SHARED_DRIVE_ID` and `GOOGLE_DRIVE_PHOTO_ROOT_FOLDER_ID` (per environment). Scope `drive` is acceptable because membership bounds it. The fallback if the service account cannot join the drive is a dedicated-user OAuth token (`drive.file`); `getDriveAuth()` is the only seam. The existing `GOOGLE_GROUPS_*` token is untouched.
3. **Adapter selection:** `NODE_ENV === 'test'` memory; production Drive, or **hard failure** with no silent local or memory fallback (the DECISION-040 and DECISION-102 lesson); otherwise Drive only when `SW_PHOTO_STORE=drive`, else local (`.santas-workshop-store/`, gitignored). `.env.local` has carried production credentials before, so presence of a key never selects Drive in development.
4. **Files stay private; every read goes through the app.** No `permissions.*`, `anyoneWithLink`, `webViewLink` or `webContentLink` anywhere in `src/` (scan-tested), and the Drive file id never appears in a response. `photo-access.ts` is the only module that calls the store's `get`; thin routes resolve a credential (admin, crew cookie, family token, none) and every failure is 404, never 403, streamed with `Readable.toWeb`.
5. **Upload is one request** of about 1.1 MB (full + thumb) to a route handler (not a Server Action, whose default body limit is 1 MB), under Vercel's 4.5 MB request cap; the chunked protocol of DECISION-095 is not used. The client downscales and re-encodes (this also strips EXIF/GPS and bakes orientation); the server validates JPEG magic bytes, parses header dimensions only (never decodes pixels), enforces per-kind byte caps and a per-device rate (12 per minute) and a soft per-session byte quota.
6. **Order of operations, no lock across a network call:** store the file (idempotent by photo id; a retry, signalled by `X-SW-Attempt`, looks up by `appProperties.photo_id` before creating), then one short transaction that locks the stuffy row, checks the expected state, inserts the photo row and appends the transition. A stale-state 409 deletes the just-uploaded file best-effort; a crash between the two leaves an orphan that admin "Check storage" lists.
7. Typed errors map to `503 storage_unavailable | storage_misconfigured | storage_full | storage_rate_limited`; no message contains key material. Database-only actions (list, search, tagging, pickup) keep working through any storage failure; photos wait in a phone outbox.

**Rationale:** Production is on Neon's free plan (0.5 GB) and a 200-stuffy session is roughly 0.4 GB (planning estimate, unmeasured), so bytes cannot live in Postgres; keeping them out also keeps Neon dev branches cheap. A service account has no six-month idle expiry (a Google OAuth refresh token unused that long is believed to be invalidated, unmeasured), and its reach is exactly the one drive. The neutral `storage_key` name makes swapping back a new adapter, one migration and one resumable backfill, with routes, UI, state machine and access module unchanged.

**Unmeasured (rule (a)), settled by spike S1 (`scripts/spike-drive.ts`):** whether the Google Cloud project can create the key and the shared drive accepts the service account (the Workspace external-sharing setting may block it); which shared-drive role permits a permanent `files.delete` (Contributor is believed not to, Content manager is believed to); creating into a hand-made folder under the chosen scope; 1 MB upload and download latency; the cold-start cost of importing `googleapis` (the import is lazy; if material, swap inside `drive.ts` to `@googleapis/drive`); `maxDuration` on the plan in use.
**Accepted residual and checks:** shared-drive members can open every file, including check-in photos, so membership is limited to the integration identity and one or two admins. Live check **SW-L10** records the role under which permanent delete worked; **SW-L12** records duplicate Drive files created across airplane-mode toggles mid-upload (expect 0).

**Impact:** New `src/lib/santas-workshop/photo-store/{index,drive,local,memory,errors,contract-suite}.ts`, `photo-access.ts`, `photo-upload.ts`, `jpeg-header.ts`, `photo-limits.ts`, `storage-check.ts`; `sw_photos` table; `.santas-workshop-store/` in `.gitignore`; env vars above and `SW_PHOTO_STORE`; `googleapis` (already in `package.json`) is reused, no new dependency for this decision. Source-scan tests: single photo door, no Drive sharing calls, no storage keys in responses.

---

## DECISION-121: The Santa's Workshop worker credential is a session-scoped signed cookie re-checked against the session row on every request; crew responses carry no contact data

**Status:** (item 6 amended by DECISION-128: a crew response may also carry the session's scene id, title and caption) Resolved (2026-10-12, Phase 6 Slice 2 SHIP WITH NOTES; items 1 to 8 re-read against QA's "Established" list; one line stays unmeasured, below)
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md` (Phase 1 worker-code model, Phase 2 Ruling 5, Phase 3 "Crew authentication"). Relates to DECISION-120: the public sign-up page stays database-free and static; the crew, collage and family surfaces are separate dynamic routes that authenticate themselves, and nothing here changes the page's facts seam. Live checks named SW-Ln are row Ln of that work-log's Phase 5 live-check table (not DECISION-120's L1 to L5).

**Decision:**
1. **The code.** A shared per-session code of 8 unambiguous characters (no `0 O 1 I L`), generated with `crypto.randomInt`, stored **AES-256-GCM-encrypted** with a key derived from `AUTH_SECRET` (so an admin can re-read it, as Phase 1 requires, and a copy of the database is undecryptable under another environment's secret). Never in a URL, log, repo or work-log.
2. **The cookie.** On entry the server sets `HttpOnly`, `SameSite=Lax`, `Path=/` cookie `swcrew-<first 8 hex of session id>` (`__Host-` prefix and `Secure` in production only) whose payload is session id, code version, random device id and a 72-hour absolute expiry, HMAC-signed with a key derived from `AUTH_SECRET` and distinct from NextAuth's. `Lax`, not `Strict`: the entry link arrives by text message. The crew cookie never populates `session.user` and no `FEATURES` check reads it.
3. **Not self-sufficient.** `requireCrew()` re-reads the session row on every request (status `active`, not paused, code version, Eastern `crew_closes_on`), so rotate, pause and close take effect on the next request, and closure needs no cron. A denial is one `401`; a `reason` is included only when the cookie signature is valid.
4. **Admin bypass.** With no valid crew cookie the same helper falls back to `auth()` + `hasFeature(santas_workshop.manage)` and returns `admin`, even on a draft, paused or closed session. The crew path records device id and code version and no person (no name, no IP); the admin path additionally records the user id.
5. **Throttle.** DB-backed `sw_crew_attempts`: per IP-hash 5 failures per 10 minutes and 20 per 24 hours, per session 30 per 10 minutes; the IP is stored only as an HMAC; wrong, revoked, paused, closed and unknown-slug codes get an identical body, and only a block adds "Wait a few minutes." Requests with a valid cookie never consult the throttle, so an attacker cannot lock the crew out. Collage and family tokens are 128-bit and are deliberately not throttled (a limiter would add a database write to every anonymous view).
6. **What a crew response may contain.** No parent email, mobile, Zeffy ids, other sessions or notes outside the view that needs them. Parent name leaves the server only in the tag card and in the `pickup-name` response, and **`pickup-check` is refused (`409 name_not_shown`) until a `name_shown` event exists, and `pickup` is refused (`409 pickup_check_required`) until a `pickup-check` event exists, each newer than the stuffy's last revert**, so the human check is recorded after the name was shown. Search matches parent names but never returns them. Crew DTO types are source-scanned for banned identifiers.
7. **One photo door.** `photo-access.ts` decides every photo read (DECISION-122); crew may read only their own session's non-hidden current photos, check-in photos at full size only.
8. **Camera.** The site-wide `Permissions-Policy: camera=()` stays; `/santas-workshop/crew/:path*` alone sets `camera=(self)`, with both policy strings built from one function and the crew rule placed after the global rule. Token pages and the crew path also set `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex`.

**Rationale:** A shared code is the chair's decision (spec Q6); the design bounds what it can do rather than pretending it is a login. Re-checking the row each request is the difference between a cookie and a credential that can be revoked in seconds. Putting the admin bypass in the shared helper, not per route, is what stops a route from forgetting it, and the source-scan tests stop a route from forgetting the helper.

**Measured (Phase 5, 2026-10-12, Slice 2 work-log):**
- *`Permissions-Policy` rules for the same key resolve last-wins:* confirmed on the production build (`next start`) with `curl -I`: the crew path and any deeper crew path get `camera=(self)`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`; `/santas-workshop`, `/`, `/about`, `/members`, `/admin`, the token paths and `/api/santas-workshop/...` get `camera=()`; token paths add `no-referrer` and `noindex, nofollow` (SW-L5).
- *Throttle (SW-L1):* from one IP attempts 1 to 5 were refused with the uniform body and the **first block came at the 6th attempt**, which was refused even with the right code; **a signed-in phone was never throttled** during the block; the per-session cap blocked a brand-new IP after about 31 failures in total (the design says 30); no raw IP is stored (0 rows match an IPv4 pattern).
- *Revocation (SW-L2):* pause, rotate and close each took effect on the **next request, with 0 requests served** afterwards (`reason` paused, signed_out, closed); admin bypass still worked on a paused or closed session.
- *Cross-session (SW-L6):* a session A cookie against session B's stuffy on 10 crew routes, **0 of 10 succeeded** (all 404); the photo door gave 404 for B's photo id with A's cookie.
- *Contact leakage (SW-L9):* 0 sentinel occurrences in every crew response; the parent name appeared only in the tag card and `pickup-name` responses.

**Unmeasured (rule (a)):**
- *iOS Safari honors `<input capture>`, and reloads the page on return from the camera app* is believed, unmeasured (S3, needs a real iPhone).

**Accepted residuals on a credential and permission invariant, each with its check:** a leaked code is usable until rotated, paused, closed or 72 hours pass: **SW-L1** recorded attempts until the first block from one IP (5 allowed, blocked at the 6th), that a signed-in device keeps working during a block (it did), and that the session cap blocks a second IP (it did, at about 31); **SW-L2** recorded requests served after rotate, pause and close (0). The session cap has a documented residual: while it is hit even the right code from a fresh IP is refused, so a spray can delay new sign-ins for the window, never signed-in phones. Pickup name matching is a recorded human step, not a comparison: QA counts pickups lacking a `name_shown` then `pickup_check` pair (expect 0; measured 0 of 2). Parent-name search can confirm that a name exists in the session (3 or more characters, 10 rows): **SW-L9** crawled every crew response for sentinel email, phone, Zeffy id and note strings and recorded occurrences outside the named view DTOs (0). Cross-session access: **SW-L6** ran a cookie for session A against session B's ids and recorded successes (0 of 10 routes).

**Impact:** New `src/lib/santas-workshop/{crew-code,crew-cookie,crew-auth,crew-throttle,crew-contract,photo-access,tag-binding,stuffy-transitions,state-machine}.ts`; `src/app/api/santas-workshop/crew/[slug]/**` (all call `requireCrew` first, except `enter`), `sw_crew_attempts` and `sw_stuffy_events` tables; `next.config.ts` header rules; env: `AUTH_SECRET`/`NEXTAUTH_SECRET` now also derive these two keys (changing it forces a code regeneration). Source-scan tests: `crew-routes-gate`, `admin-routes-gate`, `photo-door`, `permissions-policy`, `crew-contract-no-contact`. `src/proxy.ts` needs no change (it protects only `/admin` and `/members`).

---

## DECISION-120: The Santa's Workshop sign-up page is public, database-free and statically generated; its facts sit behind a typed async loader, its state is a pure function of the Eastern date, Zeffy's sales window is the control, and the preview is retired by redirect

**Status:** Resolved (promoted at push, 2026-10-12; Unmeasured block stays until live checks L1 to L5 are recorded) (filed at Phase 3; promote to Resolved at Phase 6 after re-reading each factual sentence against QA's "Established" list)
**Date:** 2026-10-12
**Design:** `docs/work-log/2026-10-12-santas-workshop-signup-page.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead). Amends DECISION-118 items 1 to 4. This increment files only this ID; DECISION-121 to 124 belong to the sessions-and-workers increment (`docs/work-log/2026-10-12-santas-workshop-sessions-and-workers.md`).

**Context:** DECISION-118 reserved `/santas-workshop` as a 404 until the production page (B-166) shipped, with a noindex preview and fictional data. The chair settled the real facts on 2026-10-12 (Fri Dec 18 drop-off, Sat Dec 19 photos, Sun Dec 20 pickup, $15, no cap, no preschool); registration opens Sun Nov 8. The page must be live in a pre-opening state by Oct 31 and cannot depend on the session model that a later increment designs.

**Decision:**
1. `/santas-workshop` is a Server Component with `revalidate = 300`. It calls no `auth()`, imports no `@/lib/db`, issues no `fetch`, reads no `searchParams`, `cookies()` or `headers()`, sends no email, and ships no `"use client"` file of its own. The page head is a static `metadata` export, so Open Graph text cannot depend on state.
2. Its facts are one typed constant, `WORKSHOP_2026`, in `src/lib/santas-workshop/facts.ts`, read through `getPublicWorkshopFacts(): Promise<WorkshopFacts>`, which is `async` from day one and returns the constant. Facts are data (dates, windows, price, place, Zeffy link, one treasurer-approved sentence, a deletion date, an optional collage path); prose lives in `copy.ts` and the components. No table ships in this increment. Window labels are derived, and pinned by test, because they are a contract with the Zeffy dropdown and with the later increment's window join. Whether a later increment flips the loader to a session row is that increment's call; its conditions (exactly one public real session by partial unique index, fallback to the constant on no row or a database error, a test that the seeded row maps to `WORKSHOP_2026`) stand from the Phase 2 ruling.
3. State is `workshopState(now, facts)` returning `before | open | closed | after`, comparing Eastern `YYYY-MM-DD` strings including the year via `easternDateString()` (moved to `src/lib/eastern-date.ts`; White Cane is its other caller). `after` when the date is past the pickup day; else `closed` when past `lastSignupDay`; else `before` when before `registrationOpens`; else `open`. **The manual stop is an edit of `lastSignupDay` (inclusive, an Eastern date), not a separate flag.** A development-only clock override, env `SANTAS_WORKSHOP_NOW`, is honored only outside production and never through the URL.
4. **The page's state is cosmetic; Zeffy's own sales window is the control.** The Zeffy share link is in a public repository and on Zeffy, so anyone holding it can attempt a purchase outside the page window. The page renders the Zeffy URL only in `open` (the inline iframe, a new-tab button and link, a `<noscript>` link), always with the visible new-tab link, and the user sets Zeffy's sales start and end to the same Eastern instants as `registrationOpens` and `lastSignupDay`.
5. Copy rules are enforced by tests rather than review: "ticket" and "sign up", never "donation", "tax-deductible" or scarcity wording (no counts, "limited", "full", "sold out"); "stuffy/stuffies" only; no "memory book", conductor or train-ticket promise; the snack question is a preference with a no-guarantee line, never an allergy question; the iframe title never says "Donation". Every date and dollar amount rendered must derive from the facts. `ZeffyEmbed` is not modified; the plain inline iframe (the White Cane precedent) carries its own title constant.
6. The prototype under `src/app/santas-workshop/preview/` and its prototype-only components are deleted. `/santas-workshop/preview/:path*` is a 307 to `/santas-workshop`, and `/santasworkshop` is a 307 to `/santas-workshop?utm_source=poster&utm_medium=qr&utm_campaign=santasworkshop` (year-free, as White Cane), both in `next.config.ts` with `permanent: false`. DECISION-118 items 1 (404 until B-166), 2 (noindex preview), 3 (banner and fictional data) and 4 (preview source-scan tests) are superseded; its item 5 (state is never read from the URL) continues as a tested production property, and the DECISION-118 pattern stays valid for future prototypes.

**Rationale:** The White Cane precedent (DECISION-119) shows a DB-free static page cannot be broken by a database outage on launch day; a table now would force guessed columns that the sessions increment would rename under `drizzle-kit push --force`, and a replayed `UPDATE` migration would clobber later admin edits. A single date field is the manual lever because two ways to say "closed" can disagree, and a stale boolean can outlive its year. Tests, not review, hold the copy rules because the failures that matter (a hard-coded date, a "donation" in an iframe title) are exactly the ones a reviewer's eye skips. The cost is that changing a fact is a deploy, which is acceptable for one event in year one.

**Unmeasured (rule (a)):**
- *Time-based ISR may serve one stale page after expiry, so the first visitor after midnight Nov 8 could still see `before`* is believed from the framework's documented behavior, not measured; the Phase 1 "up to 5 minutes" figure is withdrawn. Pre-decided fallback: add `dynamic = "force-dynamic"` to the page (it reads no database). Live check **L2** records the observed `x-vercel-cache` and `age` sequence on the deployed page before launch.
- *Next applies config redirects, including the bare `/santas-workshop/preview` under `:path*`, as 307s before `src/proxy.ts`* is believed, unmeasured; the proxy matches nothing under `/santas-workshop`, so ordering cannot change the outcome. Live check **L3** records status and `location` for each URL on the deployed site before any QR is printed.
- *The inline Zeffy frame reaches payment on a real iPhone and a real Android* is believed, unmeasured. Live check **L4** records yes/no for the frame loading, the questions being usable, the payment step being reached and the Apple Pay sheet appearing; a failure on either device hides the frame below `md` and keeps the button (pre-decided).
- *A `/ticketing/` share link converts through `toEmbedUrl()` to an embed URL that loads without a CSP violation* is believed, unmeasured; live check **L5**.
- *"Photos go online that evening" and the removal promise ("we will take it down")* rest on the sessions-and-workers increment delivering them; not measured here.

**Accepted residual on a money-adjacent invariant and the check that records it:** a purchase outside Nov 8 to Dec 16 is prevented only by Zeffy's sales window, not by this page. Live check **L1** (orchestrator or user, on the practice form) sets sales to end in 10 minutes and records, after expiry, how many of n attempts to reach payment through the share link were refused, and records what Zeffy shows on the real form before its start. No durable "sent" claim, email, database write, permission or credential exists in this increment, so the DECISION-102/103 durable-claim exception does not apply.

**Impact:** New `src/lib/eastern-date.ts`, `src/lib/santas-workshop/{facts,format,state,clock,public-facts}.ts`, `src/app/santas-workshop/{layout,page}.tsx` and CSS, and public components with `copy.ts`; `campaign-state.ts` imports the moved helper; `next.config.ts` gains two redirects; `sitemap.ts` one line; `/privacy` gains a bullet and a section; the preview and its prototype components, tests and e2e are deleted. No schema, dependency, permission or migration. Follow-ups: CLAUDE.md edits (project-structure line, DECISION-118 bullet, a sign-up page bullet, the dev-clock env var) need the user's approval; the "no Zeffy API" statements in `docs/features/santas-workshop.md` are corrected by the sessions-and-workers increment.

---

## DECISION-119: Poster QR codes encode a short temporary-redirect URL; a campaign page takes its facts from one code module and never reads the database

**Status:** Resolved (2026-10-11, Phase 6 SHIP WITH NOTES; the "Unmeasured" paragraph stays until R1 on the deployed URL, R2 and R3 are recorded in the work-log)
**Date:** 2026-10-11
**Design:** `docs/work-log/2026-10-11-white-cane-page.md` (Phase 1 analyst, Phase 2 orchestrator skip, Phase 3 tech-lead).

**Decision:**
1. A printed QR code encodes `https://westervillelions.org/whitecane`, a `next.config.ts` redirect with `permanent: false` (HTTP 307) to `/white-cane?utm_source=poster&utm_medium=qr&utm_campaign=whitecane2026&utm_content=fourthfriday`. The UTM tags live in the destination, not the code.
2. The campaign page imports its Zeffy link, window, goal, funded projects and receipt-wording variants from `src/components/white-cane/campaign-facts.ts` (model: `santas-workshop/event-facts.ts`). The page makes no database query and is statically generated with `revalidate = 300`. No `campaigns` row is required; one may be added later in the admin UI only to list the campaign on `/donate`.
3. Lifecycle state is `ended` when the Eastern calendar date (a string from `Intl.DateTimeFormat` parts) is after the window end, `pre-form` when the Zeffy URL is empty, otherwise `live`. The window start does not gate the Give button.
4. `ZeffyEmbed` is not modified by this pipeline; the plain new-tab link is the accessible path (focus fix is B-169).

**Rationale:** A 307 is used because the poster is printed once and the target must stay repointable; browsers and scanner apps cache a 308 indefinitely (believed from HTTP semantics, not measured here). Config over a route file because the redirect list already exists and a route handler adds code with nothing to gain. Independence from the database means the page renders on a congested night with no query and cannot be broken by an admin edit; the cost is that changing the Zeffy link needs a deploy, which is fine for a once-a-year page and worth revisiting if the club runs several campaigns a year. A 5-minute revalidate means the thank-you state appears up to 5 minutes after midnight Eastern on Nov 1 (believed, unmeasured; Phase 5 check R2).

**Unmeasured:** that Next applies config redirects before `src/proxy.ts` (Phase 5 check R1 records the 307 and the tags on the deployed URL; the proxy matches no protected pattern for this path either way), and how Apple Pay behaves inside an iOS in-app browser iframe (Phase 5 check R3).

**Impact:** One redirect entry, one sitemap line, a `src/components/white-cane/` folder and `src/app/white-cane/page.tsx`. No schema, permission, dependency or email change.

---

## DECISION-118: An unlisted prototype ships at a preview route with `noindex`, fictional data and a banner; the final URL stays a 404

**Status:** Resolved (2026-10-11; promoted at Phase 6 after re-reading each sentence against QA's "Established" list; the "Unmeasured" paragraph still stands) (items 1 to 4 amended by DECISION-120)
**Date:** 2026-10-11
**Design:** `docs/work-log/2026-10-11-santas-workshop-signup.md` (Phase 1 analyst draft, Phase 2 orchestrator skip, Phase 3 tech-lead).

**Context:** The site deploys only through `main`, so any prototype the chair is shown on a phone is publicly reachable by definition. The Santa's Workshop prototype exists to confirm look, feel and workflow with the event chair before anything real is built. The production page will live at `/santas-workshop`, which a QR code or poster may point at before the production page exists.

**Decision:**
1. The prototype lives at `/santas-workshop/preview` (and sub-routes). `/santas-workshop` has **no** `page.tsx` and returns 404 until the production page ships.
2. `noindex` is set with `metadata.robots = { index: false, follow: false }` in the preview layout, with no `alternates.canonical`, and a prototype-specific title and Open Graph title so a shared link does not look like the real page. The path is **not** added to `robots.ts` (robots.txt is public, so a `disallow` advertises the URL and stops crawlers from reading the `noindex`), to `sitemap.ts`, or to any navigation.
3. Every screen carries a prototype banner. The sample families are fictional and held in one module (`sample-data.ts`); the proposed dates, price and cap live separately in `event-facts.ts` and are the user's real proposals, labelled "proposed", not fictional. The prototype imports nothing from the database, auth or email layers, uses no browser storage, and its own code issues no `fetch` (the root layout's existing session call, `/api/auth/session`, still runs on this page exactly as on `/about`).
4. These properties are pinned by source-scan unit tests (`preview-unlisted.test.ts`, `sample-data.test.ts`), not by review, because `layout.tsx` (imports `next/font`) and `sitemap.ts` (imports `@/lib/db`) cannot be imported under Vitest's `node` environment (precedent: `admin-page-feature-gates.test.ts`).
5. The landing state (before/open/full/after) is client state, never a URL parameter, so no user-controlled value is reflected into the page.

**Rationale:** Reachability cannot be prevented on this host; it can be made harmless. A 404 at the final URL means an early-printed QR code fails loudly instead of landing on sample data. Fictional-by-construction data (enforced by a test) is what makes "unlisted, not private" acceptable on a public repository. The cost is a few source-scan tests and a deliberate absence of a route.

**Unmeasured:** that search engines honour `noindex` promptly and that no external page links to the preview URL are *believed, unmeasured*; there is no money, permission or credential invariant in play, so no Phase 5 live check is assigned beyond confirming the `robots` meta tag is emitted.

**Impact:** New files under `src/app/santas-workshop/preview/` and `src/components/santas-workshop/` only; no schema, API, permission or dependency. Revisit when the production page is built (B-166): remove `noindex`, add the sitemap entry, delete the "no `src/app/santas-workshop/page.tsx`" test assertion, and delete or keep the preview as a reference.

---

## DECISION-117: A second approval is an informational co-signature, never a control

**Status:** Resolved (2026-10-10; item 5 amended by DECISION-126, Resolved; L9 pending, orchestrator, post-deploy) **Superseded in full by DECISION-130 (Proposed, 2026-11-21):** the co-sign surface, route and writer are removed; the `ledger_txn_cosigns` table and its rows are kept.
**Date:** 2026-10-10
**Design:** `docs/work-log/2026-10-10-approvals-mobile-and-history.md` (Phase 1 addendum analyst, Phase 2 addendum architect R8 to R15, Phase 3 addendum tech-lead, Increment 2b). Promoted from `Proposed` at Phase 6 of Increments 2a and 2b, after each factual sentence below was re-read against QA's "Established" list.

**Context:** After DECISION-116 the first board approval posts a disbursement and shows who approved. The user then asked to "allow multiple people approve". The orchestrator stated the default to the user on 2026-10-10 (the first approval posts; later `ledger.approve` holders may add their name; no quorum). The question was put to the user twice and not answered; on 2026-10-10 the user said "ok continue with 2a and then continue with 2b. take it all the way to production", and the no-quorum reading was recorded as the decision for 2b. It is the adopted default, not an explicit confirmation of "no quorum". A quorum (N approvals before posting) is a board governance change and would reopen Phase 1; this decision is deliberately not that. The risk it is shaped around is the "a flag means two things" defect this codebase keeps paying for: if "more than one approval row" ever read as stronger authority, a convenience record would become a control.

**Decision:**
1. **The posting approval is unchanged.** It stays on `ledger_transactions.approved_by_user_id` / `approved_at` / `board_minute`, remains the immutability lock and the only approval that changes money state (DECISION-116 item 1). The poster is not copied into the new table (one source of truth per fact).
2. **Co-signs are append-only in their own table, `ledger_txn_cosigns`:** `id`, `txn_id` (FK `ledger_transactions`, `ON DELETE CASCADE`), `user_id` (FK `users`, `ON DELETE SET NULL`, nullable), `cosigned_at` (naive timestamp, written from server `new Date()`); `UNIQUE (txn_id, user_id)` named `ledger_txn_cosigns_txn_user_key`. Keyed on the **expense leg** (one row covers a Transfer/Sweep pair), and the writer **normalises either leg's id to the expense leg inside the lock**; this is an application invariant (a CHECK cannot express it), pinned by a unit test and live check L8. No minute, no withdrawal, no `kind` column (a quorum, if ever asked for, is a new Phase 1 written against the real requirement, not a column with one value today).
3. **A co-signature has no effect on the books.** It changes no figure, the lock, reconciliation, reports, the 990 or any gate, and is therefore allowed on reconciled, prior-year and closed-month rows. `cosignTransaction()` (`src/lib/ledger-cosign.ts`) never writes `ledger_transactions` (source-scan tested) and writes no `ledger_audit_log` row. Mechanically enforced: who may reference the table (an identifier scan on `ledgerTxnCosigns` / `ledger_txn_cosigns`: only `schema.ts`, `ledger-cosign.ts`, `ledger-approval-queries.ts`, the migration, `e2e/**` and tests) and the no-write scan. **Not mechanically enforced, re-read at Phase 6 (a human re-read, not a scan):** in `ledger-cosign.ts` the table is written only by the `INSERT ... ON CONFLICT DO NOTHING` and read only to return the caller's own earlier `cosigned_at`; in `ledger-approval-queries.ts` it is read for names and dates, and its user ids feed `cosignEligibility()` to decide whether the Add button is drawn (display gating; the route and the unique key are the authority). Nothing reads the existence or count of rows as a permission.
4. **Eligibility is one pure function, `cosignEligibility()`,** in the client-safe carrier `ledger-approval.ts`, used by both the route's writer and the queries module that decides whether the button shows: refused for the recorder of **either** leg (403 `recorded_by_you`), the posting approver (409 `already_approved`; a deleted approver account leaves `approved_by_user_id` NULL, which never equals anyone), and anyone who already co-signed (409 `already_cosigned`, success-shaped in the UI). A co-sign is allowed only on an approved board decision under `boardApprovalPredicate` in `src/lib/ledger-board-decision.ts`, the same single definition of the stamp test that the Recently decided list and the `?txn=` resolver use (`boardDecisionPredicate` = approved OR rejected), so the three cannot disagree. Pending, rejected, reimbursement-stamped and under-threshold-Sweep rows get typed 409s (`not_approved`, `rejected`, `not_board_decision`).
5. **Locking.** The writer takes the pair lock `FOR SHARE` in id order through a shared `lockDecisionPair()` (extracted from `decideTransaction()` without changing its behaviour; that function still locks `FOR UPDATE`). Postgres row-level share locks do not conflict with each other, so co-signers do not queue behind one another, and a share lock does conflict with an update lock, so a co-sign and a decision cannot interleave (also excluded by state). Measured: L6 100/100 (five passes of 20) and six simultaneous users 50/50; L7 100/100; and three lock probes (a co-sign blocked about 2.0 s behind a `FOR UPDATE` holder; an approve blocked about 1.96 s behind a `FOR SHARE` holder; a co-sign completed in 334 to 410 ms while another `FOR SHARE` was held). That an FK check itself takes an implicit key-share lock on the referenced row is **believed, unmeasured**, and nothing here relies on it.
6. **Route.** `POST /api/admin/ledger/transactions/[id]/cosign` reads **no body**; everything comes from the session and the path id. `auth()` + `hasFeature(LEDGER_APPROVE)` are the first two statements. Responses: 201 `{ id, cosignedAt }`, 403 `{ code: "recorded_by_you" }` (the permission 403 carries no `code`), 404, typed 409s. No email, no `sentAt`, no success row: **not a durable-claim path** (DECISION-102/103 do not apply).
7. **Visibility.** Co-signer names are approver-only data under DECISION-116 item 4. The table is a separate table (not columns on `ledger_transactions`) so no full-row `select()` that reaches a client prop can carry a signer id. The History second query is separate from the `LIMIT 25` statement (a join would fan out and cap 25 signatures, not 25 decisions); if it fails the tab shows its failure card rather than a partial signer list, because an incomplete list reads as the whole list. Copy never shows a count or a fraction of the board and never says "votes". No pending count, badge or queue is added.
8. **Naming.** The table name is short enough that its derived foreign-key names stay under Postgres's 63-character identifier limit (the longer `ledger_transaction_cosigns` derives a 67-character name, which Postgres truncates, so `drizzle-kit push --force` would report permanent drift). Pinned by `ledger-approval-schema.test.ts`, which compares the names in `schema.ts` with the migration and asserts each is at most 63 characters.

**Rationale:** The first approval already is the control; a second name is evidence that a colleague agrees. Keeping it in a separate append-only table, forbidden from touching the books, keeps "who endorsed" from ever being mistaken for "who authorised". The cost is one table, one route, one pure rule and a sibling writer; the alternative (copying every approval into the table with a `kind` column) needs a dual write inside `decideTransaction()` and a backfill that must exclude the two reimbursement-stamped production rows, and still would not serve a quorum.

**Accepted residuals and the live check that records each (rule: no unmeasured claim on a money, permission or credential invariant):**
- *Uniqueness is per account, not per person.* The roster supports two household members on one email with distinct logins, and a person could hold two accounts, so one person could add their approval twice. Acceptable only because a co-sign carries no control weight; **must be revisited before any quorum**. Live check **L9** (orchestrator, read-only counts after deploy) records the number of `ledger.approve` holder accounts whose normalised display name duplicates another holder's. Counts only. **L9 is pending, orchestrator, post-deploy;** the count is appended here when it arrives. The pending-approval email sentence "Only one board approval is needed to post this" and the banner text "It has been posted" both state the no-quorum rule and must be revisited with this residual before any quorum.
- *A mistaken co-sign cannot be removed in-app* (append-only, no withdrawal). The cost is a cosmetic extra name; mitigated by the confirm dialog. Audited removal is B-159, built on demand. No rate to record.
- *No way to record dissent on a posted approval.* A list of who clicked can be misread as the whole board's view. Out of scope; B-160 is held pending the user's answer.
- *Leg normalisation is an application invariant.* Without it one person could sign once per leg of a pair (believed, from the unique key covering only `(txn_id, user_id)`). Checked by the same-user-income-then-expense unit test and live check **L8**: observed 20/20 per shape, five passes (one 201 then one 409 and one row).
- *The wrong-state refusals.* Live check **L10** observed 300/300 per pass of 409 with zero rows written for co-signs against pending, rejected, reimbursement-paid and under-threshold-Sweep entries.

**Impact:** `src/lib/db/schema.ts` (`ledgerTxnCosigns`) and one idempotent migration (Increment 2b; two replays and a live `pg_constraint` check of names, rules and columns recorded; `drizzle-kit push` could not be used as the no-diff proof because it aborts at the pre-existing `ledger_entities_slug` prompt, backlog D); new `src/lib/ledger-cosign.ts`, `src/app/api/admin/ledger/transactions/[id]/cosign/route.ts`, `src/components/admin/ledger/cosign-dialog.tsx`; `ledger-board-decision.ts` gains `lockDecisionPair()`; `ledger-approval.ts` gains `cosignEligibility`, the conflict/forbidden bodies and guards, `formatApproverList`; `ledger-approval-queries.ts` gains the second query and fields on approved `DecidedApprovalRow`s; the Increment 1 toast sentence "Only one approval is needed." and the approve-race branch of `approvalFailureAction` change in the same delivery, and the pending-approval email sentence is replaced. Follow-ups: B-159 (audited removal), B-160 (held). Depends on DECISION-116 items 1 to 4; amends DECISION-116 item 1 only in where the predicate lives and how many consumers it has.

---

## DECISION-116: Board-decision history keys on its own markers, never on the lock stamp; approve and reject are one race-safe helper; the sign-in callback has one guard

**Status:** Resolved (item 1 amended by DECISION-117; item 3 amended by DECISION-126, Resolved; L2 pending, orchestrator, post-deploy; L4 believed, unmeasured, user run pending) **Items 1, 3 and 4 superseded by DECISION-130 (Proposed, 2026-11-21); items 2 and 5 (`safeCallbackPath`) remain in force.**
**Date:** 2026-10-10
**Design:** `docs/work-log/2026-10-10-approvals-mobile-and-history.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead). Promoted from `Proposed` at Phase 6 of Increments 2a and 2b, after each factual sentence below was re-read against QA's "Established" list.

**Context:** A board member could not approve a $2,275 disbursement on a phone because the Approvals page's Approve and Reject controls sat off-screen to the right of a six-column table (`overflow-x-auto`, no cue). The page also gives the other ~13 emailed approvers no sign that a colleague already acted, and it cannot name who decided. Three things the obvious fixes would have got wrong: (a) `approved_by_user_id` / `approved_at` are also written on every paid reimbursement as "reviewed and paid by the treasurer" (DECISION-106; 2 such rows in production on 2026-10-10), so a history keyed on them would list treasurer payments as board approvals; (b) the approve and reject routes read the status, then `UPDATE ... WHERE id = ?`, so two near-simultaneous approvers both pass and the second overwrites the first's stamp; (c) the proxy drops the query string from `callbackUrl`, and the sign-in page pushes the raw `callbackUrl` value (`src/app/signin/page.tsx` line 47), which is an open redirect on a page the club trains its board to click through.

**Decision:**
1. **Derived discriminator, one definition.** The Recently decided view and the `?txn=` resolver treat an expense-flow row as a board decision only when `status = 'rejected'`, or `status = 'posted' AND approved_at IS NOT NULL AND board_minute IS NOT NULL AND NOT paidReimbursementExists(id)`. The stamp test keys on `approved_at`, not `approved_by_user_id`: `schema.ts` makes `approved_by_user_id` `ON DELETE SET NULL` and gives `approved_at` no FK, so a later-deleted approver account cannot erase a genuine decision. No marker column ("derived, never marked", `ledger-reimbursement-link.ts`). The predicate is one exported SQL fragment used by both consumers. An under-threshold Sweep posts immediately with a creation-time `board_minute` and no `approved_at` (Transfer/Sweep branch of `POST /api/admin/ledger/transactions`), so it is excluded. **Amended by DECISION-117:** the predicate lives in `src/lib/ledger-board-decision.ts` (not the queries module) as two exports built from one private posted-half, `boardApprovalPredicate` and `boardDecisionPredicate`, and has **three** consumers (the Recently decided list, the `?txn=` resolver and the co-sign writer), not two.
2. **Rejections have their own columns.** `rejected_by_user_id` (FK `users`, `ON DELETE SET NULL`) and `rejected_at`, nullable, stamped on both legs by the reject route in the same pinned UPDATE. The approve columns are never reused for a rejection (`approvedAt` is the lock marker every PATCH/DELETE/split/waive guard keys on). No back-fill: production had 0 rejected rows on 2026-10-10. Approve and reject are **not** written to `ledger_audit_log` (a corrections vocabulary); the gap that a lost race or a later Delete leaves no decision trace is B-157.
3. **One decision helper, race-safe.** `decideTransaction()` (`src/lib/ledger-approval-decision.ts`) is the only code that approves or rejects. It locks the target and its partner leg with one `SELECT ... WHERE id = $id OR transfer_group_id = (subselect) ORDER BY id FOR UPDATE`, re-checks `status = 'pending'` and the self-record rule on the locked rows (the actor may not have recorded **either** leg), then runs one UPDATE pinned on `status = 'pending'` and throws a private rollback sentinel when the affected count differs from the locked count (a plain `return` from `db.transaction` commits). A loss answers `409` with a typed `ApprovalConflictBody` (`code`, `decision`, `deciderName`, `decidedAt`, `decidedByViewer`) from the client-safe carrier `src/lib/ledger-approval.ts`. The decider's name is `users.name` through `displayDeciderName()`, which returns `null` for a blank value or any value containing `@`; the UI then says "a board member". It never shows an email address. "Who decided" means who posted or rejected the entry; later co-signatures (DECISION-117) are endorsements, not decisions, and are listed separately.
4. **Visibility.** The decider's name, the board-minute citation and the decision time are visible only to `ledger.approve` holders: the history and the resolver live in `src/lib/ledger-approval-queries.ts`, imported only by the Approvals page (enforced by a source-scan test). The rejection reason was already shown on the register to `ledger.view` holders and stays so. No new `FEATURES` key, no role-binding change.
5. **One callback guard.** Every post-sign-in redirect target passes through `safeCallbackPath()` (`src/lib/safe-callback-path.ts`, zero imports): a single leading `/`, no `//`, no backslash, no control or whitespace character, normalized against a dummy origin and re-checked, length-capped; a same-origin *absolute* URL is accepted only when the caller passes its `origin` (Auth.js appends an absolute `callbackUrl` after an OAuth error). The proxy preserves `pathname + search`. Call sites: `src/proxy.ts`, `src/app/signin/page.tsx`, `src/app/register/page.tsx`; a source-scan test forbids a raw read of `callbackUrl`.

**Rationale:** Each rule exists because the "obvious" version is a defect: a lock-stamp history misattributes treasurer payments, a status-then-update decision publishes a wrong "who approved" on a governance record, and a raw callback is a redirect. The cost is two nullable columns, one helper and two small pure modules, all within existing patterns (`StaleMoveRollback`, `ledger-correction.ts`, `html-escape.ts`).

**Accepted residuals and the live check that records each (rule: no unmeasured claim on a money, permission or credential invariant):**
- *The rollback sentinel (step 5 of item 3) is believed unreachable while the row lock holds; it is pinned by a mock test, not measured live.* Phase 5 check L1 runs two concurrent decisions on one row and records the observed outcome as `n/n` of one 200 plus one 409 and exactly one approver stamp in the database.
- *A lost race, a later Delete of an approved row, or a corrected minute leaves no decision trace* (B-157, deliberately out of scope). L1 records that the single surviving stamp is the winner's; nothing records the loser. Observed 6/6 in Increment 1; after the `lockDecisionPair()` extraction the approve-vs-approve and approve-vs-reject races re-ran 20/20 per pass, five passes (2b).
- *A non-reimbursement row stamped with `approved_at` and `board_minute` by some path other than this route (an import or script) would appear as a board decision.* Measured 2026-10-10: 1 such row, 0 stamped-without-minute. Phase 6 check L2 (orchestrator, read-only counts) records that the History count equals the Verify-First `board_approved_rows + rejected_expense_legs` at that time.
- *`redactQueuedEmailHtml()` leaves `?txn=<uuid>` readable.* Basis: the hex-run pattern needs 32 contiguous hex characters and a UUID is hyphen-broken, and the query-value pattern matches only parameter names containing token, key, secret, code, pass, pwd, auth, sig or session. Observed 2026-10-10 (2a qa, L3): the queue view shows `?txn=<uuid>` readable.
- *The encoded `?txn=` survives the Google OAuth round trip.* Believed, unmeasured; not scriptable. L4 is a manual run with a real test Google account and remains unmeasured until the user runs it, so `Resolved` above does not imply it was measured. The password sign-in path, the hostile-callback checks and the Google-button cookie assertions were measured in 2a.

**Impact:** `src/lib/db/schema.ts` and one idempotent migration (Increment 2); new `src/lib/ledger-approval.ts`, `ledger-approval-decision.ts`, `ledger-board-decision.ts` (DECISION-117), `ledger-approval-queries.ts`, `safe-callback-path.ts`; both approve/reject routes become thin; `src/proxy.ts`, `signin`, `register` call the guard; `getPendingApprovals()` select list gains the two columns. Follow-ups: B-155 (reset-password chain carries the callback), B-156 (receipt link in the Approve dialog), B-157 (decision audit rows). At release, tech-lead adds a Key Patterns note that any new `callbackUrl` consumer goes through `safeCallbackPath()`.

---

## DECISION-115: The treasurer role is sufficient on its own: ledger.manage binds to treasurer; email_queue.manage is a new narrow key; the queue viewer redacts credentials; nav-to-page parity and role bundles are tested (amends DECISION-109 item 5)

**Treasurer confirmation 2026-10-02:** the second (non-admin) holder of the `treasurer` role gaining the full `ledger.manage` tier and Email Queue access on deploy is accepted — "yes".

**Status:** Resolved
**Date:** 2026-10-02
**Amends:** DECISION-109 item 5, the clause "`ledger.manage` is bound to `admin` only and the treasurer is one of the two admins".
**Design:** `docs/work-log/2026-10-02-treasurer-permission-baseline.md` (Phase 1 analyst, Phase 2 architect, Phase 3 tech-lead).

**Context:** The club's next treasurer will probably not be an administrator (treasurer, 2026-10-02), and production already has a
non-admin holder of the `treasurer` role. Every ledger correction and structure ability (reopen or discard a reconciliation, move
or delete a settled entry, categories, settings, receipt waivers, compliance filings, fund edit, donor delete) is gated on
`ledger.manage`, which only `admin` held. The Email Queue was gated on `admin.users`, which a treasurer must never hold (it can
grant itself `admin`). The queue page also renders every stored email body, including live password-reset links.

**Decision:**
1. **Bind, do not split.** `ledger.manage` is bound to the `treasurer` role by migration. The ability set is the one the
   admin-treasurer holds today; a corrections/controls split would touch 32 routes and 15 pages for two rare abilities.
   Revisit if the club wants a second person with corrections but not controls (split along corrections vs controls).
   `ledger.manage` is **not** a second approver (still true); real separation of duties is `ledger.approve`, the self-approval
   block, reconciliation tie-out, the monthly statement to the board, and the audit log.
2. **Accepted residual risks:** (a) a treasurer can raise the disbursement approval threshold and then record a large expense that
   needs no approval; (b) a treasurer can waive receipts on entries they recorded (a reason is recorded); (c) fund opening-balance
   edits, donor deletes and settings changes were unaudited and now each write a `ledger_audit_log` row (`fund_updated`,
   `donor_deleted`, `ledger_settings_updated`; same transaction, plain text, no email addresses, **no reader yet**, tracked as
   B-132 and folded into B-115); (d) reopen/re-close still leaves no audit row once re-closed (attributed only while open).
3. **New key `email_queue.manage`** (view and retry the outbound mail queue), category `email_queue`, bound to `admin` and
   `treasurer` only. **[Corrected 2026-10-02: as filed, this item also bound the key to "every role holding `admin.users`". That
   inherit-to-`admin.users`-holders statement was dropped and did not ship; see the correction note below.]** For one release the
   Email Queue consumers accept `email_queue.manage` **or** `admin.users`, through the shared `EMAIL_QUEUE_FEATURES` constant
   (`src/lib/permissions.ts`), at five sites: the nav entry's `requiredFeature` (the same pair, spelled inline, pinned to the
   constant by `email-queue-gate-parity.test.ts`), the Email Queue page, the retry route, the admin layout's failed-count query and
   the sidebar badge. The proxy derives the `/admin/email-queue` rule from the nav entry (DECISION-082), so existing administrators
   are not bounced. `admin.users`, `admin.roles`, `club_files.manage` and `welcome_packet.manage` are never bound to `treasurer`.
4. **Queued email bodies carry credentials, so any viewer of them must be treated as holding every credential they carry.**
   `forgot-password` and the new-member welcome email persist a live reset link in `email_queue.html`, and the queue page renders
   it. Before `email_queue.manage` can be held by a non-admin, the page redacts, for every viewer and server-side before any body
   reaches the browser, credential-bearing query values, `XXXX-XXXX-XXXX` temporary-password shapes and any run of 32 or more hex
   characters (`redactQueuedEmailHtml()`, `src/lib/email-queue-view.ts`). Retry reads the stored row and is unaffected. **Regex
   only, no per-row marker column:** a marker would protect only rows written after the deploy, and the regex is retroactive on
   every row already queued. The two credential-bearing templates are extracted to named builders in `email-compose.ts` so the
   tests and the senders share one source. Any new surface that renders persisted email bodies must apply the same function
   (B-135 inventories the others). Accepted residual: the queue also shows mail addressed to `info@` (contact form, applications,
   suggestions) carrying submitters' contact details; those are already in a club inbox the board reads.
5. **Parity is tested, not registered.** `admin-page-feature-gates.test.ts` asserts each nav item's `requiredFeature` appears in
   its page's source and that a gated page has a nav `requiredFeature` (or a reasoned allowlist entry), with synthetic negative
   controls so the check cannot be vacuous. `default-role-bundles.test.ts` parses the migrations (test file only, no TS constant)
   to compute seeded role bundles and asserts: the `treasurer` bundle covers the Treasury nav except Approvals (which
   `treasurer` plus `board_member` covers; `ledger.approve` is deliberately a board act), holds no `admin.*` key,
   `club_files.manage` or `welcome_packet.manage`, and the `budget_committee` bundle satisfies the budget write gate. The test
   fails loudly on a `role_features` statement it cannot read if that statement mentions `treasurer` or `budget_committee`. A
   control-to-route registry and a hand-kept control table were rejected as a second declaration layer; the budget family shares
   one `BUDGET_WRITE_FEATURES` constant instead. The tests do not see an inline `canManage` boolean versus the `fetch()` it
   triggers, nor a runtime grant at `/admin/permissions`; the Phase 5 persona click-through covers those.
6. **`POST /api/admin/ledger/categories`** accepts `ledger.manage` or `budget.edit` through `BUDGET_WRITE_FEATURES`, now also the
   spelling in the other nine budget gate sites and both budgeting pages. A caller without `ledger.manage` gets a plain-language
   403 if the body sets `countsAsGiving: false` or a non-empty `form990Line` (they feed the philanthropy dashboard and the 990
   worksheet); the existing dialog always sends `countsAsGiving` (default true), so presence alone cannot be the trigger.
   Rename, flags, merge and impact stay manage-only. `/admin/events` admits `events.announce` holders, as its nav entry already
   promised; `/admin/events/[id]` still requires `events.edit`.
7. **Audit helper.** The three new rows go through one thin same-transaction helper, `recordLedgerAuditNote()` in
   `ledger-audit.ts` (throws, so a change with no audit row cannot commit), not three hand-rolled inserts. It is the fold target
   for B-115 / B-95 and does not touch `recordLedgerAudit()`'s typed correction path or the board-visible reader, whose action
   filter excludes the new actions. A fund or settings PATCH that changes nothing writes nothing.
8. **Known limitation.** Roles and features reach the JWT only at sign-in; the proxy, layout and sidebar read the JWT, pages and
   APIs read the database (60-second cache). After a role change the person must sign out and back in, and a page that still
   bounces within about a minute of re-signing in needs a minute and a reload (QA observed this). **[Corrected 2026-10-02: as
   filed, this item also said existing administrators would be sent to `/access-pending` on release day until they re-signed in,
   and accepted that with a release-note line. That did not ship.]** Existing administrators are **not** bounced: their JWT lacks
   `email_queue.manage`, but the accepted-pair gate in item 3 lets their `admin.users` through. No auth change is made here (B-131).
   **Sequencing constraint for the follow-up that removes `admin.users` from the Email Queue gate (B-136):** it must wait for B-131
   to ship or for 30 days to pass (the JWT lifetime, NextAuth default), whichever comes first. Otherwise an administrator who signed
   in before migration 0110 still has no `email_queue.manage` in the token, and the bounce this release avoided comes back.
9. **Replay semantics.** Migrations re-run every deploy and bind with `NOT EXISTS`, so a runtime revoke of a seeded binding is
   re-created on the next deploy. Narrowing `treasurer` later requires a migration with an explicit `DELETE`.

**Rationale:** The decision converts an implicit, accidental property (the treasurer is also an admin) into an explicit one without
widening anyone's real authority, and it closes the one path by which a key that looks harmless (`email_queue.manage`) was
admin-equivalent (a reset link read from the queue). Tests are placed where the failures actually happened: a nav entry and its page
disagreeing (five proxy incidents, Email Queue, Events) and a seeded bundle drifting from what the role needs. Cost accepted: a
one-time re-sign-in, three audit rows with no screen, and a regex that hides credentials but not personal data.

**Impact:** One migration (feature row, bindings to `admin` and `treasurer`, `ledger.manage` description update; seed data only, no
schema column change);
`permissions.ts` (key, category, descriptions, nav `requiredFeature`, `BUDGET_WRITE_FEATURES`, `EMAIL_QUEUE_FEATURES`); `permissions-server.ts`
(`hasAnyFeature` takes `readonly FeatureName[]`); Email Queue page, retry route, layout and sidebar; `email-queue-view.ts` and
`email-compose.ts` builders with the two senders; categories POST and nine budget routes; `/admin/events` page gate; fund PATCH,
donor DELETE and settings PATCH audit rows; comment-only `schema.ts`; new and extended tests. Follow-ups: B-131 (JWT refresh),
B-132 (audit reader, fold into B-115), B-133 (description parity sweep), B-134 (budget literal sweep; shipped in v1.88.0), B-135
(inventory of persisted-body readers), and from Phase 6: B-136 (remove `admin.users` from the Email Queue gate), B-137 (front door
for roles without `admin.dashboard`), B-138 (hide the manage-only fields in the create-category dialog), B-139 (360px sticky header
overlap), B-140 (bare "Forbidden" 403 copy). B-108's work-log line "`ledger.manage`: admin only today" is stale after this ships. The 30-day security
review checklist gains: "any viewer of persisted email bodies must be treated as holding every credential those bodies carry."

**Correction note (2026-10-02, tech-lead, from the Phase 6 SHIP WITH NOTES verdict):** Items 3 and 8 and this Impact paragraph, as
originally filed, described a design that did not ship. Filed: `email_queue.manage` is bound to `admin`, `treasurer` and every role
holding `admin.users`, replaces `admin.users` on the Email Queue consumers, and existing administrators are bounced to
`/access-pending` until they sign out and back in. Shipped: the key is bound to `admin` and `treasurer` only (no inherit
statement); the five consumers accept `email_queue.manage` or `admin.users` for one release via `EMAIL_QUEUE_FEATURES`, so existing
administrators are not bounced, at no extra exposure because `admin.users` already outranks the queue (production check on
2026-10-02: only `admin` holds `admin.users`, and `admin` holds the new key by migration). The follow-up that drops `admin.users`
(B-136) must change all five sites together and must wait for B-131 or 30 days. Every other item stands as filed. The filed wording is
quoted in the bracketed notes above and in this paragraph rather than rewritten silently.

---

## DECISION-114: Paid reimbursements are reconcilable and correctable through a dedicated audited route; the approved-row guard stays unconditional (amends DECISION-099, 106, 110)

**Status:** Resolved
**Date:** 2026-10-02
**Amends:** DECISION-110 item 3 (reader scope: moves and deletes become moves, deletes and corrections), DECISION-099 item 4 (clarified, not changed), DECISION-106 item 3 (stamp unchanged).

**Decision:** Phase 2 rulings (architect) and Phase 3 implementation choices (tech-lead) for
`docs/work-log/2026-10-02-reimbursement-reconcilable.md` (B-108). Items 1 to 8 are architectural; 9 to 16 are implementation.

1. **Pay captures the money's location.** Mark Paid requires a bank account (active, of the fund's entity) and takes an optional
   check number, written in the same insert. A paid reimbursement previously posted an approved, locked expense with no bank
   account, which can never be a reconciliation candidate (`getCandidateTransactionsForMatching` filters on the session's account).
2. **A dedicated route, not a carve-out in PATCH.** `POST /api/admin/ledger/transactions/[id]/correct` (GET preview on the same
   route) is the only write path that touches an approved row. The PATCH/DELETE/split `approvedAt` guards remain unconditional and
   evaluated before the body is parsed (DECISION-099 item 4). The route accepts exactly two operations, each with an exact-key
   allowlist: `fill_bank_account` (fill-null only, atomic `WHERE bank_account_id IS NULL`, no typed reason, record tier) and
   `correct` (category, budget line, date, payment method, check number, memo, bank account; reason 10-500 required). Amount, flow,
   fund, party, status, receipt and the approval stamp are never writable here.
3. **Eligibility is derived, closed and server-side.** A row is correctable only if a `ledger_reimbursements` row with
   `status = 'paid'` links to it (`EXISTS` on `ledger_transaction_id`) and the row is a posted, approved expense that is not a
   transfer leg or a dues row; no marker column. Every other approved row is refused uniformly (403 `not_correctable`).
   Widening the eligible set requires a new DECISION.
4. **Closed-session arithmetic cannot move.** Bank account and date change only while the row is unmatched and unreconciled; the
   remaining fields are read by no tie-out. The permission tier reuses `requiredMoveTier()` (reconciled or prior-fiscal-year
   needs `ledger.manage`), except `fill_bank_account`, which is record-tier (it changes no reported figure). The submitter of the
   reimbursement may not repair or correct its row (`isOwnReimbursementRequest`).
5. **Corrections, not offsetting entries.** The lock copy's "record a refund entry" advice is wrong for an expense (a reversal would
   be income and misstate revenue and giving; DECISION-110 item 5). A paid reimbursement shows a `paid_reimbursement` lock kind
   with Correct/Add-bank-account actions. A wrong amount remains a refund entry, out of scope.
6. **Audit.** One new action, `transaction_corrected`, own `v: 1` payload, written with `recordLedgerAudit(tx, ...)` in the same
   transaction. DECISION-110 item 3 widens from "moves and deletes" to "moves, deletes and corrections"; same page, same gate,
   same window and caps. `AuditPayloadFor` becomes an action-keyed `AuditPayloadMap` (a missing entry is a compile error).
7. **Create-from-bank-line is guarded server-side.** A debit expense line with a candidate reimbursement-derived expense of the same
   amount within 30 days returns 409 `possible_duplicate` unless `acknowledgeDuplicate: true` (advisory, never a hard block).
   `findDuplicateCandidates` is generalized into one parameterized finder in `src/lib/ledger-duplicate-candidates.ts`; the
   cross-entity move wrapper is unchanged.
8. **Not a durable-claim path.** No sent-claim is written and no email is sent by the new route; DECISION-102/103 do not apply.
9. **Route shape.** Explicit `operation` discriminator with a separate exact key set per operation (never inferred from which keys
   are present). Guard order, identical for GET and POST: permission (before any row read), uuid, body shape (no DB), row
   `FOR UPDATE` as the first statement, `not_correctable`, `own_request`, `stale` (POST), state, `no_change`, tier, semantic input,
   statement rule, pinned UPDATE, audit row last. A `return` inside `db.transaction` commits, so a zero-row pinned UPDATE throws a
   private sentinel (DECISION-113 X1). The stale token is compared in application code and is only a partial guard; the real
   guard is re-deriving match, reconciled mark and session on the locked row. One evaluator serves GET and POST; GET accepts an
   optional `txnDate` / `paymentMethod` proposal so warnings and refusals show before Save.
10. **An unreconciled row cannot be moved to an earlier date that would newly hide a visible monthly statement: 409
    `would_hide_statement`** (refuse, not warn; orchestrator decision 2026-10-02). The month gate hides any month with a posted,
    unreconciled row on or before its month-end, except outstanding expense checks, so the same predicate is applied to a change of
    payment method away from Check. It reuses the statement gate's own predicate (`rowGatesStatement`, `monthGatedByRows`), pinned
    by a brute-force equivalence test, never a second rule. Same-month and later dates are allowed with the existing
    sent-statement warning (checked for both the old and the new month).
11. **Tier for `correct`** is `requiredMoveTier()` on the row plus the new date: moving into a prior fiscal year adds
    `prior_fiscal_year`, and a date that changes fiscal year adds `fiscal_year_change`; either makes the correction a
    `ledger.manage` action. `fill_bank_account` never needs it.
12. **Shared homes (duplication rule).** `CHECK_NUMBER_MAX_LEN` and `normalizeCheckNumber` move to `src/lib/ledger.ts` (pure,
    client-safe) and all five call sites migrate (three existing routes, the pay route, the correct parser); the reimbursement
    payment-method set, `pickDefaultBankAccount`, a strict round-tripping `parseIsoDate` and the budget-line pick validator join
    them. The three inline `parseDate` copies accept `2026-02-31`, which Postgres rejects with a 500; the transactions POST and
    PATCH copies are left for B-94. `listActiveBankOptions()` (cross-entity move) deliberately does not use
    `pickDefaultBankAccount`: there a default flag is not evidence of where a gift landed (DECISION-112).
13. **One definition of "reimbursement-derived"** lives in `src/lib/ledger-reimbursement-link.ts` (a SQL `EXISTS` fragment, a
    register id-set query and the row loader), imported by the finder and the correction queries; it must not import
    `ledger-audit`. The member-surface firewall regex is widened to cover `ledger-reimbursement-correction(-queries)`.
14. **Pay validation placement.** The bank account is validated beside the fund, category and budget-line validators (on `db`,
    before the pay transaction); the account row is not locked either way. A body without `bankAccountId` is a 400 with a human
    sentence. The member's description is no longer overwritten: the dialog's "Note" field becomes a pre-filled "Register
    description" (the server still writes `note ?? description`). Existing memos are not migrated.
15. **Register and reader shapes.** `LockableRow.paidReimbursement` and `LedgerCorrectionRow.changes` are optional so existing
    fixtures compile; `editLockKind` (which mirrors the PATCH guards) is unchanged and a new `editLockDisplayKind` maps
    `approved` to `paid_reimbursement` for display. `MoveDuplicateCandidate` stays its own interface (the wrapper projects).
16. **`scripts/backfill-bank-account.ts` stays** (header note only: paid-reimbursement rows are repaired in the register). Production
    held exactly two null-account rows, both paid reimbursements, so the script has nothing left to own today; it remains the only
    bulk, dry-run-first tool for a future batch. The Phase 1 duplicate advisory inside the repair dialog is dropped (production has
    no twins and item 7 prevents new ones); the closed-period unwind goes in the Treasury Guide.

**Rationale:** The treasurer-self-sufficiency goal (2026-10-02): next year's treasurer must be able to pay, reconcile and correct a
reimbursement without SQL. The approved-row lock exists to protect a closed session's arithmetic and board-visible finality, and
none of the allowlisted writes can move either (bank account and date are refused once matched or reconciled; the rest are read by
no tie-out). An unconditional PATCH guard plus a closed-set, allowlisted, audited route is narrower than any in-PATCH carve-out, and
keeps a future edit from widening it to every board-approved disbursement. Refusing a date change that would hide a published
statement costs the treasurer one extra step (reconcile first) and avoids a silent change to what members can see. The cost of the
design is one new route, two lib modules plus a small link module, and a third kind in the audit reader.

**Impact:** Pay route and dialog; new correct route and its two lib modules plus `ledger-reimbursement-link.ts`;
`ledger-correction.ts` / `ledger-audit.ts` / `<RecentCorrections>` (third kind); `ledger-transaction-lock.ts` (new lock kind);
`create-from-bank-line` route (GET, 409) and dialog; the register, Paid tab and reconciliation grid and picker;
`financial-report-queries.ts` (predicate extraction, no behavior change); check-number normalizer consolidated into `ledger.ts`;
generalized duplicate finder; comment-only `schema.ts`; Treasury Guide. No migration, no new key, no nav change. Follow-ups: B-85
(narrowed), B-129 (unique link index), B-130 (void or reissue a lost check), B-94 (the remaining `parseDate` copies).

---

## DECISION-113: Cross-entity move implementation shape: per-destination preview, policy then state then tier then input, acknowledgment settled before the UPDATE with throw-to-rollback, two separately built UPDATE shapes

**Status:** Resolved
**Date:** 2026-10-01

**Decision:** Implementation choices under DECISION-112 (design in
`docs/work-log/2026-10-01-cross-entity-transaction-move.md` Phase 3, rulings X1 to X13):

1. **The guard order is policy, then cross-entity state, then tier, then input**, identical for `GET` and `POST`
   (row-state block and `expectedFundId` first). A refused request never reports a lower-ranked reason: a denied
   direction never says "needs Manage", and a closed-session row shows its checklist to a caller who cannot reopen it.
   The cross-entity state checks run **prior fiscal year, closed session, legacy mark, open-session match**: the
   impossible refusal first, so a guided checklist never leads to a dead end.
2. **The preview is per destination.** Tier, warnings, bank-account options, impact, duplicate candidates and the
   `unlock` block live on each `destinations[]` entry; the top-level `tier` and `warnings` are removed. A tier refusal
   is a **200** with a per-destination denial (it was a top-level 403 in v1.86.0). Parity is stated per destination:
   every destination listed as allowed passes steps 1 to 6 in POST, and every denial carries the code and status POST
   returns. The only GET-only code is `dest_no_active_bank_account`; step 7 (input) refusals are POST-only.
3. **The two UPDATE shapes are built by two separate exported functions** (`buildSameEntityMoveSet`,
   `buildCrossEntityMoveSet`) and their key sets are pinned by tests. The same-entity shape can never contain
   `bankAccountId` or `entityId`, which is the premise of the reconciled carve-out in DECISION-109 item 4. A same-entity
   request carrying `destBankAccountId` is a distinct 400 (`dest_bank_account_not_allowed`), not a silent ignore.
4. **Acknowledgment settlement runs before the pinned UPDATE, and a zero-row UPDATE throws a private rollback
   sentinel.** Returning from a `db.transaction` callback commits, so "settle, UPDATE, `return` a 409 on zero rows"
   would persist the acknowledgment stamp or deletion while the row stayed put. The sentinel is caught only in
   `executeFundMove()` and mapped to `409 stale`; any other error propagates to the route's 500. The stamp value is the
   source entity id captured from the locked row, never a join. Same-entity moves skip settlement entirely.
5. **Where the new code lives.** `ledger-fund-move-queries.ts` stays the evaluator and `executeFundMove`;
   read-only preview computation is in `ledger-fund-move-preview.ts`; settlement is in `ledger-fund-move-ack.ts`
   (pure `decideAckOutcome` plus the transaction step); the issuer join fragment is the single
   `ackDoneeEntityId` in `ledger-ack-donee.ts`. `getLaterClosedSessionForAccount()` is left alone and a sibling
   `listLaterClosedSessionsForAccount()` returns the newest-first list the checklist needs (the shipped function
   returns only the earliest later session, which is itself not reopenable while a later one is closed).
6. **Audit parser versioning.** `parseVersioned(text, allowedVersions)`; the moved action accepts 1 and 2 with
   per-version field guards, the deleted action accepts only 1; failures degrade to `{ raw }`. Same-entity moves keep
   writing `v: 1`. `details.entityId` stays the source entity so a v1-only reader still lists the move under it.
7. **The sweep prefill reads the audit row**, not the clock: `getLatestFundMove()` supplies the source label and the
   `America/New_York` date; with no audit row the memo makes no "moved" claim. This also closes B-102.
8. **`MoveResponse` carries the destination `entitySlug`**, and the dialog builds the sweep deep link from it, because
   the dialog's own `entitySlug` prop is the register's entity (on the Foundation register it would build a link that
   validates to nothing).
9. **Static correction copy never hard-codes an account name** (the Delete-dialog mirror pointer says "in the bank
   account the money landed in"), and the warning for a Foundation statement says "Foundation", not the shipped
   hard-coded "Administrative".

**Rationale:** Items 1 to 3 make the preview and the execute path unable to disagree and keep the one column
reconciliation is keyed on out of reach of the same-entity path. Item 4 is the one place a natural-looking
implementation silently corrupts data. Items 5 to 9 keep each rule in one place (CLAUDE.md duplication rule) and avoid
two latent bugs (the wrong deep-link entity, the clock-derived memo date). The cost is a wider preview type and about
three more modules than the minimum.

**Impact:** `ledger-correction.ts`, `ledger-fund-move-policy.ts`, `ledger-transaction-lock.ts`,
`ledger-fund-move-queries.ts`, `ledger-audit.ts`, `ledger-transaction-validation.ts` (returns the bank account name),
`reconciliation-queries.ts` (+1 function), the move route, the dialog and register files listed in the work-log
Phase 3. Existing tests that change shape are enumerated there. No new dependency; no email.

---

## DECISION-112: Cross-entity move of an income row, Foundation Charitable to Club Activity (one cell); acknowledgments record their issuing entity; audit payload v2 (amends DECISION-109 item 3)

**Treasurer confirmation 2026-10-02:** (a) prior-fiscal-year cross-entity moves stay refused — the treasurer's answer to Open Question 3 is "no, it should not be movable"; B-126 is reduced to its part (a), the disabled button with a reason plus a guide sentence; (b) Open Question 2 answered: the only cross-entity cell will ever be Foundation Charitable → Club Activity; no mirror, no further cells (B-96 is closed as won't-do).

**Status:** Resolved
**Date:** 2026-10-01

**Decision:**

1. **The cross-entity restriction in DECISION-109 is relaxed for exactly one cell:** `flow = income`, a Foundation
   `charitable` fund to a Club `activity` fund, through the existing `GET/POST /api/admin/ledger/transactions/[id]/move`
   endpoint with one new optional body key, `destBankAccountId` (required for a cross-entity move, forbidden for a
   same-entity one). Every other cross-entity pair stays denied, each with its own code: `charitable` to
   `administrative` is `away_from_public`; `activity` or `administrative` to `charitable` is
   **`club_to_foundation_not_supported`**, because the sweep is the only way Club money reaches the Foundation and its
   board-minute reference is what gates it; any other cross-entity pair (including every cross-entity expense) is
   `cross_entity`. The supported answer for the mirror case is delete the Club entry and enter the gift on the
   Foundation's register, which is bank-consistent because the re-entered row lands on the account the cash touched.
2. **The two direction policies still must not be merged.** The new cell is denied by `checkTransferDirection()` (the
   one-way valve), so the mutual-exclusion test stays literally true; the sweep's own cell (`activity` to
   `charitable`) is denied by the move policy. This move reclassifies provenance (the cash was never in the
   Foundation's account); it is not a movement of value.
3. **The reconciled-row carve-out of DECISION-109 item 4 does not extend.** A cross-entity move must change
   `bank_account_id`, the column reconciliation is keyed on. A cross-entity move requires the row to be unreconciled
   by either mark, not matched in a reconciliation session, and dated in the current fiscal year. The dialog guides the
   treasurer through reopen, unmatch, move, give the freed bank line its right entry, re-close and sweep, and
   automates none of it. Reopening a session can hide the Foundation's monthly member statements from that month
   onward until the session is closed again, and the guidance says so.
4. **`LEDGER_MANAGE` for every cross-entity move**, evaluated server-side from (row, destination) on the
   `FOR UPDATE` row. The tier is a function of the pair, so the preview reports it per destination. No new `FEATURES`
   key. It is a permission, not a second approver.
5. **Acknowledgments record who issued them.** `ledger_acknowledgments.donee_entity_id` (nullable FK to
   `ledger_entities`, no cascade, write-once) is written at creation, by the idempotent backfill (NULL rows only), and
   by the move (`COALESCE(existing, source entity)` inside the move transaction). Readers that **describe the receipt**
   follow it; readers that **sum money** follow the transaction. A **sent** acknowledgment is kept (its `sent_at`,
   `sent_via`, letter text, file key and donor are never touched); an **unsent** one is removed and the removal is
   audited. A name/EIN/classification snapshot was rejected: `letter_text` already snapshots the letter, entity rows
   are immutable in practice, and an id gives a join, a gate and an "issued elsewhere" test.
6. **Audit:** cross-entity moves write `v: 2` (both entities, both bank accounts, donor, acknowledgment outcome, both
   entities' sent-statement months); same-entity moves keep `v: 1`; the parser accepts both; the Recent corrections
   reader lists a move under either entity.
7. **No board-minute reference on the move itself.** Controls: `LEDGER_MANAGE`, a required reason, a required
   destination bank account, the unreconciled-and-unmatched precondition, the both-entity audit row and reader, and the
   board-minuted sweep that must follow for the money to reach the Foundation. The asymmetry is stated plainly: the
   sweep needs a minute because it moves Club money to the Foundation; this move pulls Foundation-recorded money into
   the Club on one admin's say-so. If the board treats that as a board act, the flip is one required input and one
   audit field.
8. **Whether the Foundation's receipt is still the right document is not a ledger decision.** The ledger preserves it
   as issued and warns; the guide tells the treasurer to confirm with whoever advises the club on tax matters and to
   mention a receipted-gift move at the next board meeting.

**Rationale:** The treasurer's next occurrence is a gift deposited into the Club's account but booked to the
Foundation with a receipt already sent. Deleting is blocked by DECISION-110 (a sent receipt is the IRS substantiation
record), and delete-and-re-enter would destroy that record. Moving it keeps the donor, the date, the check number and
the receipt, and the sweep that follows is the existing minuted path.

**Residual risk, stated plainly:** provenance is not machine-verifiable. A `LEDGER_MANAGE` holder can reclassify any
unreconciled, unmatched, current-year Foundation income row into the Club. The money stays public in the Activity Fund
(it leaves only through a minuted sweep or Activity expenses). A second residual, found by QA and closed in the same release (B-105): `match/route.ts` read a
transaction's bank account without a lock and inserted afterwards, so a match request whose read landed inside a move's
transaction could leave a Club row matched to a Foundation bank line, and the close-time tie-out did **not** surface it
(close checked amounts and posted status, never the matched row's bank account; QA reproduced the orphan 4 of 4 and a
clean 200 close). The match route now re-verifies each row's account and status under `FOR UPDATE` in its write
transaction (409 `transaction_account_mismatch` or `transaction_not_posted`), and the close route refuses
(400 `transaction_account_mismatch`) when any matched transaction's account differs from the session's. The bank-account
PATCH's read-then-write is covered only by the close-time refusal.

**Impact:** `ledger-fund-move-policy.ts` (one allowed cell, one new code, T1 becomes two cells), `ledger-transaction-lock.ts`,
`ledger-correction.ts` (parser v2), `ledger-fund-move-queries.ts` (+ preview and acknowledgment siblings),
`ledger-ack-donee.ts`, `ledger-audit.ts`, the move route and dialog, both registers, the Treasury guide. One schema
change (one column) and one idempotent migration; no new dependency; no email. The CLAUDE.md "Ledger corrections"
paragraph is rewritten at ship time. Follow-ups: B-98 (re-aimed, ships in this increment), B-104 to B-107; implementation
shape is DECISION-113.

---

## DECISION-111: Move/delete implementation shape: one evaluator for preview and execute, validate-on-change, pinned reconcile UPDATE, client-safe vocabulary split from the server-only audit module

**Status:** Resolved
**Date:** 2026-10-01

**Decision:** Implementation choices under DECISION-109 and DECISION-110 (design in
`docs/work-log/2026-10-01-move-or-cancel-transaction.md` Phase 3):

1. **Preview and execute share one evaluator.** `ledger-fund-move-queries.ts` has a single
   `evaluateFundMove()`; `GET` calls it on an unlocked read, `POST` calls it on the `SELECT ... FOR UPDATE` row
   inside `db.transaction`. `GET` returns the same status and `code` `POST` would return for any state-based refusal
   (a parity test enforces it), so the dialog can never show a green preview the server then refuses.
2. **The tier is computed server-side on the locked row.** `POST` does no pre-read: the first statement in the
   transaction is the lock, and `needsManage` is derived from that row. `LEDGER_MANAGE` is resolved once up front
   as a boolean (`hasFeature`), never trusted from the client.
3. **The reconcile toggle's refusal is pinned inside the UPDATE**, not read-then-write:
   `UPDATE ... WHERE id = $id AND reconciled_session_id IS NULL RETURNING id`, with a follow-up lookup to choose
   404 or 403 only when no row returns (the DECISION-108 pattern). No `FOR UPDATE` is needed for a single statement.
4. **Bank-account validation (PATCH) runs only when the submitted `bankAccountId` differs from the stored one.**
   The edit form resends the unchanged value on every save; validating it unconditionally would block unrelated
   edits on a row whose account was later deactivated or that predates the check (the DECISION-061 "genuinely new
   pick" rule). POST validates always. Non-UUID ids are 400 before any query (`isUuid()`), never a Postgres 500.
5. **Two modules, split on the client/server line.** `src/lib/ledger-correction.ts` is pure and client-safe
   (reason limits and normalizer, audit action constants, typed `before`/`after`/`details` payloads with builders and
   a never-throwing parser, the move/delete API response types, and the user-facing warning copy), so the dialogs can
   import it. `src/lib/ledger-audit.ts` imports `@/lib/db` (`recordLedgerAudit()`, `getRecentLedgerCorrections()`)
   and is the file the member-surface import guard protects. A client component importing one module for the reason
   limits would otherwise drag the database into the browser bundle.
6. **The delete audit row is one row per request**, `before` holding `{ v: 1, rows: Snapshot[] }` (one entry, or two
   for a transfer pair), `targetTransactionId = null` (the FK would be nulled by the delete anyway). The reader
   filters by entity in JavaScript after a bounded, action-and-date-filtered query; it never casts the `details`
   text column to jsonb in SQL, because Postgres may evaluate that cast on rows of other actions whose `details`
   is plain prose and fail the whole query.
7. **A new `LedgerDialogShell`** (admin/ledger) backs the two new dialogs so they do not become the third and fourth
   copy of the Radix Dialog chrome; `split-transaction-dialog.tsx` and `transaction-form-dialog.tsx` migrate later.
8. **"Record sweep now" is a deep link, not component state.** The moved row leaves the register that rendered the
   dialog, so the dialog's success step links to `/admin/ledger/activity?entity=<slug>&sweepFrom=<txnId>`; that page
   validates the row server-side and opens the existing sweep form prefilled. Nothing is prefilled that the
   treasurer must decide (the board-minute reference is never prefilled).

**Rationale:** Each item removes a way for two code paths to disagree (1, 2, 3), a way for a harmless edit to start
failing (4), or a build or privacy hazard (5, 6). The cost is two more small modules than the minimum; both are
pure or single-purpose and each has two or more real consumers.

**Impact:** No schema change. Files and order are in the Phase 3 design. The existing `split-transaction-dialog.tsx`
and `transaction-form-dialog.tsx` shells are left alone (follow-up noted under item 7).

---

## DECISION-110: Ledger audit trail generalized for transaction corrections; DELETE hardened; no `voided` status in v1

**Status:** Resolved
**Date:** 2026-10-01

**Decision:**

1. **`ledger_audit_log` is the single audit sink.** Two new `action` values, `transaction_fund_moved` and
   `transaction_deleted`, with self-describing JSON in `before`/`after` (fund and category names and slugs as well as
   ids, so a record stays readable after a rename or deactivation) and a typed JSON `details` payload (`v: 1`,
   reason, fiscal year, tier used, reconciliation session id, whether a successful financial-statement send existed
   for the month). No new column, no migration; `schema.ts` gets a comment-only update listing the new values.
2. **A shared `recordLedgerAudit(tx, ...)` writer** is introduced in `src/lib/ledger-audit.ts` (the DECISION-066
   "second real caller" threshold was passed long ago; there are seven hand-rolled `insert(ledgerAuditLog)` sites).
   New writers use it; migrating the seven existing sites is B-95.
3. **A minimal reader is part of this feature.** `getRecentLedgerCorrections()` feeds a read-only "Recent
   corrections" section on `/admin/ledger/compliance` (moves and deletes only, bounded window and row cap, no wider
   than that page's existing gate). A required reason nobody can read back is a ritual, not a control. Because a
   delete nulls its own audit row's `target_transaction_id`, delete rows are selected by action and date, and the
   snapshot JSON carries the original row id. `ledger-audit.ts` must never be imported from a member-facing surface:
   the reason is free text and may name a person.
4. **DELETE is hardened** (it was a silent data-loss path): a reason is required, in the JSON body (never a query
   string); a full row snapshot (for both rows of a transfer pair) is written in the same transaction; the row is
   locked `FOR UPDATE` and every guard is re-checked inside the transaction; and a delete is refused with 409 when a
   `ledger_acknowledgments` row for the transaction has `sent_at` set, because that foreign key is
   `ON DELETE CASCADE` and would destroy the donor's tax-substantiation record. An unsent acknowledgment is warned
   about and removed with the row.
5. **No `voided` status and no reversal pairs in v1.** A `voided` status could only ever apply to unreconciled,
   unapproved, posted rows, which is exactly what DELETE already handles; reconciled rows are real bank lines and
   approved rows are board-visible finality. Its only added value is retaining the row, which the audit snapshot
   delivers. Reversal pairs double every income and expense sum (990 revenue, impact giving, aged-fund trailing
   income, member statements). Revisit only if voiding approved disbursements is commissioned.

**Rationale:** Retention without a status column, readable by the people who need to read it, written atomically with
the change. The cost is a JSON-in-text convention (already the table's convention) and one reader query.

**Impact:** `src/lib/ledger-audit.ts` and `src/lib/ledger-correction.ts` (see DECISION-111 for why two), the DELETE
handler, the compliance page section, a comment block in `schema.ts`. Follow-ups: B-95, B-97.

**Amended 2026-10-02 by DECISION-114:** item 3's reader scope widens from "moves and deletes only" to moves, deletes and
corrections of paid reimbursements (a third action, `transaction_corrected`); same page, same gate, same window and caps.

---

## DECISION-109: Same-entity fund reclassification of an income row via a dedicated `POST .../transactions/[id]/move` endpoint; second narrow carve-out of the reconciled lock (amends DECISION-036 item 4, extends DECISION-099)

**Amended by DECISION-115 (2026-10-02):** item 5's statement that `ledger.manage` is bound to admin only ("the treasurer is one of the two admins") no longer holds — migration 0110 binds it to the `treasurer` role.

**Status:** Resolved (item 3's cross-entity denial is amended for one cell by DECISION-112)
**Date:** 2026-10-01

**Decision:**

1. **Fund immutability is relaxed for exactly one operation.** No earlier decision recorded that a row's fund could
   not change (it was an increment-1 default that became load-bearing). It now can change by moving an income row
   from an entity's Administrative fund to that entity's Activity fund, and by nothing else.
2. **It is a dedicated endpoint.** `GET /api/admin/ledger/transactions/[id]/move` returns a server-computed preview;
   `POST` executes with body exactly `{ destFundId, categoryId | null, reason, expectedFundId }` (any other key is
   400). `PATCH` does not accept `fundId` (400, "Use Move to another fund."), and its `donorId`-only carve-out
   (`RECONCILED_LOCK_CARVEOUT_FIELDS`, DECISION-099) is unchanged.
3. **The direction decision is `checkFundMove()`** in `src/lib/ledger-fund-move-policy.ts`, a pure sibling of
   `ledger-transfer-policy.ts`: a deny-by-default allow-list of one cell (same entity, `flow = income`,
   `administrative` to `activity`). The expense cell (`activity` to `administrative`) is its own denied branch with
   its own reason ("Moving expenses between funds is not supported yet", B-96); away-from-public income, any
   cross-entity pair, any unknown fund kind and a same-fund request are denied. **The two policies intentionally
   differ for Administrative to Activity** (a transfer is a movement of value and stays blocked; a move is a
   reclassification of a row's provenance and is allowed), so they must not be merged into one function. Each file
   carries a cross-reference comment and a unit test asserts the sets of allowed cells are disjoint.
4. **The reconciled lock is narrowed a second time.** A same-entity fund reclassification is permitted on a
   reconciled row because reconciliation is keyed on `bankAccountId` and bank-line matches: no session's opening,
   closing or tie-out arithmetic, no match link, no bank-account balance and no entity total can change. The lock
   keeps its full meaning for amount, date, flow, bank account, check number, DELETE and split. Approved, rejected,
   pending, transfer-leg and dues-synced rows get no carve-out.
5. **Tiering without a new key:** `LEDGER_RECORD` for an unreconciled current-fiscal-year row; `LEDGER_MANAGE` for a
   row that is reconciled (either the closed-session mark or the legacy `reconciled` flag) or dated in a prior
   fiscal year. The tier is computed server-side on the `FOR UPDATE`-locked row. Do not describe the tier as a
   second approver: `ledger.manage` is bound to `admin` only and the treasurer is one of the two admins.
6. **Required precondition:** `POST .../[id]/reconcile` refuses a row whose `reconciledSessionId` is set (403). Before
   this, the lowest-privilege ledger role could strip a closed session's lock in one click, making the tier decorative.
   The legacy per-row mark remains toggleable; closing the PATCH/DELETE legacy-reconciled gap is B-92.
7. **Audit and visibility** are DECISION-110: required reason, same-transaction audit row, board-visible reader.

**Rationale:** The treasurer's need is real and recurring (a donation deposited under the wrong fund). The
alternatives are worse: delete and re-enter destroys history and is impossible once reconciled, a contra pair
distorts every total, and a general editable fund field would reopen the Constitution Art. VII section 3(g) firewall.
A dedicated endpoint keeps the allow-list-by-shape discipline of DECISION-099 (the route has no field it could be
tricked into editing) while giving a move what PATCH cannot express: a direction policy, a reason, a preview,
`FOR UPDATE`, a state-dependent tier and a stale-write check.

**Residual risk, stated plainly:** provenance is not machine-verifiable, so a genuinely Administrative income row can
be moved into Activity. The move is a one-way ratchet (the reverse move is refused and Activity to Administrative
transfers are blocked), which fails toward restriction: money in Activity can only leave through a minuted sweep.
Compensating controls are the refusal of dues-synced rows, the required reason, the attributed audit row, the
board-visible reader, and the dialog saying the move cannot be undone.

**Impact:** New: `ledger-fund-move-policy.ts`, `ledger-transaction-lock.ts`, `ledger-fund-move-queries.ts`,
`ledger-transaction-validation.ts`, the `move/` route, `MoveTransactionDialog`. Changed: PATCH (400 on `fundId`),
reconcile route (guard), DELETE (DECISION-110). No schema change, no new `FEATURES` key, no role-binding migration,
no dependency, no email. Cross-entity moves are out (a cross-entity move would change `bankAccountId`, the one column
reconciliation is keyed on). Follow-ups: B-92, B-93, B-94, B-96.

---

## DECISION-108: Discarding a reconciliation session is a hard DELETE, open sessions only, with the status pinned inside the DELETE statement

**Status:** Resolved
**Date:** 2026-10-01

**Decision:**

1. **Hard delete, not a soft `'discarded'` status.** `DELETE /api/admin/ledger/reconciliation/sessions/[sessionId]`
   removes the `ledger_reconciliation_sessions` row; its `ledger_bank_lines` and `ledger_reconciliation_matches`
   go with it through the existing `ON DELETE CASCADE` foreign keys. No schema change, no migration.
2. **Only an open session is ever deleted, and the pin lives in the statement:**
   `DELETE ... WHERE id = $id AND status = 'open' RETURNING *` (plus `AND reopened_at IS NULL` when the caller
   lacks `ledger.manage`), inside `discardOpenSession()` in `src/lib/reconciliation-queries.ts`. It is never a
   read-then-delete and never a check in the route. When the statement returns no row, a follow-up lookup in the
   same transaction chooses 404 (no such id), 409 (exists, not open) or 403 (open, previously reopened, caller
   lacks `ledger.manage`), and nothing is written.
3. **Matches and transactions created from bank lines do not block a discard.** Discard removes the session, its
   statement lines and its match links, and writes nothing to `ledger_transactions`. A transaction created from a
   bank line stays in the books, unmatched, on the session's own bank account. The confirmation dialog warns
   about it; it is not detected, because nothing on the transaction records where it came from.
4. **Permissions:** `ledger.record` (the same key as create, upload, match, unmatch and close), plus
   `ledger.manage` only for a session whose `reopened_at` is set. No new `FEATURES` key.
5. **Audit:** one `ledger_audit_log` row in the same transaction, `action = 'reconciliation_session_discarded'`,
   both target FKs null (the `ack_letter_template_updated` precedent), counts only, never bank-line text.

**Rationale:**

- **Why the pin must be inside the DELETE.** `ledger_transactions.reconciled_session_id` references the session
  with `ON DELETE SET NULL` (migration 0059). Hard-deleting a *closed* session would leave every transaction it
  cleared with `reconciled = true` and a nulled provenance pointer, so a later reopen could not find or revert
  them (DECISION-036), and nothing would error. A check-then-delete leaves a window in which a concurrent `close`
  flips the row; the predicate inside the statement closes it atomically. A closed session therefore goes
  Reopen (`ledger.manage`, which reverts its transactions) and then Discard: two deliberate steps.
- **Why hard delete over a soft status.** The overlap check (`getSessionPeriodsForAccount()`, which has no status
  filter) and `UNIQUE (bank_account_id, statement_period_start, statement_period_end)` free the period
  automatically, which is the whole point (a mistaken session blocked creating the right one). A soft status adds
  a third state to a two-state column and a filter on every reader, and leaves raw bank descriptions in the
  database for no purpose. The audit row is the record that the session existed.
- **Why matches do not block (rejecting B-06's original rule).** B-06 sketched "blocked once any match exists".
  The treasurer's real case (wrong account, found after upload, possibly after matching) is exactly when matches
  exist; forcing an unmatch line by line recreates the problem. A match is only a link.
- **Why `ledger.record` and not `ledger.manage`.** Discarding an open draft is strictly less destructive than the
  posted-transaction hard delete that `ledger.record` already allows. The stricter key applies only where the
  session once stood as a settled period.
- **Tradeoff named:** counts in the audit row and toast are taken inside the transaction under READ COMMITTED, so a
  match inserted in the same instant by another user can be missing from the count. Fine for now because the audit
  row is a trail, not a ledger; take `SELECT ... FOR UPDATE` on the session row first if exactness ever matters.

**Impact:** `DELETE` handler in `[sessionId]/route.ts`; `discardOpenSession()` in
`src/lib/reconciliation-queries.ts`; `isUuid()` in `src/lib/utils.ts`; a `Discard session` button on the
detail page header; a comment-only update to `ledgerAuditLog` in `src/lib/db/schema.ts`; a short addition to the
Treasury User's Guide. Closes B-06 (its blocking rule deliberately not adopted); B-86 tracks a created-from-bank-line
marker. Phase 2 was skipped for this work on the strength of exactly this decision: any move to a soft status,
direct closed-session discard, or a new audit FK/table must go back to the architect. Work-log:
`docs/work-log/2026-10-01-discard-reconciliation-session.md`.

---

## DECISION-107: `email_queue` keeps six months of history, purged lazily when an admin opens `/admin/email-queue`

**Status:** Resolved
**Date:** 2026-10-01

**Decision:**

1. **Retention.** `email_queue` rows older than `EMAIL_QUEUE_RETENTION_DAYS = 183` are deleted. The constant lives
   in `src/lib/email-queue-stats.ts` beside `resetStaleRetryingEmails()`. It is a code constant, not a
   `ledger_settings`-style setting: it is a one-time policy statement from the treasurer, not a knob anyone will
   turn, and a setting would need a UI, a permission, a migration and validation. Days, not calendar months,
   because JS month arithmetic misbehaves at month-end; 183 days from 2026-04-13 lands on 2026-10-13, identical
   to the calendar answer.
2. **Age basis: `COALESCE(sent_at, created_at) < cutoff`.** `created_at` alone would delete a message the moment
   it is successfully retried after sitting `failed` for six months, and would drop a sent message out of
   "Recently Sent" by creation date rather than send date. `sent_at` is null for unsent rows, so the COALESCE
   gives every row a defined age. The cutoff is computed in JS (`emailQueueRetentionCutoff(now)`, pure and
   injectable, mirroring `pruneCutoff()` in `src/lib/auth/failed-login.ts`) and bound as an ISO string cast to
   `::timestamp` (DECISION-005: no `now()` arithmetic in SQL; the columns are naive `timestamp`, and a raw `Date`
   inside a bare `sql` template would be serialized in the process's local timezone).
3. **Which rows: every status except `retrying`.** The predicate is `status <> 'retrying'`, not an allow-list, so a
   future status is purged by default. `sent`, `failed`, `pending`, `blocked_non_production`, `dev_no_api_key`
   all go. `failed` goes too: a six-month-old failure is noise, retrying it would send stale content to a real
   person, and the failure is not lost because the owning table (`dues_reminders`, `event_announcements`,
   `financial_report_sends`) keeps its own `success = false` + `error`. `retrying` is excluded because it is a
   live claim: purging it would let an admin's concurrent retry settle against a deleted row and send a message
   with no record. `resetStaleRetryingEmails()` runs first on the page, so a stranded `retrying` row becomes
   `failed` and, if old, is purged on the same visit.
4. **Trigger: a call from the `/admin/email-queue` page load, after `auth()` + `hasFeature(ADMIN_USERS)` and
   after `resetStaleRetryingEmails()`, wrapped in try/catch at the call site.** Not inside `sendEmail()`, not a
   button, not a cron. `pruneEmailQueue()` itself throws on a database error; the page owns the "a purge failure
   must never 500 the page" policy and logs with `console.error("[email-queue] retention purge failed", ...)`.
5. **No audit row.** Auditing the deletion of a delivery log with another log is a regress: the durable "what
   was sent" records live in their own tables, and the two existing opportunistic prunes in this codebase
   (failed logins, form cooldown) write none. Discoverability is a static one-line policy note on the page. The
   helper returns the deleted count so a toast or audit line is a one-line addition later.
6. **`/privacy` is not edited.** It states no retention period and never mentions outbound-email logs, so nothing
   it says is invalidated, and the lazy trigger cannot strictly guarantee six months, so no promise belongs there.

**Rationale:**

Worth doing for **data minimisation, not performance**: production holds ~25 rows a month, so size is a non-problem
for years, but the table stores full HTML bodies (member-supplied proposal text, donor names and gift amounts,
board financial statements), recipient/cc/bcc addresses and base64 `.ics` attachments, and nothing ever removed
any of it. The table is a delivery log and retry buffer, not a system of record (DECISION-085).

**Why page-load and not `sendEmail()`.** Piggybacking on insert is the codebase's other accepted pattern
(DECISION-033, Architect Ruling 3) and gives the tightest guarantee, but it was rejected for this table: (a) bulk
sends loop `sendEmail()` per recipient (event announcements, dues reminders, minutes), so every recipient would
gain a Neon round-trip inside a request already bounded by the Hobby 10-second cap documented in
`email-queue-stats.ts`; (b) `sendEmail()` is the most incident-prone function in the repo (DECISION-102/103), and
an unrelated write on its hot path, plus the failure isolation it would need, is risk with no user-visible benefit,
and its unit suites mock the `db` chain. Page-load is one idempotent, usually zero-row `DELETE` on a low-traffic
page, after the permission gate, next to `resetStaleRetryingEmails()`, which already does a write-on-read for the
same "no scheduler" reason (CLAUDE.md hosting-cost constraint). A button relies on a human remembering housekeeping.
Escalation path if a hard guarantee is ever wanted: move the same helper call into the enqueue path (a one-line
move, but it re-opens architectural review, because it puts a delete in the send helper that DECISION-102/103
guard).

**The caveat, stated plainly: rows are deleted at the next admin visit after six months, not at six months.** If
nobody opens the page, nothing is pruned. Acceptable because the volume is trivial and the treasurer, who holds
`admin`, opens the page routinely. This is also why the on-page note says "removed automatically when this page is
opened" and why no external policy promises "six months". Two minor consequences: the sidebar failed-count badge
(computed in the admin layout) can over-count by the about-to-be-purged `failed` rows for one navigation on the
purging visit; and production's first real purge is on/after 2026-10-13 (oldest sent row 2026-04-13).

**Impact:**

- `src/lib/email-queue-stats.ts`: `EMAIL_QUEUE_RETENTION_DAYS`, `emailQueueRetentionCutoff()`, `pruneEmailQueue()`.
- `src/app/(dashboard)/admin/email-queue/page.tsx`: wrapped call, policy note, "No emails sent in the last 6
  months." empty state.
- `src/lib/db/schema.ts`: comment-only retention notes on `email_queue` and on `event_announcements` /
  `financial_report_sends` `emailQueueId` (matching the existing `dues_reminders` note).
- No schema change, no migration, no new route, no new `FEATURES` key, no change to `sendEmail()`, the retry route,
  or `/privacy`.
- The `DELETE` is a sequential scan (the predicate cannot use `ix_email_queue_status`), and the
  `ON DELETE SET NULL` cascade scans three unindexed `email_queue_id` columns. Fine at hundreds of rows; revisit
  if the queue or any of the three tables grows ~10x past a few thousand rows.
- A third opportunistic-prune call site now exists (failed logins, form cooldown, email queue). They share an
  idiom, not logic; no generic framework is built. Recorded for the 30-day code review.
- Follow-ups: B-81 (stranded `pending` rows are invisible on the page and badge), B-82 (`google_group_sync_log`
  retains member email lists forever). Work-log: `docs/work-log/2026-10-01-email-queue-retention.md`.

---

## DECISION-106: Reimbursements no longer require board approval: the treasurer reviews and pays, the board reviews after the fact

**Treasurer confirmation 2026-10-02:** the September 2026 citation stands as written (no minute reference to add); no reimbursement ceiling for now — "we can tweak in the future" (B-84 remains the typo-guard consolidation only).

**Status:** Resolved **Extended by DECISION-130 (Proposed, 2026-11-21): a paid reimbursement over the threshold also notifies board@.** **(item 4 amended by DECISION-132, 2026-12-21: the receipt-key pin in the pay UPDATE becomes a row lock plus a receipt fingerprint.)**
**Date:** 2026-10-01
**Clarified 2026-10-02 by DECISION-114:** item 3 stands (the approval stamp IS the lock and no correction may null or change it). A paid reimbursement's bank account, category, date, method, check number and description can be corrected through the audited `/correct` route, and Mark Paid now captures the bank account and check number.

**Decision:** Following a board meeting, September 2026 (minute reference to be supplied by the treasurer), the club
no longer requires board approval for member reimbursements. They show up on reports and the board reviews them
after payment. This supersedes, in part, the reimbursement scope in `docs/work-log/2026-06-24-ledger-controls.md`
(the approval step, the `ledger.approve` board notification, and "locked once the board acts"). The receipt
requirement, member-supplied cause, treasurer-assigned fund, resubmit-after-rejection, and private receipts all stand.

1. **Permissions.** `reject` and `pay` both gate on `ledger.record`; `ledger.approve` no longer touches
   reimbursements (it keeps the Approvals page, pending-disbursement approve/reject, and budget approve/unlock). No new
   key: a narrower key would let someone post `status='posted'` expenses without holding the record key, a side door
   around the gate. A one-statement idempotent migration corrects the stale `features.description` for `ledger.approve`.
2. **Lifecycle.** `submitted -> paid | rejected`. `approved` is a legacy read-only status, never written again. `pay`
   and `reject` accept `submitted` or legacy `approved` (a legacy row the treasurer decides not to pay must not be
   stranded). `boardMinute` is no longer collected; the column is retained (DECISION-074 section 6) and shown only on
   historical rows as "Board minute (historical)". No schema change.
3. **Immutability stamp.** A reimbursement-derived transaction's `approvedByUserId`/`approvedAt` are stamped with the
   paying user and time. They now mean "reviewed and paid by the treasurer" and are what locks the row against
   edit/delete/split/receipt-waive (every one of those guards keys on `approvedAt`); `boardMinute` is null. A legacy
   `approved` row keeps its real board approval history on the transaction. The stamp lives in one pure helper,
   `reimbursementTransactionStamp()` in `src/lib/ledger.ts`, with a coupling comment so it is not "cleaned up" later;
   an explicit lock guard was rejected because it would have to be added at five route sites (the Duplication rule).
   On these rows approver equals recorder. The replacement segregation-of-duties rule is that the submitter may never pay
   or reject their own request (matched on user id OR member id; `null` never matches), which requires at least two
   `ledger.record` holders.
4. **Races.** `pay` carries `expectedAmountCents` and `expectedUpdatedAt`, compared in application code (never as SQL
   timestamp equality: `updated_at` is microsecond in Postgres and millisecond in the JS `Date`, so a SQL comparison
   would 409 every never-edited row). The final atomic UPDATE pins `status IN ('submitted','approved')` plus the read
   amount, description, receipt key, and cause. Admin `reject` and the member PATCH/DELETE gain status-conditioned atomic
   updates (409 on zero rows); both were pre-existing check-then-write races that this change makes more likely.
5. **Notification.** The submit notification goes to the Board-position Treasurer from `resolveTreasurer()`
   (DECISION-086) only if that person holds `ledger.record` and is not the submitter; otherwise to all `ledger.record`
   holders minus the submitter. The choice is the pure `pickReimbursementNotifyRecipients()` in `src/lib/ledger.ts`.
   Tolerant, not a hard block (contrast DECISION-101): a failed resolution never stops a member submitting. Sent via
   `sendBulkMemberEmail()`. **Not a durable-claim path** (no `sentAt`, no unique success row, no append-only "sent"
   history), so `sendBulkMemberEmailForDurableClaim()` does not apply (DECISION-102/103). A failed or empty-recipient
   send is logged (no addresses), and the admin-home card plus the Awaiting tab are the backstop.
6. **Board awareness.** The Paid tab is the board's review log: ordered by paid date, showing payer (the linked
   transaction's `recordedByUserId`) and fund, with paging. The admin-home "Pending Reimbursements" card narrows to
   `ledger.record` holders. A board-visible monthly "Reimbursements paid" report is a follow-up (B-83). The
   member-visible Monthly Statement still never lists reimbursements by name.
7. **Accepted risk.** A reimbursement up to the $10,000 form ceiling (a typo guard, not a policy threshold; it is not a
   ledger setting) is paid with no second approver, while a vendor expense over `disbApprovalThresholdCents` still pends
   for the board. Compensating controls that remain: mandatory receipt, submitter-cannot-pay-own with two `ledger.record`
   holders, the Paid-tab review log, bank reconciliation, and the monthly statements. The board is to confirm whether it
   wants a ceiling; the cheapest version is routing over-threshold reimbursements through the existing pending-disbursement
   path, as its own decision.

**Rationale:** The board's intent is explicit and the existing approve step had a second, quieter job: it locked a paid
reimbursement's ledger row (the lock keys on `approvedAt`, which `pay` used to copy from the board's review). Removing
the step without replacing the stamp would have silently made paid reimbursements editable and deletable. The race
fixes are in scope because the old `approved` step incidentally closed the member-edit window before the treasurer saw
the pay form; with `submitted -> paid` that window is open, so the stale-token check and status-conditioned updates are
required rather than optional. The recipient rule falls back to the other `ledger.record` holders because the old
`ledger.approve` fan-out now reaches people who cannot act on the link, and "nothing plus a warning" leaves a member
waiting on a request nobody was told about.

**Impact:** Two API routes plus the member `[id]` route rewritten, three pure helpers added to `src/lib/ledger.ts`,
`listReimbursementsForAdmin()` gains payer/fund and paid-date ordering, one idempotent `UPDATE features` migration,
comment-only edits to `schema.ts` and `permissions.ts`, `approve-reimbursement-dialog.tsx` deleted, the Pay dialog,
admin page, admin-home card, member page/form copy, and the Treasury guide updated. **Amends DECISION-086:** the
reimbursement `approve` CC site is gone (the tolerant treasury-CC sites number four, not five), and the submit email adds
`resolveTreasurer()` as a *recipient* consumer with fallback-not-skip tolerance. Folds in B-48's reimbursement-route half.
Follow-ups: B-83, B-84, B-85. Full contract and test list:
`docs/work-log/2026-10-01-reimbursements-no-board-approval.md` (Phase 3).

---

## DECISION-105: The aged public-fund guardrail ages the money (oldest-first), not the fund — corrects the age-of-fund rule in DECISION-027 and DECISION-028

**Status:** Resolved (corrects DECISION-027 Ruling B and DECISION-028 points 1 and 3; the rest of both stands)
**Date:** 2026-10-01

**Decision:**

DECISION-027 Ruling B defined the guardrail's age test as "the oldest posted income date for each public
fund across all fiscal years, where the fund's current balance is positive", computed with
`MIN(txn_date)` over all posted income, and DECISION-028 kept that query (its "Query A") unchanged. That test
measures the age of the **fund**, not of the money on hand. Once any public fund has existed longer than
`holdingPeriodWarnDays` its first income never moves, so the flag reduces to "balance > 0" and can only
clear at exactly $0.00, which an active fund never reaches. The treasurer reported it on 2026-10-01
(Charitable Fund, $8,973.75: "it will never go away because the funds always will flex up and down and will
never drain to 0"). Local data agreed: balance $5,836.57 against $26,285.35 of income and $34,825.87 of
expense posted in the trailing 365 days.

The rule is replaced by a first-in-first-out reading of "age of the money, oldest spent first":

1. Every expense consumes the oldest dollars on hand first. The opening balance is unconditionally the
   oldest money (`ledger_funds` has no "as of" date for it, and `createdAt` is a seed date, not the money's
   date).
2. The aged part of a public fund's balance is
   `aged = min(balance, max(0, balance - income posted in the trailing holdingPeriodWarnDays))`,
   where `balance` is the unchanged cross-FY `fundBalanceCents()` figure (DECISION-028 point 2 stands) and
   the window is `txn_date >= today - holdingPeriodWarnDays` with `today` a club-local (America/New_York)
   `YYYY-MM-DD` string computed in TypeScript, never `now()` in SQL. Income exactly `holdingPeriodWarnDays`
   days old is still fresh, as under the old rule.
3. The flag fires for a fund only when `aged > 0`, and its detail text names each qualifying fund with its
   aged dollars and its balance. The flag title is unchanged.
4. One shared function, `computeAgedPublicFunds()`, returns `{ fundName, agedCents, balanceCents }[]`;
   the count, the names and the flag text are all derived from that array, so they cannot disagree
   (replaces `countAgedPublicFunds()` / `agedPublicFundNames()`, DECISION-028 point 3 and DECISION-032's
   names field). `GuardrailsInput.agedPublicFunds` becomes that array.

**Treasurer sign-off received 2026-10-02:** the oldest-first reading is confirmed. The treasurer added that the check "can probably just go away" — retiring the aged public-fund guardrail entirely is tracked as B-128; until then it stays as shipped.

**Treasurer sign-off requested (the reading we are adopting):** the LCI Board Policy Manual Ch. VII text is not
in this repository, so "FIFO, age of the money" is our reading of "returned to public use within a
reasonable time", chosen on the orchestrator's authority on the treasurer's behalf, not a quoted LCI
rule. If LCI reads it differently, the change is confined to `computeAgedPublicFunds()` and the cutoff
helper. Object here.

**Behavior changes the treasurer will see:**
- A mature fund whose recent income covers its balance no longer flags (the reported bug).
- A dormant public fund holding only a seeded opening balance and no income now **flags**. Under the old
  rule it was silent (`MIN(txn_date)` was null). This is intended: seeded money that has never been spent is
  exactly what the rule exists to catch. It needs a release-note line.

**Known limitations (accepted, advisory WARN, not a control):**
- **Transfers reset the clock.** An inter-fund transfer is two rows linked by `transferGroupId` with
  `flow = 'income'` on the receiving side and `flow = 'expense'` on the sending side (DECISION-016/017).
  The query counts them as ordinary income/expense, so old money swept from fund A to fund B is consumed in A
  and arrives as fresh in B. Excluding transfer-in from "fresh" was rejected because the Treasury Guide
  advises sweeping Activity to Foundation Charitable often, which would recreate the permanent false
  positive in the Charitable Fund. Age-carrying needs lot tracking; filed as B-80 (Watching). A unit test
  pins the current behavior so a later change is deliberate.
- **Date masking.** Posting or redating income inside the window makes aged money look fresh. Reconciliation
  locks and the audit log are the existing mitigations.
- **Refund-style income** posted as `flow = 'income'` counts as fresh; any posted expense counts as
  disbursement regardless of purpose.
- **No earmark escape valve yet.** The detail text still tells the treasurer to document multi-year
  earmarks in board minutes; the guardrail cannot see that documentation. Filed as B-79 (Later).

**Rationale:**

Dollars, not funds, are what the policy is about ("returned to public use"), so aging the money is the more
faithful reading, and it is the treasurer-friendly convention: any disbursement counts toward clearing the
oldest money. FIFO needs no per-transaction lot tracking: the old pool (opening balance plus income dated
before the cutoff) is always older than any in-window dollar, so all expenses draw from it first, and what
remains is `balance - income inside the window`, floored at zero. A bare count made the old flag
unactionable, so the new text states the amount. The trailing-window sum is folded into DECISION-028's
Query A2 as one conditional-sum column (no extra round trip) and Query A is deleted, so `getOverview()` runs
one aggregate query for this guardrail instead of two. DECISION-027's reasoning for a read-time query over a
denormalized column is unaffected and still holds.

**Impact:**
- `src/lib/ledger.ts` — `AgedPublicFundFact` swaps `oldestPostedIncomeDate` for `trailingWindowIncomeCents`
  and makes `fundName` required; `countAgedPublicFunds()`, `agedPublicFundNames()` and `isAgedPublicFund()`
  replaced by `computeAgedPublicFunds()`; new pure helpers `clubLocalDateString()` and
  `agedPublicFundCutoffDate()`; `GuardrailsInput.agedPublicFunds` is `AgedPublicFund[]` and
  `agedPublicFundNames` is removed; flag detail rewritten (title unchanged).
- `src/lib/ledger-queries.ts` — `getOverview()`: Query A removed; Query A2 gains the window-income column.
- `src/lib/ledger.test.ts` — the 34 references to the removed API are replaced (see work-log).
- Copy: `ledger-settings-form.tsx`, `guide/settings-section.tsx`, `guide/guardrails-section.tsx`.
- No schema change, no migration, no new permission. Release notes 1.84.1.
- Full design: `docs/work-log/2026-10-01-aged-public-fund-fifo.md`, Phase 3. DECISION-027 and DECISION-028
  are left as written (history is not edited); read them with this entry.

---

## DECISION-104: `isGibberishToken()` is a four-signal combined score (not vowel-ratio alone), the cross-form cooldown is recorded before content is evaluated, and a two-field row-level rule still gates live rejection

**Status:** Resolved
**Date:** 2026-09-28 (Revision 2, loop-back from Phase 5 QA FAIL — see note below; amended same day
as the original draft, before implementation)

**Decision:**

Two structural pieces are unchanged from this decision's prior text: (1) a **single** gibberish
field never independently rejects a submission — only **two** independent fields agreeing does,
joining honeypot and timing as a third live-rejecting signal; (2) per-route candidate field lists —
contact `[name, message]`; newsletter `[firstName, lastName]`; membership `[firstName, lastName,
city]` (any two of three).

What changes in this revision is **what counts as one field being gibberish**, and **when the
cross-form cooldown gets recorded**:

1. **`isGibberishToken()` is now a four-signal combined score**, not a single vowel-ratio check.
   A field (no internal whitespace, alphabetic length ≥ 4) is gibberish when **at least two** of the
   following independently fire: vowel ratio ≤ 20% (a/e/i/o/u only, never `y`); ≥ 2
   lowercase→uppercase transitions inside the token; a bigram-plausibility score < 45% against a
   literal, embedded table of the 150 most common English letter-bigrams (by dictionary document
   frequency); a longest consecutive non-vowel run ≥ 6. A **trigram**-based fifth signal was
   evaluated and explicitly **rejected** — see Rationale.
2. **`checkAndRecordFormCooldown()`'s call site moves earlier and becomes content-independent.**
   Each route's flow is now Turnstile → `evaluateStructuralGuard()` (honeypot + timing only) →
   cooldown check-and-record (unconditional on content) → `evaluateContentGuard()` (the two-field
   rule) → insert → emails. A cooldown row is recorded whenever a submission passes honeypot+timing,
   regardless of what its own content check will say — not only when the whole submission is
   accepted, as the original text of this decision had it.
3. **`scripts/purge-form-spam.ts`'s selection is content OR cross-table timing correlation** (same
   email in another of the three tables within 90 seconds), mirroring point 2 retroactively, since no
   cooldown rows exist for pre-launch submissions.

**Why this is a revision, not a new decision:** Phase 5 QA (2026-09-28) found the original text's
central safety claim — "all of Phase 1's identified junk rows are gibberish in at least two
independent fields" — was **false** against live production data: a production purge-script dry-run
recovered only 5 of 16 in-window junk rows. Root cause: a 20%-vowel-ratio cutoff sits almost exactly
on English's natural ~19.2% baseline vowel frequency (5 of 26 letters), so it is close to a coin flip
against genuinely random letter strings — not a bug in how it was wired, a defect in what it
measured. This entry is edited in place, same number, not superseded — nothing in this decision's
prior text ever shipped to production code (Phase 4 was reopened before Phase 6), so there is
nothing to supersede.

**Rationale:**

The two-field-per-row structural rule (point 1, and everything below it in the original text about
why a single field never rejects alone) remains correct and is untouched — Phase 1's asymmetry
argument (a false positive silently drops a real inquiry; a false negative gets a second chance at
the cooldown layer or manual review) still holds and still motivates it.

**Why a four-signal combined score, calibrated against real data, not a retuned single number.**
Read-only queries against `PROD_DATABASE_URL` (see `docs/work-log/2026-09-28-public-form-spam.md`
Phase 3 Revision 2 for the full method) established ground truth independent of content — via
cross-table email-hash correlation on submission timing, matching Phase 1's documented attack
shape — covering the full history of all three tables (40 rows: 16 junk, 24 legit) plus a stress
test of ~24 real, unusual (mostly Central/Eastern European and Vietnamese) surnames and 12 realistic
first+last pairs, addressing exactly the false-positive class the coordinator flagged (`Nguyen`,
`Szczepanski`, `Krzyzewski`). No single threshold on any one signal cleared both bars (zero
production false positives, zero stress-test false positives) at usable recall; four independent,
uncorrelated-on-real-data signals requiring pairwise agreement did.

**Why trigram plausibility was tried and rejected.** It separates random strings from English text
far better than bigrams in isolation, but a dictionary-derived "top trigrams" table is systematically
thin on real surnames a general English word-dictionary doesn't represent — `Nguyen`, `Krzyzewski`,
`DiMaggio`, `O'Brien`, `Zbigniew`, `Njoku`, and `Kowalczyk` all scored **zero** common trigrams,
identical to genuine bot output. Adding it as a fifth corroborating signal pushed stress-test
single-field false positives from 3/24 to 8/24 (33%) while only marginally improving recall, because
trigram and bigram scores are highly correlated for "sequences the corpus doesn't recognize" — for
this specific problem they are the same failure mode measured twice, not independent evidence.
Likewise, treating `y` as a vowel (which would reduce `Krzyzewski`/`A Przybylski`-style consonant-run
false positives) was tried and rejected: it also softens several of the *bot's own* tokens (which
also contain `y`), costing production recall without reliably buying back the hard-name margin once
bigram remains in the signal mix.

**Why the cooldown reorder, not more threshold tuning, closes most of the recall gap.** The
four-signal rule alone reaches only 9/16 known rows (contact 6/6, newsletter 2/6, membership 1/4) —
extensive threshold search (well beyond the four shipped constants) could not close the remaining 7
without reopening the stress-test false-positive risk. But every junk `newsletter_subscriptions` row
in the known incident is preceded, seconds to tens-of-seconds earlier, by a same-email
`contact_submissions` or `membership_applications` row — and the bot always passes honeypot+timing
(that's *why* DECISION-104 exists at all). Recording a cooldown attempt as soon as honeypot+timing
pass, independent of that leading submission's own content verdict, means the *following*
submission in the same burst is blocked by cooldown regardless of its own content score. This
recovers newsletter to 6/6 (contact was already 6/6 via content alone) — 13/16 overall — through
structural defense-in-depth, not by pushing any single content threshold further into
false-positive-risk territory.

**Residual gap, reported rather than hidden.** `membership_applications` cannot benefit from the
reorder: in every observed run, membership is submitted *first*, with no earlier same-email sibling
to draw cooldown protection from. Content alone catches only 1 of its 4 known junk rows; no safe
threshold combination closes the other 3. This is the least-harmful of the three forms to miss per
Phase 1's own harm analysis (a missed row is one junk `pending` application an admin rejects by hand
— the existing workflow for every application — not a confirmation email to a harvested stranger or
a new unwanted subscriber, both of which are now fully closed at 6/6). The coordinator's stated
requirement — every in-window junk row must match — is **not fully met** for these 3 of 16 rows, and
that shortfall is intentional and documented rather than closed by a riskier per-field threshold.

**Impact:**

`src/lib/form-guard.ts`: `isGibberishToken()` rewritten (four signals, embedded literal
`COMMON_BIGRAMS` table — never computed at runtime, no dictionary file exists on Vercel);
`evaluateFormGuard()` split into `evaluateStructuralGuard()` (honeypot/timing) and
`evaluateContentGuard()` (the two-field rule); `checkAndRecordFormCooldown()`'s internal
`@/lib/db`/`@/lib/db/schema` imports become dynamic (`await import(...)`) to fix a real,
100%-reproducible bug QA found in the same pass — ES import hoisting was evaluating `@/lib/db`
before the purge script's own `dotenv.config()` call ran, in any fresh shell. `scripts/
purge-form-spam.ts` gains cross-table timing-correlation selection logic and reports its one
known-unmatchable row explicitly rather than omitting it. Three route handlers' call order changes
(Turnstile → structural guard → cooldown → content guard → insert → emails); their `{ success: true
}` rejection shape is unchanged at all three rejection points. If this decision is revisited again,
update this entry's Status to "Superseded by DECISION-NNN" rather than editing silently — in-place
revision is appropriate only pre-ship, as both edits to this entry have been.

---

## DECISION-103: Durable-claim email callers get a second, narrower helper pair with no `success` field, instead of a discriminated union across all `sendEmail()` call sites

**Status:** Resolved — implemented and shipped (B-70)
**Date:** 2026-09-25

**Decision:**

To close B-70 (`docs/backlog.md`, from DECISION-102), a caller that persists a durable, hard-to-
reverse "this was sent" claim must go through one of two new functions —
`sendEmailForDurableClaim()` / `sendBulkMemberEmailForDurableClaim()` in a new file,
`src/lib/email-durable-claim.ts` — rather than reading `SendEmailResult.blocked` (or the newly
added `SendEmailResult.notAttempted`) off `sendEmail()`/`sendBulkMemberEmail()` directly. The new
functions return a discriminated `DurableSendOutcome` (`delivered` / `failed` / `not_delivered`)
with **no `success` boolean anywhere in the type** — the field a caller could previously read and
stop at simply does not exist on this type, so a durable-claim caller that adopts it cannot
compile `if (result.success)`. `sendEmail()` and `sendBulkMemberEmail()` themselves are unchanged
in their existing contract (`success`, `error?`, `emailQueueId`, `blocked?`) and gain only one new
optional field each (`notAttempted?: true`, covering the `dev_no_api_key` path, which is exactly
as much a non-delivery as `blocked` is and was not covered by anything before this). The two known
durable-claim callers (`sendMonthlyReportToBoard()` in `src/lib/financial-report-send.ts`,
`emailAcknowledgmentLetters()` in `src/lib/ledger-acknowledgment-letter-queries.ts`) migrate to the
new functions; the other ~16 `sendEmail()`/`sendBulkMemberEmail()` call sites are untouched.

**Rationale:**

The alternative B-70 named first — a discriminated union replacing `SendEmailResult` everywhere —
would make the mistake unrepresentable for every caller, not just the two that need it, but at the
cost of a mechanical rewrite across ~18 call sites (most with no durable claim and no bug today) in
code that was stabilized, incident by incident, over the preceding day. DECISION-085 requires
`sendEmail()` to keep returning success-shaped results so ordinary callers and their tests behave
identically to production; a union removing `success` outright would force rewriting the 17
guardrail tests and 4 no-API-key tests that assert on it directly, for no safety benefit to the 16
sites that never write a durable claim. A lint rule (B-70's option (c)) would generalize better to
a future, unknown third caller, but a type-aware custom ESLint rule is a real ongoing tooling
investment disproportionate to a two-caller problem, and a text-based scan only discourages, it
doesn't prevent — easily defeated by a rename or a level of indirection. The chosen shape gets full
unrepresentability for the callers that matter today, zero churn for the callers that don't, and
leaves the harder, more general fix (a real lint rule) as the correct next step *if and when* a
third durable-claim caller appears — not built speculatively against a problem that doesn't exist
yet.

The design additionally closes a previously-undiscovered sixth instance of DECISION-102's defect
shape: `sendEmail()`'s `dev_no_api_key` branch returns `success: true` with no signal at all that
nothing was attempted. Both current durable-claim callers happen to be safe from this today, but
only because of an unstated coincidence of their recipients (`BOARD_EMAIL` is a club distribution
list that can never be allowlisted; acknowledgment sends always go through the bulk path, which
forces the block unconditionally) — not because anything about the type or the callers' logic
required it. `notAttempted?: true` and `DurableSendOutcome`'s `not_delivered` variant cover this by
construction rather than by coincidence.

**Impact:**

- New file `src/lib/email-durable-claim.ts`: `DurableSendOutcome`, `DurableSendResult`,
  `sendEmailForDurableClaim()`, `sendBulkMemberEmailForDurableClaim()`.
- `src/lib/email.ts`: `SendEmailOptions` and `SendEmailResult` become exported (were file-private);
  `SendEmailResult` and `SendBulkMemberEmailResult`'s per-recipient shape each gain
  `notAttempted?: true`, set on the `dev_no_api_key` path. No change to any existing field's
  meaning, to `email_queue` writes, or to `sendEmail()`/`sendBulkMemberEmail()`'s call signature.
- `src/lib/financial-report-send.ts` and `src/lib/ledger-acknowledgment-letter-queries.ts` migrate
  to the new functions; the ack-letter file's `email_queue` read-back workaround (B-67) is deleted
  entirely, replaced by direct field propagation — closing the "untested implicit coupling" the
  analyst flagged in that file's Phase 6 review, rather than merely pinning it with a test.
- Full design: `docs/work-log/2026-09-25-send-result-type.md`. Implemented by api-developer,
  verified by qa (PASS), shipped 2026-09-25 (Phase 6: SHIP WITH NOTES).
- Does **not** absorb B-68 (the separate `sendEmail()`-vs-retry-route error-classification
  duplication) — different layer (inside a single send attempt, not what a caller does with the
  result), left as its own ticket.

---

## DECISION-102: Send-status honesty is a two-layer invariant — a send helper must not report delivery it didn't get, and a durable "sent" claim must not collapse `blocked` into `success`

**Status:** Resolved
**Date:** 2026-09-25

**Decision:**

Four defects of one shape surfaced in a single day of work on the email send path
(`docs/work-log/2026-09-25-sendemail-unchecked-error.md`,
`docs/work-log/2026-09-25-financial-report-auto-send.md`): code that reported a message as sent
when it had not, in fact, been handed to Resend and accepted. This entry records two
complementary rules, one for each layer where the defect occurred, rather than one rule pitched
vaguely at both:

1. **Send-helper layer.** `sendEmail()`, `sendBulkMemberEmail()`, and the email-queue retry
   route's `attemptSend()` — collectively "the send helpers" — may write a `sent`/`success`
   outcome only for a message that was (a) actually handed to the Resend SDK, and (b) resolved a
   response with no `error` field. A missing API key, a not-yet-attempted send, or a resolved
   `{ error }` response are all failures, never a silent success, regardless of environment. This
   is what defects #1–#3 violated: `sendEmail()`'s "dev mode — no API key" branch was unguarded on
   `NODE_ENV` and marked mail `sent` in production for a month (2026-08-28 → 2026-09-25: 98 rows
   recorded `sent` in prod, Resend's own dashboard showed 1 actual send, ~34 real messages —
   proposal notifications, dues reminders, contact-form replies, donor acknowledgments,
   reimbursement requests — silently discarded); the email-queue retry route carried the
   identical unguarded branch independently; and `sendEmail()` separately discarded the Resend
   SDK's resolved `{ data, error }` return (the SDK does not throw on an API-level rejection), so
   every revoked-key/unverified-domain/quota/suppression rejection was written `sent` too — this
   last one is what made #1 invisible for a month, since a caller watching for a thrown exception
   saw none.

2. **Caller layer.** Any code that writes a *durable, hard-to-reverse* claim that a message was
   sent — an `email_queue` row read back as delivery evidence, `ledgerAcknowledgments.sentAt` /
   `sentVia`, `financialReportSends`' partial-unique-indexed success row, or any future
   equivalent — must branch on the send helper's full three-way outcome (delivered / failed /
   blocked-by-the-non-production-guard), never on the boolean `success` field alone.
   `SendEmailResult.blocked` (added the same day, `src/lib/email.ts`) exists for exactly this and
   must be consulted wherever such a claim is written. This is what defect #4 violated:
   `sendMonthlyReportToBoard()` took `sendEmail()`'s `success: true` on a blocked
   (non-production) send at face value and permanently claimed a partial-unique-indexed row for a
   board financial statement that was never delivered — caught in QA before ship, not after.

Both rules are needed, and neither substitutes for the other: #1–#3 are the send helper itself
misreporting what happened; #4 is a caller correctly told the truth (`success: true`,
`blocked: true`) and discarding the second half of it. A rule aimed only at the helper would not
have caught #4; a rule aimed only at callers would not have caught #1–#3.

**Rationale:**

Fixing each of the four defects independently, as it was found, would treat a structural problem
as four unrelated bugs. All four are one shape — a durable record asserting delivery that never
happened — surfacing in the highest-stakes shared infrastructure in this codebase: every
proposal notification, dues reminder, contact-form reply, donor acknowledgment, reimbursement
request, and now board financial statement flows through these same few functions. The
email-queue retry route independently reinventing the same missing-key bug (#2) is itself
evidence that fixing `sendEmail()` alone, as a point fix, was not enough — had this invariant
existed and been checked when the retry route was written, #2 would not have shipped as a second,
independent instance of #1.

**Relationship to DECISION-085:** This entry does not weaken or contradict DECISION-085, which
requires `sendEmail()` to return `success: true` on the `blocked_non_production` path so that
ordinary callers — the great majority, which hold no durable claim and only care whether they
can stop retrying — behave identically to how they would in production. Rule 1 above governs a
different question (was the provider actually reached, and did it accept the message?), which is
orthogonal to whether a given process is allowed to reach the provider at all. Rule 2 does not
ask `sendEmail()` to change what it returns for ordinary callers either — `success: true` plus
`blocked: true` on the blocked path is exactly right and stays exactly as DECISION-085 specified.
Rule 2 asks something narrower: that the *few* callers turning that return value into a
permanent, non-retryable database claim read the field that was already there for them. A future
maintainer who senses tension between the two entries should read DECISION-085 as governing what
`sendEmail()` must return, and this entry as governing what a caller holding a durable claim must
do with what it returns — both hold at once, for the same call.

**Impact:**

- `src/lib/email.ts`: `SendEmailResult` already gained `blocked?: true` (set only on the
  `blocked_non_production` path) as part of closing the financial-report defect on 2026-09-25;
  this entry is what makes that field's presence a require-to-check contract for durable-claim
  callers generally, not a one-off local to `financial-report-send.ts`.
- **Resolved 2026-09-25** (`docs/work-log/2026-09-25-ack-letter-blocked-claim.md`, backlog
  **B-67**): `emailAcknowledgmentLetters()` (`src/lib/ledger-acknowledgment-letter-queries.ts`) now
  branches on the full three-way outcome per address (delivered / failed / blocked) rather than on
  `success` alone, reverting the atomic claim whenever nothing genuinely delivered — including the
  all-blocked case this decision originally flagged as open. It could not read
  `SendEmailResult.blocked` directly, because it sends through `sendBulkMemberEmail()`, whose
  result type does not forward that field (a further instance of this same shape — see next
  bullet); it instead reads back the persisted `email_queue.status` for each send, which is the
  same fact `blocked` exists to communicate, sourced from where `sendEmail()` already recorded it.
- **Newly identified in closing B-67:** `SendBulkMemberEmailResult` (`src/lib/email.ts`) does not
  forward `sendEmail()`'s `blocked` field on its per-recipient results at all, so every current and
  future durable-claim caller that goes through `sendBulkMemberEmail()` (not just the
  acknowledgment-letter case) faces the same gap. Not fixed as part of B-67 since it requires
  editing `src/lib/email.ts`; recommended as a small follow-up alongside B-70 — add `blocked?: true`
  to that result shape, then retire the `email_queue`-read-back workaround in
  `emailAcknowledgmentLetters()` in favor of reading the field directly.
- **Enforcement today is review-only.** `blocked` is an optional field on `SendEmailResult` —
  nothing at the type level, lint level, or test level stops a new durable-claim caller from
  reading `success` alone and repeating defect #4's shape. Filed **B-70** to make this enforceable
  rather than dependent on a reviewer remembering, the same way "a developer will remember" is
  exactly what let #1 recur as #2. Candidate shapes for whoever picks it up: (a) a
  discriminated-union return type (e.g. `{ outcome: "delivered" } | { outcome: "failed"; error:
  string } | { outcome: "blocked" }`) that removes `success` as a shortcut and forces every caller
  to handle three cases; (b) a second, narrower helper (e.g. `sendEmailForDurableClaim()`)
  returning a type with no bare `success` field, reserved for callers writing a permanent claim;
  or (c) a lint rule flagging a `.success` read on a `SendEmailResult`-typed value outside
  `sendEmail()`/`sendBulkMemberEmail()` themselves. A type-level fix is preferred over a checklist
  item — the first three defects show that "someone will remember to check" is not a reliable
  enforcement mechanism on this exact surface.

---

## DECISION-101: Financial-report send claim uses a partial unique index (`WHERE success`), and a failed-to-resolve Treasurer hard-blocks the send

**Status:** Resolved
**Date:** 2026-09-25

**Decision:**

Phase 3 technical design for `docs/work-log/2026-09-25-financial-report-auto-send.md` (implements DECISION-100). Two implementation-level calls, both narrower than the architect's Phase 2 shape but not in conflict with it:

1. **The `financial_report_sends` claim row is written on every send attempt, success or failure** — not only on success. The uniqueness constraint that gives the double-click guard is a **partial** unique index, `(entity_id, month_end, totals_fingerprint) WHERE success = true`. A failed attempt's row never collides with anything (it falls outside the partial index), so a retry after failure is always insertable with no cleanup step, while two concurrent *successful* sends for the same (entity, month, fingerprint) still collide and the loser gets `already_sent`. This also resolves Phase 1's still-open "failure visibility" gap for free: the admin panel reads the latest row per (entity, month) and surfaces a `success: false` row as "last attempt failed," without a second table or a text-match against `email_queue`.
2. **`resolveTreasurer()` failing (`ok: false`) hard-blocks the send** (`treasurer_unresolved`, no email sent), rather than the tolerant "send anyway, just without a signature" posture `board-positions.ts` documents for its five treasury-CC call sites. This mirrors the dues-reminder signer's posture, not the CC sites', because the Treasurer's name is load-bearing to the board's trust in the statement (it's presented as "the treasurer's report"), not an optional courtesy copy.

The totals fingerprint itself is a SHA-256 digest of a fixed, explicitly-ordered 9-field subset of `MonthlyStatement`'s totals (month + beginning/ending book balance + one-month and twelve-month revenue/expense/net + book-vs-cash divergence) — deliberately excluding line-item and cause-line detail, since the email/UI never surfaces that detail and Flow 3's "materially different totals" question is answered entirely by these nine numbers.

**Rationale:**

The architect's Phase 2 ruling specified the claim mechanism ("a single atomic `UPDATE/INSERT ... RETURNING`") and the unique index's columns, but explicitly left "failure visibility" and the exact fingerprint composition to Phase 3. A plain (non-partial) unique index on the same three columns, written only on success per Phase 2's literal wording, would satisfy the double-click guard but leave failures with no DB trace at all — forcing a treasurer to notice a failed send only via `/admin/email-queue`, which Phase 1 flagged as a real gap and Phase 2 assigned to this phase to close. Writing failure rows too, under a partial index, closes that gap with the same table and the same query shape the panel already needs, rather than a second mechanism.

**Impact:**

`src/lib/db/schema.ts` gains `financialReportSends` with a `uniqueIndex(...).where(sql\`success = true\`)` rather than a plain unique index; the matching migration uses a guarded `CREATE UNIQUE INDEX ... WHERE success = true`. `src/lib/financial-report-send.ts`'s send path inserts unconditionally after `sendEmail()` returns (via `ON CONFLICT ... WHERE success DO NOTHING`), not conditionally on its result. Named implementer: database-admin (schema) → api-developer (send logic + route) → ux-developer (panel), per the Phase 3 design doc.

---

## DECISION-100: Financial-report board-send is read-side detection + one-click send, not a write-path hook on the reconciliation routes

**Status:** Resolved
**Date:** 2026-09-25

**Decision:**

Phase 2 architectural ruling for `docs/work-log/2026-09-25-financial-report-auto-send.md`. The feature (notify the board when a month's financial statement is fully reconciled, treasurer clicks "Send to Board" behind a `<ConfirmDialog>`) does **not** hook into either of the two routes that can flip a transaction's `reconciled` flag (`POST .../reconciliation/sessions/[id]/close` and `POST .../transactions/[id]/reconcile`). Both routes are left untouched.

"Ready to send" is a **read-side** computation: a new module, `src/lib/financial-report-send.ts` (kept separate from the existing `financial-report-queries.ts`, whose own docblock declares it read-only, mirroring the `reconciliation-queries.ts`/`ledger-queries.ts` split — DECISION-049), calls the existing `isMonthGatedForEntity()` fresh on every render of the new "ready to send" admin panel, compares against a totals fingerprint recorded at last-send time, and excludes any month before a hardcoded ship-date cutoff constant (no seeded backfill migration). The only new write path is the send action itself, claimed **after** confirmed send success (not before) via a unique index on `(entity_id, month_end, totals_fingerprint)`.

A new permission, `FEATURES.LEDGER_REPORT_SEND`, gates the send action specifically (bound to `admin` + `treasurer`), narrower than `ledger.record`/`ledger.manage` — same shape of decision as `EVENTS_ANNOUNCE` being narrower than `EVENTS_EDIT`. It hangs off the existing `/admin/ledger/reports` nav entry (already gated `LEDGER_VIEW`) — no new admin nav entry, so DECISION-082's derive-from-nav machinery is untouched.

**Rationale:** Phase 1's functional review (analyst) correctly identified that two independent write paths — one transactional, one not — can each cause a reconciliation gate to clear, and worried at length about atomically claiming a send across both to prevent a double-fire race. That hazard is an artifact of the *rejected* pure-auto-send design (send fires automatically from inside whichever route closes the gate). Once the user settled on one-click send (a human must read current state and click a button before anything sends), nothing is claimed or committed at gate-clear time — the race Phase 1 was defending against cannot occur, because there is no write to race over until a human acts. Building a shared write-path helper anyway would be defending against a hazard that no longer exists in the chosen design, at the cost of touching two already-working, differently-shaped routes. The one real remaining atomicity need — two people (or one double-click) hitting "Send" for the same entity+month at the same instant — is fully solved by a unique constraint at the single send call site, which is far lighter than the cross-route claim Phase 1 sketched.

This also means the acknowledgment-letter feature's permanent "claim atomically before send, never resend" pattern does not transfer here wholesale: that pattern exists to prevent a donor ever receiving one receipt twice for one gift, where a resend is never legitimate. Here, a resend after a genuine correction to a previously-sent, now-materially-different statement *is* legitimate and required, so the send is claimed only after success, and a fingerprint comparison — not a permanent claim — decides whether a resend is offered.

**Impact:** New file `src/lib/financial-report-send.ts` (server-only: ready-to-send read query, fingerprint comparison, cutoff-date filter, send action). New table (schema.ts first, then a matching idempotent migration — database-admin re-derives the real next-free migration number at Phase 4 start per CLAUDE.md's migration-numbers-are-tentative note) with a unique index on `(entity_id, month_end, totals_fingerprint)`. New `FEATURES.LEDGER_REPORT_SEND` key bound to `admin` + `treasurer`. No changes to `sessions/[id]/close/route.ts` or `transactions/[id]/reconcile/route.ts`. No new admin nav entry. No new npm dependency. Full rulings and the Phase 1 items this resolves are in the work-log's Phase 2 section.

---

## DECISION-099: Reconciled-row lock gets one narrow, allowlisted carve-out — `donorId`-only edits pass through; every other field stays fully locked (amends DECISION-036 item 4)

**Status:** Resolved
**Date:** 2026-09-21
**Amends:** DECISION-036 — item 4 only ("a full lock, not a `syncStale`-style silent-degradation marker... cannot be edited (any field)... until its closing session is reopened"). Items 1, 2, 3, and 5–10 of DECISION-036 are unaffected and still stand.
**Clarified 2026-10-02 by DECISION-114:** item 4 stands unchanged. The `approvedAt` guard stays unconditional and evaluated before the body is parsed; paid reimbursements are repaired through a separate closed-set route, never a carve-out here.

**Decision:**

Phase 2 architectural ruling for `docs/work-log/2026-09-21-reconciled-donor-link-carveout.md`. The Treasurer needs to link a donor to a transaction already cleared by a closed reconciliation session; today `PATCH /api/admin/ledger/transactions/[id]` 403s any edit to such a row, checked before the body is even parsed.

1. **This is a legitimate refinement of DECISION-036's intent, not a violation of it.** DECISION-036 item 4's own rationale names exactly what the lock protects: "this feature's defining decision is a hard tie-out with no discrepancy-note escape hatch — silently degrading a closed session's arithmetic via an unflagged edit would contradict that decision's spirit." The User Decision behind it (parent work-log, Phase 1, 2026-07-21) was about refusing a soft escape hatch for **arithmetic** — it never considered donor metadata, because `donorId` didn't exist on `ledgerTransactions` until inc6a, a later increment. `donorId` is read by nothing in `computeTieOut()`, the overlap/gap validators, or the close/reopen routes; it cannot move a closed session's numbers. The "any field" wording in item 4 was tech-lead's implementation default at a time no narrower carve-out had been considered or needed — an implementation-level choice (owned by tech-lead per this file's own Format section), not a restatement of the User Decision itself. Narrowing it to a field that provably cannot touch the arithmetic keeps the User Decision's actual guarantee — a closed session's numbers never move without reopening — fully intact.
2. **The carve-out is an allowlist of exactly one field, not a denylist of arithmetic-affecting fields.** Phase 1's proposed mechanism (reject the request if `donorId` appears alongside any of `amountCents`/`txnDate`/`flow`/`categoryId`/`bankAccountId`/`checkNumber`) is **revised, not adopted as specified**: implement it as "the request body's key set must be `{ donorId }` and nothing else," not "the request body must not contain these six named fields." A denylist has to be remembered and extended every time a new arithmetic-adjacent column is added to `ledgerTransactions` in the future; an allowlist of one field cannot make that mistake — anything that isn't literally `donorId` is refused by construction, permanently, with zero maintenance burden. This also trivially satisfies Phase 1's separate "explicitly not `memo`, not `publicNote`, not `beneficiaryCause`" scope rule — those fall out of the same check with no second list to keep in sync with the first.
3. **One named, testable helper — not inline field-checking in the route.** `src/lib/ledger.ts` (the existing pure-function module for ledger business logic — no DB, no Next.js import, mirroring `reconciliation.ts`'s role) gains a small allowlist constant and a pure function, e.g. `RECONCILED_LOCK_CARVEOUT_FIELDS = ["donorId"] as const` and `isWithinReconciledLockCarveout(body: Record<string, unknown>): boolean`, unit-tested in `ledger.test.ts`. The PATCH route calls it once. Per CLAUDE.md's duplication rule, a field-classification list is exactly the kind of decision that gets silently copy-pasted the next time a carve-out or a similar guard is written; naming it once forecloses that.
4. **Guard restructuring is scoped to the `reconciledSessionId` check only — `approvedAt` and `status === 'rejected'` stay exactly as they are today: unconditional, full locks, evaluated before `await request.json()`.** Only the `reconciledSessionId` guard moves to after body parsing, and only it gains the conditional: `existing.reconciledSessionId` set → if `isWithinReconciledLockCarveout(body)`, fall through to the existing `donorId`-handling block already in the route (lines ~437–461); otherwise return the existing 403 verbatim. These stay three textually separate guards, not a merged "immutability" check — collapsing them into one shared function would put the carve-out one accidental edit away from silently applying to approved or rejected rows too, which was never asked for and protects a different invariant (board-approval finality, audit-trail-on-rejection) that Phase 1 never touched. This is exactly the ordering discipline Phase 1's constraints called for.
5. **The DELETE route is untouched**, per Phase 1's constraint — donor unlinking is `PATCH { donorId: null }`, never a delete, so DELETE's existing full lock needs no carve-out.
6. **Open question, not resolved here:** the PATCH route's `?both=true` transfer-pair path independently 403s if the *partner* leg has `reconciledSessionId` set (lines ~578–586 today). This ticket's Phase 1 scope never considered transfer pairs, and the real `link-donor-dialog.tsx` client never sends `?both=true` on a donor-only edit — so this is very unlikely to be reachable in practice, but tech-lead must confirm in Phase 3 rather than have it silently inherit or silently miss the carve-out.
7. **An audit trail is REQUIRED for approval, not a nice-to-have.** This is a deliberate, narrow hole punched in an otherwise-hard financial-integrity lock; this codebase already attributes every other action that reaches inside a closed or otherwise-locked financial record (DECISION-035's receipt-waiver actor/reason/timestamp trio; session close/reopen's `closedByUserId`/`reopenedByUserId`) — skipping attribution here would be the one exception to an otherwise-consistent invariant on this exact surface, not a new bar being invented. It must **not** extend `ledgerAuditLog` as it exists today — that table's `action` enum and `targetCategoryId` FK are contractually category-scoped (Phase 1 correctly flagged this), and every existing reader filters `WHERE target_category_id = ...`. Recommended shape, for database-admin/tech-lead to finalize in Phase 3: generalize `ledgerAuditLog` into the Ledger surface's one audit sink — add a nullable `targetTransactionId` FK alongside the existing `targetCategoryId` (app-layer invariant: exactly one target non-null per row) and extend the `action` value set — rather than a new, near-identical sibling table. This keeps exactly one audit table for the whole Ledger surface, in the same spirit as CLAUDE.md's duplication finding; it adds a nullable column and new action values that no existing category-audit query will ever match, so every current reader is unaffected. A last-state-only trio of columns directly on `ledgerTransactions` (mirroring `reopenedAt`/`reopenedByUserId`) is an acceptable cheaper fallback if Phase 3 finds the polymorphic-FK shape too invasive, but loses history across repeated edits and reintroduces the single-purpose-column clutter `ledgerAuditLog` was originally split out to avoid.
8. **No new `FEATURES` key.** The existing `LEDGER_RECORD` gate on the PATCH route already covers this — this ticket changes what a `LEDGER_RECORD` holder is allowed to submit to an existing, already-gated route, not who may reach it.

**Rationale:** The lock DECISION-036 built exists to guarantee one thing — a closed reconciliation session's tie-out arithmetic never silently moves. A carve-out that is (a) allowlisted to a single field proven to never enter that arithmetic, (b) enforced by one named, testable, fail-safe-by-construction helper, and (c) attributed with an audit trail, gives the Treasurer what he needs without weakening that guarantee anywhere it matters. Reusing a denylist or merging the three immutability guards into one function would each reintroduce exactly the kind of quiet, hard-to-audit erosion DECISION-036 was written to prevent — an allowlist and three separate guards close that gap by construction rather than by discipline.

**Impact:** `src/lib/ledger.ts` (+`RECONCILED_LOCK_CARVEOUT_FIELDS`, `+isWithinReconciledLockCarveout()`), `src/lib/ledger.test.ts` (new named tests), `src/app/api/admin/ledger/transactions/[id]/route.ts` (PATCH only — `reconciledSessionId` guard moves after `await request.json()` and gains the carve-out conditional; `approvedAt`/`rejected` guards and the DELETE route are unchanged), `src/lib/db/schema.ts` + a new idempotent migration (audit-trail shape, database-admin to finalize placement per item 7). No `FEATURES` change. No UI change identified — `link-donor-dialog.tsx` already PATCHes `{ donorId }` / `{ donorId: null }` exclusively and already surfaces the server's `error` string verbatim via toast, so the fix is server-only unless Phase 3 finds otherwise.

**Addendum (added post-Phase 6, 2026-09-21):** Phase 3 discovered that
`POST /api/admin/ledger/transactions/[id]/acknowledge` also writes `donorId` onto
`ledgerTransactions`, and did so with **no `reconciledSessionId`/`approvedAt`/`rejected` guard
at all** — a silent bypass of DECISION-036's lock that predates this ticket and was already
live in production.

That route is **deliberately left unguarded**; it was given audit attribution only (the same
`RECONCILED_DONOR_LINK_AUDIT_ACTION` row). Two reasons, and this is a considered decision
rather than an oversight to be "fixed" later:

1. Its request body shape is fixed by its own route code and can never carry an
   arithmetic-affecting field, so it was never capable of moving a closed session's tie-out —
   the property DECISION-036 exists to protect was never actually at risk on this path.
2. Adding a 403 there would *reintroduce this ticket's original bug on a second route*: it
   would block creating an acknowledgment letter for a donation that happens to have been
   reconciled already, which is a normal and expected state for any gift more than a month old.

A future reader finding an unguarded `donorId` write on that route should read this addendum
before "hardening" it. See `docs/work-log/2026-09-21-reconciled-donor-link-carveout.md`
Phases 3 and 6.

---

## DECISION-098: `/api/public/leadership`'s ad hoc board-position query is retired in favor of a shared `getBoardMemberships()` join

**Status:** Resolved — Decision section's claim that `resolveTreasurer()` fully delegates to
`getBoardMemberships()` was corrected in place 2026-09-21 (Phase 6 review; flagged by qa in Phase
5) to match what actually shipped. No code changed as a result of this correction — only this
entry's wording. See the struck-through sentence and "Impact" below.
**Date:** 2026-09-18

**Decision:**

`src/lib/board-positions.ts`'s header comment (added for DECISION-086) explicitly declined to
have `/api/public/leadership/route.ts` reuse `resolveTreasurer()`, on the grounds that the two
have different semantics: `resolveTreasurer()` fails loudly on zero or multiple matches,
while the leadership route wants "list and sort everyone." That reasoning still holds — the
leadership route does not call `resolveTreasurer()` after this change either.

What changes: this ticket (stale `members.board_position` column, 2026-09-18) was about to add
a **third** independent copy of the same underlying query — find the "Board of Directors" group,
join `group_memberships` to `members`, read `position` — for a new member-directory bulk lookup.
Three copies of the same join trips CLAUDE.md's duplication rule ("the same decision implemented
in more than two places"). The join itself, not either consumer's shaping of it, is extracted
into `getBoardMemberships()` in `src/lib/board-positions.ts`. ~~`resolveTreasurer()`,
`/api/public/leadership`, and the new directory lookup (`getBoardPositionsByMemberId()`) all call
it and shape the result themselves.~~ **Corrected in place (2026-09-21, Phase 6 review) — not
what shipped:** `/api/public/leadership` and the new directory lookup
(`getBoardPositionsByMemberId()`) call `getBoardMemberships()` directly, exactly as planned here.
`resolveTreasurer()` does not — it shares only the group-id lookup. See "Impact" below for the
narrower seam and why.

**Rationale:** Fixing "the board position query has drifted" by adding a third ad hoc copy of the
query, instead of fixing the underlying duplication, would have been the same mistake at a larger
scale. Extracting the join (not the filter/sort logic on top of it) respects the original
non-reuse decision's actual reasoning instead of overturning it wholesale.

**Impact:** `src/lib/board-positions.ts` gains `getBoardGroupId()` and `getBoardMemberships()`.
`/api/public/leadership/route.ts`'s internals change to call `getBoardMemberships()` directly; its
response shape and sort order do not.

`resolveTreasurer()` does **not** fully delegate to `getBoardMemberships()` as originally planned
here — it reuses `getBoardGroupId()` for the shared group lookup but keeps its own SQL-level
`.where()` position filter (`lower(trim(position)) = 'treasurer'`) for the row fetch, rather than
fetching every board row and filtering in application code. This narrower seam was forced by a
constraint set during implementation: the existing regression test
(`src/lib/board-positions.test.ts`) asserts on the literal SQL text captured by `resolveTreasurer()`'s
`.where()` call, and that test file was required to stay byte-for-byte unmodified as the guarantee
that this refactor changed zero behavior. Delegating row selection to `getBoardMemberships()` would
have changed the captured `.where()` shape and broken that assertion. The duplication that remains
(a ~4-line SQL filter) is proportionate: it encodes a genuinely different decision than
`getBoardMemberships()`'s "return everything, let the caller decide" — "find exactly one row
matching 'treasurer', fail loudly otherwise" — which is the same distinction this file's original,
pre-DECISION-098 header comment already drew when it declined to have the leadership route reuse
`resolveTreasurer()`. Behavior, query count, and all five of `resolveTreasurer()`'s existing test
cases are unchanged. See `docs/work-log/2026-09-18-stale-board-positions.md`, Phase 3 (original
plan) and Phase 4 "Deviations from the design doc" (what shipped and why).

---

## DECISION-097: `members.board_position` is dropped from the schema, not just stopped-being-read

**Status:** Resolved
**Date:** 2026-09-18

**Decision:**

`members.board_position` — a hand-maintained legacy column duplicating what
`group_memberships.position` (joined through the "Board of Directors" group) already tracks
authoritatively — is removed from `src/lib/db/schema.ts` and dropped from the database via an
idempotent migration (`drizzle/migrations/0101_drop_stale_board_position.sql`,
`ALTER TABLE members DROP COLUMN IF EXISTS board_position`), rather than left in place and simply
no longer read.

**Rationale:** `schema.ts` is this project's canonical source of truth (CLAUDE.md). A column that
still exists but is no longer read by any of its former three call sites is a live landmine, not
a safe state — a future `INSERT`/`SELECT *`-shaped change could silently repopulate or re-expose
it, exactly reproducing the bug this fix exists to close. The user verified the column against
production (6 of 13 current board members wrong, the rest null) and gave an explicit resolution
policy: "you can get rid of the stale officers. system of record is the production database." Per
CLAUDE.md's migration rules, migration `0101` sorts after `0002_roles_permissions_groups_campaigns.sql`
(which still contains the original `ADD COLUMN IF NOT EXISTS board_position`) under the
plain-string sort `drizzle/run-migrations.mjs` uses, so on every replay the column is re-added by
`0002` and then dropped again by `0101` — net state is always "absent," matching `schema.ts`.

**Impact:** The column and all of production's existing (already-known-wrong) values in it are
permanently deleted on the next deploy. The user has already exported the production values to a
location outside this repo as their own record; no additional backup step is part of this change.
Three read sites (`src/app/members/page.tsx`, `src/components/members/profile-form.tsx` via
`src/app/members/profile/page.tsx`) are repointed at `group_memberships.position` through the new
`getBoardPositionsByMemberId()` helper (see DECISION-098); one dead write site
(`src/app/api/admin/members/route.ts` `POST`, which no admin UI field ever actually fed) is
deleted outright. See `docs/work-log/2026-09-18-stale-board-positions.md`, Phase 2/3.

---

## DECISION-096: Admin password reset reuses `FEATURES.ADMIN_USERS`; no new permission key

**Status:** Resolved
**Date:** 2026-09-18

**Decision:**

The admin "set a new password on an existing account" action (`/admin/users/[id]`, Flow A of
the 2026-09-18 account-reset feature) is gated by the existing `admin.users`
(`FEATURES.ADMIN_USERS`) key, not a new narrower permission. No change to
`ADMIN_NAVIGATION` or `getAdminProtectionRules()` — the action lives on an already-protected
`/admin/users/[id]` surface and does not widen what the outer proxy gate admits.

**Rationale:**

`ADMIN_USERS` already lets its holder create a brand-new user with an admin-chosen password
(`POST /api/admin/users`) and grant that user (or themselves) the `admin` role via
`user-role-manager.tsx`. A holder can already mint a fully-privileged account from nothing;
in-band password reset on an *existing* account does not cross a privilege boundary that
create-user-with-role doesn't already cross. Minting a second key here would be
permission-catalog noise without a corresponding reduction in real blast radius — the
project's own guidance (`ADMIN_USERS` bound to `admin` only) already treats this key as
"trusted with everything."

**Impact:**

No migration, no new `FEATURES.*` entry, no `ADMIN_NAVIGATION` change. The new route
(`POST /api/admin/users/[id]/reset-password`) and its button component check
`hasFeature(session.user.id, FEATURES.ADMIN_USERS)` in the route body, per the existing
per-page-gate invariant — the proxy is a coarse outer gate, never the only one. If a future
feature ever wants a narrower "can reset passwords but not manage roles" admin, that's a new
key at that time; nothing here forecloses it.

---

## DECISION-095: Club Files upload transport is a chunked-upload session assembled server-side, not `@vercel/blob` transit

**Status:** Resolved
**Date:** 2026-09-04

**Decision:**

Per DECISION-094's open item, Club Files uploads (up to 25MB) go through a **chunked-upload
session**, not a reintroduced `@vercel/blob` transit path. Two new tables:
`club_file_upload_sessions` (one row per in-progress upload; `declared_size`, `chunk_size`
(fixed 3,145,728 bytes = 3MB), `total_chunks`, an optional `replace_file_id` for a
replace-in-place upload, `status`) and `club_file_upload_chunks` with a **composite primary key
`(session_id, chunk_index)`**, which makes a re-`PUT` of the same chunk idempotent by
construction — no separate uniqueness logic needed. The client sends each chunk as a raw
`application/octet-stream` body (never base64/multipart, which would inflate a 3MB chunk past
useful headroom under Vercel's 4.5MB request cap). Finalize assembles chunks in index order,
verifies the assembled length against `declared_size`, magic-byte-validates the result via the
existing `validateMagicBytes()` (requiring exactly `"application/pdf"` — no new byte-signature
function written), and only then writes the durable `club_files`/`club_file_blobs` rows.
Abandoned sessions are swept lazily — the *next* upload's init call deletes any session older
than 24 hours that never reached `status = 'complete'` (cascading to its chunk rows) — no cron.
Replace-in-place finalize opens with `SELECT storage_key FROM club_files WHERE id = $id FOR
UPDATE`, which both captures the pre-replace key and serializes any concurrent replace of the
same file, so the old blob row is deleted only after the new one is live and there is never a
window where the file 404s.

**Rationale:** The requirement is small in every dimension that matters — 25MB ceiling, an
admin-only surface, a handful of uploads a year — so the deciding question was "does this
justify a dependency," not "which transport is fastest." `@vercel/blob` was removed by
DECISION-040 specifically because its silent-fallback failure mode (an unset token quietly
degrading uploads) was hard to detect; reintroducing it here — even scoped to transit-only,
upload-then-copy-then-delete — would still mean carrying that dependency's operational surface
(a token to provision, a fallback path to reason about) for a problem a chunked-upload session
solves with tables and idempotent upserts the codebase already has full command of. Chunking
also composes cleanly with the feature's other hard requirement (server-side magic-byte
validation before persistence): the assembled bytes are validated in the same transaction that
writes them, with no intermediate "trusted because it came from Blob" step to reason about.
`@vercel/blob` remains the right call if a future feature needs genuinely large (100MB+) or
high-frequency uploads — this decision is scoped to Club Files' actual numbers, not a general
ruling against the package.

**Impact:** New tables `club_file_upload_sessions`, `club_file_upload_chunks` in
`src/lib/db/schema.ts` (migration `drizzle/migrations/0097_club_files.sql`, alongside
`club_files`, `club_file_blobs`, `club_file_events`). New routes:
`POST /api/admin/club-files/upload-sessions`,
`PUT /api/admin/club-files/upload-sessions/[sessionId]/chunks/[index]`,
`POST /api/admin/club-files/upload-sessions/[sessionId]/finalize`. New shared client hook
`src/lib/hooks/use-chunked-upload.ts`, used by both the new-file upload form and the
replace-file control so the chunk loop is written once. No new npm dependency. Full design in
`docs/work-log/2026-09-04-club-documents.md` Phase 3.

---

## DECISION-094: Club Files storage is a Postgres `bytea` sibling of `ledger_receipt_files` (not a reuse), served through one visibility-checked streaming download route; the 25MB upload cap cannot cross a single Vercel Function request body and needs a Phase 3 transport decision

**Status:** Resolved
**Date:** 2026-09-04

**Decision:**

For the Club Files feature (`docs/work-log/2026-09-04-club-documents.md`), file bytes are stored
in Postgres via a **new sibling adapter**, not the Ledger's `ReceiptStorage`/`ledger_receipt_files`.
Concretely: a new `ClubFileStorage` interface (same three-method shape as `ReceiptStorage` —
`save`/`read`/`delete` keyed by an opaque string) with `LocalClubFileStorage` (dev, filesystem,
mirrors `LocalReceiptStorage`) and `DatabaseClubFileStorage` (prod, mirrors `DatabaseReceiptStorage`)
backed by a new `club_file_blobs` table (`key text primary key`, `content_type`, `bytes bytea`,
`byte_size`, `created_at`), selected by the identical `NODE_ENV === "production"` rule DECISION-040
established. Key namespace is `club-files/<uuid>/<filename>`, never `receipts/...`. This repeats the
social-requests Phase 2 ruling (2026-09-03, `docs/work-log/2026-09-03-social-media-requests.md`)
almost verbatim: `ledger_receipt_files` is scoped to the Ledger's compliance/audit trail by
DECISION-020/040's own reasoning, and a second, unrelated consumer must not write into it. Two
consumers of the same *adapter pattern* is not yet reason to generalize a shared library — build
the sibling; if a third consumer appears, that is the code review's cue to factor out the shared
scaffolding, not before.

**`bytea`-in-Postgres over `@vercel/blob`:** `@vercel/blob` is **not currently a dependency** —
DECISION-040 removed it from `package.json` outright (env-var footgun, Hobby-plan cap, and it
duplicated a storage location the app already has). Nothing about Club Files' requirements
(25MB PDFs, admin-authored, low frequency) revives DECISION-040's objections, and DECISION-040
already established that Postgres `bytea`/TOAST has no practical row-size concern at these sizes.
Data-URI-in-a-text-column (the social-requests/profile-picture pattern) is rejected outright: base64
inflates 25MB to ~33MB, buys none of `bytea`'s type safety, and — more importantly — collapses the
per-request visibility check the Phase 1 adversarial pass requires into "whatever the page happened
to embed," which is exactly the leak model that pattern was never meant to survive.

**One download route, not two.** Rather than mirror `/api/public/...` and `/api/members/...` as
separate handlers over the same table (which is exactly the kind of duplicated-decision CLAUDE.md's
review flags), Club Files gets a single `GET /api/club-files/[id]/download` route. It checks
`clubFiles.visibility` server-side on every request: `public` serves unauthenticated; `members-only`
requires a session with a linked `memberId`; either failure returns **404**, never 403, per Phase 1's
adversarial pass (don't confirm a private file's existence to a caller who can't see it). The route
always streams bytes from `getClubFileStorage().read(key)` — never a redirect, never a signed URL —
matching the `ReceiptStorage` proxy precedent and Phase 1's explicit requirement that visibility be
enforced per-request, not baked into a page that might be cached or shared.

**The 25MB upload cannot go through a standard multipart POST to a Vercel Function, and this is a
real platform ceiling, not a style preference.** Verified directly against Vercel's current docs
(`vercel.com/docs/functions/limitations`, `vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions`,
fetched 2026-09-04): *"The maximum payload size for the request body or the response body of a
Vercel Function is 4.5 MB."* Streaming a **response** bypasses this (confirmed by the same KB page);
streaming does **not** rescue a **request** body — Vercel's own guidance for large uploads is
"bypass the function entirely" via a direct-to-storage client upload, because the request-body cap is
enforced ahead of handler code, not something a handler can stream its way around. Two consequences:

1. **Downloads are fine as designed, with one required deviation from the existing receipt-proxy
   code:** the route must construct a genuinely streamed `Response` body. The current receipt proxy
   routes (`.../receipt/route.ts`) build a fully-buffered `Uint8Array` body via
   `receiptBytesToBodyInit()` — acceptable at ≤10MB, not provably safe at 25MB against this same
   limit. Club Files' download route needs a real streamed body (e.g. wrapping the read bytes in a
   `ReadableStream`), not a copy-paste of the buffered pattern. Flagging the existing receipt routes'
   theoretical exposure (10MB against a 4.5MB response cap) as a 30-day-code-review follow-up — out
   of scope for this feature, since no receipt has apparently been large enough in production to
   trigger it, but it is the same latent risk class.
2. **Uploads need a transport that never puts the full 25MB file into one Vercel Function request
   body.** This is a genuine fork the tech-lead must resolve in Phase 3, not something Phase 2 can
   silently wave through by assuming the receipt-upload route's `request.formData()` pattern scales
   up — it does not; anything over 4.5MB 413s in production. Two viable paths, either acceptable
   architecturally:
   - **(a) Chunked upload:** client splits the file into sub-4.5MB pieces, POSTs them sequentially
     against an upload-session id, server assembles and writes the finished bytes to
     `club_file_blobs` on the last chunk. No new dependency; stays entirely inside the
     Postgres-only storage model DECISION-040 established. New pattern for this codebase — narrowly
     scoped (admin-only, a few uploads/year) so the added complexity is proportionate.
   - **(b) `@vercel/blob` as upload transit only, never as durable storage:** admin's browser
     uploads directly to Blob past the Function (client upload, TUS-CB, effectively self-service token from a tiny mint route), a
     server-side step immediately fetches the blob's bytes (an outbound `fetch()`, not a bounded
     request body) and writes them into `club_file_blobs`, then deletes the Blob object. Reintroduces
     the dependency and `BLOB_READ_WRITE_TOKEN` DECISION-040 removed, but with a materially different
     failure mode than the one DECISION-040 fixed: no adapter silently *falls back* to anything if the
     token is absent, the mint route simply fails loudly and immediately, visible to the admin at
     click-time — not the silent-500-on-every-upload class DECISION-040 killed.

   Phase 3 picks one and states why; this decision does not pick for them, because the tradeoff
   (new client-side chunking code vs. a narrowly-scoped dependency reintroduction) is an
   implementation-shape call, not a structural one. What Phase 2 does rule, definitively: whichever
   is chosen, the **durable** storage location remains `club_file_blobs` in Postgres — a Blob object,
   if used at all, may exist only transiently during upload and must not become a second permanent
   home for file bytes alongside the DB.

**Rationale:**

Consistency with two very recent precedents (DECISION-040's Ledger-scoped `ledger_receipt_files`,
and the social-requests Phase 2 sibling-adapter ruling) argues strongly against a third consumer
reusing Ledger's audit-trail-scoped table, and against reaching for `@vercel/blob` as default
durable storage when Postgres already handles this size class correctly and the codebase spent an
entire decision (DECISION-040) getting *out* of a Blob-shaped footgun. The 4.5MB Vercel Function
body limit is an external, verified, dated fact (Vercel docs, 2026-08-24) that the 25MB user
decision did not — and could not, without this review — have accounted for; surfacing it now, before
Phase 3 designs an upload route that would 413 in production the first time someone attaches a
real print-quality sponsor deck, is the entire point of this phase existing.

**Impact:**
- New: `src/lib/club-file-storage/` (interface + `local.ts` + `database.ts` + factory), mirroring
  `src/lib/receipt-storage/` in shape but not sharing code with it.
- New table: `club_file_blobs` (schema.ts + idempotent migration).
- New table: `club_files` (metadata: title, description, visibility, storage key, timestamps) and
  `club_file_events` (junction, mirrors `group_memberships`' shape: own `id`, `clubFileId` FK
  `onDelete: cascade`, `eventId` FK `onDelete: cascade`, unique on the pair) — Phase 3's to detail.
- New route: `GET /api/club-files/[id]/download` (single, unified, streaming, visibility-checked).
- Phase 3 must pick and document the upload transport (chunked vs. scoped-Blob-transit) before
  database-admin/api-developer build the upload path.
- No `@vercel/blob` dependency added by this decision alone — only if Phase 3 selects option (b),
  and then explicitly scoped to transit, never durable storage.

---

## DECISION-093: `event_announcements` gets an explicit `batch_id`, not timestamp-equality grouping; announcement emails are a fixed template plus one optional plain-text note, never an inline-editable body

**Status:** Resolved
**Date:** 2026-09-04

**Decision:** The new `event_announcements` table (one row per member per attempted send, mirroring
`dues_reminders`) adds a `batch_id uuid NOT NULL` column, generated once per send request
(`crypto.randomUUID()`) and shared by every row that request inserts. The admin-facing send-history
panel groups by `batch_id`, not by `sent_at` equality. Separately, the announcement email itself is
a fixed, event-data-derived template (title, date/time via `formatWallClockDate()`/`formatRecurrence()`,
location, description, calendar-invite attachment) with exactly one optional free-text field — a
plain, escaped note rendered in a highlighted box — and no other part of the email is admin-editable.

**Rationale:** `dues_reminders` never needed a batch concept because its only read pattern is
per-member-latest (`DISTINCT ON (member_id) ... ORDER BY sent_at DESC`). This feature's Phase 1
flow explicitly wants a per-*send* aggregate view ("sent to 39 of 41 members on Sep 10 by J. Smith"
as one line), and reconstructing that by matching `sent_at` across a multi-row insert would only
work by an undocumented coincidence (a single `INSERT ... VALUES (...), (...), ...` shares one
`now()` in Postgres) rather than by a shape that says what it means. An explicit `batch_id` is the
honest column for the query the UI actually needs, and costs nothing on the read side already
covered by `ix_event_announcements_event_sent`. On the template question: Phase 1 flagged that
Dues Reminders' fixed-wording-per-cohort precedent might not fit an announcement that "plausibly
wants a personal note field." Making the whole body editable would require either a rich-text UI
(a new pattern this codebase doesn't have) or accepting the Welcome Packet's narrow raw-HTML
exception (DECISION-090) for a second, much less controlled surface — both rejected. A fixed
template means the event's title/date/location can never drift from the real event record inside
an email body typed by hand; the optional note gives the sender the one thing a template can't
provide (a personal aside) without reopening either of those risks.

**Impact:** `src/lib/db/schema.ts` — `eventAnnouncements` table includes `batchId`. New migration
`drizzle/migrations/0096_event_announcements.sql`. `src/lib/event-announcements-queries.ts` —
`getEventAnnouncementHistory()` groups by `batch_id`. `src/lib/event-announcements.ts` —
`renderAnnouncementBody()` accepts exactly one `note?: string` field alongside the event data; no
other admin-supplied HTML enters the email. First (only, at time of writing) consumer: the Event
Announcement Emails feature, `docs/work-log/2026-09-04-event-announcement-emails.md` (Phase 3).

---

## DECISION-092: `sendEmail()` gains MIME attachments; `email_queue` gains a matching `attachments` column so the deferred admin-retry path doesn't silently drop them

**Status:** Resolved
**Date:** 2026-09-04

**Decision:** Extend `SendEmailOptions` in `src/lib/email.ts` with an optional `attachments?: { filename: string; content: string; contentType?: string }[]`, passed through to `resend.emails.send()` (Resend's SDK, already at `resend@6.16.0`, natively supports this shape — no new dependency). `sendBulkMemberEmail()` gets the same optional field, forwarded unchanged to every per-recipient `sendEmail()` call. The `email_queue` table gains a matching nullable `attachments jsonb` column, and `src/app/api/admin/email-queue/retry/route.ts` — which re-sends a queued row directly via its own `resend.emails.send()` call, bypassing `sendEmail()` entirely — must read that column and pass it through on retry.

**Rationale:** Both additions are optional/nullable and additive, so none of the ~18 existing `sendEmail()` call sites change. The `email_queue` column is the load-bearing part: without it, a failed send that later succeeds through the deferred admin-retry path would arrive without its attachment, since that route reads a persisted `email_queue` row rather than replaying the original in-memory call. Discovered while reviewing Phase 2 of the Event Announcement Emails feature (`docs/work-log/2026-09-04-event-announcement-emails.md`), whose first real use case is attaching a true `.ics` calendar invite (rather than a download link) to a bulk member send.

**Impact:** `src/lib/db/schema.ts` — new `attachments` column on `emailQueue`. New idempotent migration adding `attachments jsonb` via `ADD COLUMN IF NOT EXISTS`. `src/lib/email.ts` — `sendEmail()`/`sendBulkMemberEmail()` signatures widened (backward-compatible). `src/app/api/admin/email-queue/retry/route.ts` — updated to forward `item.attachments`. First consumer: the Event Announcement Emails feature's `.ics` attachment (tech-lead owns the exact `event_announcements` table shape in Phase 3).

---

## DECISION-091: `ledger_bank_accounts` gets its own `openingBalanceCents`, mirroring `ledgerFunds`

**Status:** Resolved
**Date:** 2026-09-01

**Decision:** Added `openingBalanceCents integer NOT NULL DEFAULT 0` to `ledgerBankAccounts`
(`drizzle/migrations/0091_bank_account_opening_balance.sql`), and a new cross-entity
`getBankAccountBalances()` query / `BankAccountBalancesPanel` on the admin Ledger dashboard
showing each active bank account's running balance (`openingBalanceCents` + sum of its own
posted, signed transactions).

**Rationale:** Discovered live: the club's petty cash box (~$250 in physical cash) had never
been tracked as its own bank account — it was folded, undifferentiated, into the Administrative
Fund's single lump `openingBalanceCents`. A fund's balance can span multiple physical accounts
(Administrative Fund alone spends from both Administrative Checking and Petty Cash), so a fund
total tying out to the bank is not the same claim as any one account's own balance being
visible or correct. Building the account-balance panel without this field first produced wildly
wrong negative balances for the real checking accounts (summing only each account's own
transactions, with no baseline) — a books-just-look-wrong failure that this field closes at the
source, the same way `ledgerFunds.openingBalanceCents` already does for funds.

**Impact:** `src/lib/db/schema.ts` (`ledgerBankAccounts` gains the column) +
`drizzle/migrations/0091_bank_account_opening_balance.sql`. `src/lib/ledger-queries.ts` —
new `BankAccountBalanceRow` type, `getBankAccountBalances()`, `DashboardData.bankAccountBalances`.
New `src/components/admin/ledger/bank-account-balances-panel.tsx`, rendered in
`ledger-dashboard.tsx` above the Uncashed Checks panel. Production data: Petty Cash's opening
set to $0 (already fully represented by its own starting-balance transaction, itself split out
of the Administrative Fund's opening balance the same day — see the Petty Cash starting-balance
transaction's own memo); Administrative Checking and Foundation Checking backfilled to the
opening value that makes `opening + existing transaction sum` equal their already-known-correct
real balances ($17,677.83 and $6,964.88 respectively). No admin UI exists yet to create or edit
a bank account (or its opening balance) — accounts are still set up via one-off scripts, matching
existing precedent (funds have the same gap) — out of scope here.

---

## DECISION-090: Welcome Packet — DB-backed, admin-authored raw HTML as a documented, narrow, admin-only exception to DECISION-076 Ruling 3; `welcomePackets`/`welcomePacketCurrent` sibling tables (singleton current-pointer, not `documents.currentVersionId`-on-parent, not a boolean flag); new `welcome_packet.manage` key bound to `admin` only; base64 emblem stays inline; one-off `scripts/seed-welcome-packet.ts`, never a migration

**Status:** Resolved
**Date:** 2026-08-21

**Decision:** Phase 2 (Revised) architectural ruling for `docs/work-log/2026-08-21-welcome-packet-live-page.md`'s DB-backed redesign, superseding the file-based Phase 2/3 design from earlier the same day (a git-committed `docs/club-documents/*.html` read at request time), which Phase 4 discovered cannot ship: that directory is deliberately gitignored (real financial figures, `aa3b539`) and never exists in the deployed tree.

1. **Raw-HTML admin authoring is a documented, narrow exception to DECISION-076 Ruling 3** (governing documents deliberately chose markdown-only, no `rehype-raw`/raw-HTML passthrough, specifically to avoid an admin-typed-HTML-to-`dangerouslySetInnerHTML` path with no review gate). The welcome packet cannot be expressed as markdown — custom CSS variables, fixed print-pagination, embedded images, and `.box`/`.grid`/`.rule` classes are unrepresentable in the project's existing `RichMarkdownContent` pipeline — and the trust population is the smallest and most restricted this project grants for content authoring: `welcome_packet.manage`, bound to `admin` only, never `notetaker` or any broader role. This is a narrow, named exception, not a precedent for raw HTML elsewhere: **any future widening of `welcome_packet.manage` beyond `admin`, or any other feature wanting raw-HTML authoring, must revisit this decision explicitly rather than cite it as blanket cover.** No sanitization library was added — the user's explicit choice over DOMPurify — so the entire safety argument rests on the permission gate, not on content filtering.
2. **New `FEATURES` key `WELCOME_PACKET_MANAGE = "welcome_packet.manage"`**, covering create/edit/mark-current in one key (following `DOCUMENTS_MANAGE`'s precedent of author-and-publish combined, no split delete key — this feature has no delete verb at all). Bound to `admin` only in its binding migration, not `notetaker` — deliberate, since `notetaker` was purpose-built for minutes/documents-shaped secretarial work, and this project's own default rule for an unsettled new key ("bind to `admin` only until you're ready to widen it") applies as-is here, reinforced by point 1's safety argument depending on it.
3. **Two sibling tables, `welcomePackets` and `welcomePacketCurrent`** — not `documents`' parent-pointing-at-child shape, because welcome packets have no parent identity: each Lions year is a peer row, not a version of one shared document the way every `documentVersions` row belongs to one `documents` row. `welcomePackets` holds one row per Lions year (`lionsYear` label, `rawHtml` — the entire admin-authored source, unmodified, parsed at read time — `createdByUserId`/`updatedByUserId`, timestamps); no unique constraint on `lionsYear` (mirrors minutes' deliberate no-`unique(kind, meetingDate)` — a redo/correction year must stay representable); no soft-delete column (no delete verb is scoped in this feature; add one later against precedent if it's ever actually needed). `welcomePacketCurrent` is a singleton-row table (uuid PK, nullable `packetId` FK, `setByUserId`, `setAt`) following the exact convention already established by `ledgerSettings` and the acknowledgment-letter-template singleton — one row, enforced by application convention, not a fixed literal id. "Mark as current" becomes one `UPDATE welcome_packet_current SET packet_id = $id, ... WHERE id = $singletonId` — a single-row point-update that is structurally race-free (one column can only ever hold one value), unlike a boolean-per-row model, which needs "unset all others, set this one" as two logical operations even inside a single transaction. This confirms and extends the supplemental analyst's pointer-over-boolean lean, but lands on a standalone singleton-pointer table rather than a copy of `documents.currentVersionId`'s on-the-parent placement, since welcome packets have no equivalent parent row to carry it.
4. **The base64-embedded emblem image stays inline in `rawHtml`, not split out to blob storage.** Splitting it out (`@vercel/blob`, already a dependency, already used for member profile pictures) would add a new admin verb (image upload) and a new failure mode (a broken image reference if the blob moves or is deleted) for a once-a-year edit cycle whose expected authoring workflow is "edit the whole file locally, paste the whole updated file into the textarea" — the same shape the one-time migration script already uses — not incremental in-browser hand-editing of a wall of base64. Postgres has no practical row-size concern at ~375KB. If this becomes a real pain point in practice, the escalation path is `@vercel/blob` with `rawHtml` storing an `<img src>` reference instead of inline base64 — explicitly follow-up scope, not required now.
5. **Migration is a one-off `scripts/seed-welcome-packet.ts`, never a `drizzle/migrations/` entry** — same reasoning as DECISION-076 Ruling 5 (governing documents' seed) and the standing Ledger Quicken-seed memory note: a `WHERE NOT EXISTS`-style guard protects against re-insertion but not against a human re-running an edited script against a database that already has real post-seed edits on top. Follows `scripts/seed-governance-document.ts`'s exact template: dry-run default, `--apply` flag, `PROD_DATABASE_URL || DATABASE_URL || DB_URL` target resolution with a loud production banner, `SCRIPT_OPERATOR_EMAIL` attribution (never a hardcoded person, per "No Personal Data in the Repository"). Reads the still-present local (gitignored, untracked) `docs/club-documents/welcome-packet-2026-27.html` once; never re-run after `--apply` succeeds.
6. **Naming collision resolved: `src/lib/welcome-packet.ts` (singular, file-based, now superseded) is renamed to `src/lib/welcome-packets.ts` (plural, matching the new `welcomePackets` table and this project's `minutes.ts`/`documents.ts` naming-after-primary-table convention).** It keeps its still-valid pure logic (`extractPacketParts()`, `scopePacketStyles()` — confirmed input-source-agnostic by the Phase 4 ux-developer) and drops the now-dead file-resolution functions (`listWelcomePacketFiles`, `findMarkedPacketFiles`, the marker constant, the file-reading half of `resolveCurrentPacket`). A new sibling `src/lib/welcome-packets-queries.ts` holds the DB-querying replacement (`getCurrentWelcomePacket()`, `listWelcomePackets()`, `saveWelcomePacket()`, `markWelcomePacketCurrent()`), matching the `minutes.ts`/`minutes-queries.ts` and `documents.ts`/`documents-queries.ts` sibling-pair convention exactly.
7. **New admin route `/admin/welcome-packets`** (plural — overriding the supplemental analyst's tentative singular suggestion; `/admin/minutes` is the closer structural precedent, a list of many peer rows keyed by a natural period, than `/admin/documents`, which is one document's version history), added to `ADMIN_NAVIGATION`'s existing "Records" group alongside Minutes and Governing Documents, `requiredFeature: FEATURES.WELCOME_PACKET_MANAGE` — this is what makes `getAdminProtectionRules()` (DECISION-082) derive the matching proxy rule automatically. The page must still independently call `auth()` + `hasFeature()` in its own body (the proxy is a coarse outer gate, not the gate), enforced by `src/lib/admin-page-feature-gates.test.ts`. The member-facing route is unchanged: `src/app/members/records/welcome-packet/page.tsx` (singular — "the current packet," matching `/members/financial-reports`' singular framing), now fetching from `welcome-packets-queries.ts` instead of the filesystem.

**Rationale:** Every ruling extends an already-resolved pattern in this codebase (the `ledgerSettings`/acknowledgment-letter-template singleton-row convention, applied here to a genuinely parentless peer-row shape; DECISION-076 Ruling 5's one-off-script-never-a-migration reasoning; DECISION-082's nav-derived proxy protection; DECISION-041's no-DB-CHECK validated-in-app-code pattern, applied here to `lionsYear`) or makes an explicit, honestly-reasoned exception where the user made the call directly (raw-HTML authoring as a narrow, permission-gated carve-out from DECISION-076 Ruling 3, not a reversal of it).

**Impact:** New tables `welcomePackets`, `welcomePacketCurrent` in `src/lib/db/schema.ts` (placed immediately after `documentVersions`) + one idempotent migration (schema + a `welcome_packet_current` singleton-row seed). New `FEATURES` key `welcome_packet.manage`, bound to `admin` only via the `add-permission` skill. `src/lib/welcome-packet.ts` renamed to `src/lib/welcome-packets.ts` (pure logic retained, file-resolution logic removed); new `src/lib/welcome-packets-queries.ts` (DB access). New admin route `src/app/(dashboard)/admin/welcome-packets/` + an `ADMIN_NAVIGATION` entry in the existing "Records" group. Member route `src/app/members/records/welcome-packet/page.tsx` unchanged in path, changed in data source. New one-off `scripts/seed-welcome-packet.ts`. Full detail: Phase 2 (Revised) section of `docs/work-log/2026-08-21-welcome-packet-live-page.md`.

---

## DECISION-089: Personal-data scrub for public release — `SEED_ADMIN_EMAIL` replaces hard-coded person emails in migrations

**Status:** Resolved
**Date:** 2026-08-12

**Decision:** The repo is moving from a private archive to a fresh public repository (see
`docs/reviews/2026-08-12-pii-scrub.md`). Three migrations (`0040_dues_tracking.sql`,
`0069_ledger_budget_permissions.sql`, `0043_dues_family_members.sql`) hard-coded real members'
personal email addresses in `WHERE u.email = '...'` seeds — two to bootstrap the `treasurer` /
`budget_committee` roles, one to set three members' dues billing category. `drizzle/run-migrations.mjs`
now substitutes the literal token `{{SEED_ADMIN_EMAIL}}` from the `SEED_ADMIN_EMAIL` env var before
executing any migration; left unset, it substitutes to `''`, which matches no real user and is a
no-op. `0040` and `0069` were rewritten against this token (and `0040` now also grants `admin`, not
just `treasurer`, closing a pre-existing gap where no migration could bootstrap a fresh install's
first admin at all). `0043`'s billing-category seed was dropped outright rather than parameterized —
it isn't an access grant, production already carries the values it set, and the existing admin Dues
UI (`src/components/admin/dues-category-control.tsx`) is the correct place to set that going forward.

**Rationale:** A hard-coded personal email in a migration is both a public-repo leak and brittle (per
CLAUDE.md → *No Personal Data in the Repository*, added the same day in DECISION-088's sibling commit
`7d521f6`). An env-var substitution keeps every migration idempotent and keeps a fresh install able to
reach a working admin account, without naming anyone. Reusing one token/var across all three grants
(rather than one var per role) matches the real bootstrap need: one operator standing up a fresh
install wants admin, treasurer, and budget_committee together, not three separate steps.

**Impact:** `drizzle/run-migrations.mjs`, `drizzle/migrations/0040_dues_tracking.sql`,
`drizzle/migrations/0043_dues_family_members.sql`, `drizzle/migrations/0069_ledger_budget_permissions.sql`,
`SETUP.md`, `.env.example`, `CLAUDE.md` (`SEED_ADMIN_EMAIL` documented under Environment Variables).
Production is unaffected — the historical grants these migrations already applied stay in place;
`SEED_ADMIN_EMAIL` is unset in production and every substituted statement is therefore a no-op there.

---

## DECISION-088: Emailing the Donor Acknowledgment Letter — atomic claim-then-send, one `sendBulkMemberEmail()` call per batch, `letterText`/`donor.emails` both added to the read projection, tolerant `resolveTreasurer()`

**Status:** Resolved
**Date:** 2026-08-12

**Decision:** Phase 3 of the Emailing the Donor Acknowledgment Letter feature
(`docs/work-log/2026-08-12-acknowledgment-letter-email.md`) makes five implementation calls beyond
what Phase 2 specified. (1) **The atomic claim is `UPDATE ledger_acknowledgments SET sent_at = now(),
sent_via = 'email', updated_at = now() WHERE id = $ackId AND sent_at IS NULL RETURNING id`, one
statement per ack, executed in a loop BEFORE any email is sent** — only acks that return a row are
included in the send. A row that loses the race reports `skipped: "already sent"`, the identical
skip-reason string `generateAcknowledgmentLetters()` already uses, so the client's existing
skip-reporting UI needs no new case. (2) **If every address for a claimed ack fails to send, the
claim is reverted** (`UPDATE ... SET sent_at = NULL, sent_via = NULL WHERE id = $ackId AND sent_via =
'email'`) and the ack reports `status: "failed"`, distinct from `"skipped"` — this is the one case
where a write is undone after commit, and it's necessary because the claim is taken before delivery
is known, per Phase 2's own ruling that the claim must precede the send, not follow it. If at least
one address succeeds, the claim is kept and the ack reports `status: "emailed"` with per-address
detail, adopting Phase 1's recommendation for partial multi-address failure (open question 4) as the
final ruling: a donor who received the letter at one of two addresses did receive it. (3) **One
`sendBulkMemberEmail()` call per invocation of `emailAcknowledgmentLetters()`, covering every
successfully-claimed ack's donor's every address in a single flattened `recipients` array** — not one
call per ack. This mirrors the dues-reminder send route's own shape exactly (one call, N members, each
with distinct per-recipient HTML but one shared `subject`/`replyTo`/`bcc` for the whole call), which
is possible here because the subject doesn't need to vary per donor or per gift (see composition
below). Per-ack result grouping after the call is done by array-index zipping against a local
`{ackId, to}` tracking array built in the same order the recipients were submitted — not by looking
up results by the `to` address string, because two different donors can legitimately share one email
address (a shared household or business inbox), and a by-address lookup would silently misattribute
one donor's delivery result to the other. (4) **`GeneratableAcknowledgmentRow` gains `letterText:
string | null` in addition to Phase 2's confirmed `donor.emails: string[]`** — Phase 2 named `emails`
as the one blocking gap it had found, but `emailAcknowledgmentLetters()` also needs to know whether a
letter has been generated at all (the "letter not yet generated" skip reason), and reusing
`listGeneratableAcknowledgments()` for hydration (as DECISION-087 item 1 directs) means that field
must be projected too. Same shape as the `emails` fix: `r.ack.letterText` is already fetched into the
query's `ack:` select, only the `.map()` narrows it away. (5) **`resolveTreasurer()` failure is
tolerant here, matching the five existing treasury-CC sites, not the dues-reminder signer's hard
block**: a resolution failure logs a warning and sends without `replyTo`/`bcc`, rather than blocking
the donor's letter. The letter itself carries its own complete, legally sufficient signature block
(DECISION-072's five "warmth" fields) independent of `resolveTreasurer()` — a missing CC lowers the
treasurer's own visibility into the send, not the document's validity, and that's the club's problem
to fix by correcting the Board of Directors group, not a reason to withhold a donor's tax receipt.

**Rationale:** Each ruling resolves an ambiguity the two prior phases correctly identified but left
open. The claim-then-send-with-compensating-revert-on-total-failure shape is the only one that
satisfies Phase 2's hard requirement (claim precedes send, never the reverse) while still allowing a
fully-failed send to be retried rather than permanently stuck in a false "sent" state. The one-call
design was chosen over a call-per-ack design because it's strictly simpler, has an established,
decision-logged precedent (DECISION-085/086) to copy rather than a new shape to invent, and loses
nothing — the subject line doesn't carry any content that needs to vary per ack, since the entity's
name is already in the required legal block, not the subject.

**Impact:** `src/lib/ledger-acknowledgment-letter-queries.ts` (new `emailAcknowledgmentLetters()`,
`GeneratableAcknowledgmentRow` gains `letterText` and `donor.emails`), `src/lib/
ledger-acknowledgment-letter.ts` (new `composeAcknowledgmentEmailHtml()`), `src/app/api/admin/ledger/
acknowledgments/letters/email/route.ts` (new), `src/lib/db/schema.ts` + `drizzle/migrations/
0088_ledger_ack_sent_via.sql` (`ledgerAcknowledgments.sentVia`), the existing PATCH mark-sent route
(sets `sentVia: 'print'`), `src/components/admin/ledger/acknowledgment-letter-selector.tsx` (new
action + email-status column). Full contract, edge cases, and the required unit tests are in the
Phase 3 section of the work-log linked above.

---

## DECISION-087: Emailing the Donor Acknowledgment Letter — extends the existing letter-generation module pair, not a new one; `sendBulkMemberEmail()` keeps its name; `ledgerAcknowledgments.sentVia` added

**Status:** Resolved
**Date:** 2026-08-12

**Decision:** Phase 2 of the Emailing the Donor Acknowledgment Letter feature
(`docs/work-log/2026-08-12-acknowledgment-letter-email.md`) makes four architectural rulings.
(1) **No new module pair.** The send path — `emailAcknowledgmentLetters()` (write) and the
`emails: string[]` addition to `GeneratableAcknowledgmentRow`/`listGeneratableAcknowledgments()`
(read) — lands in the existing `src/lib/ledger-acknowledgment-letter-queries.ts`, and a new pure
`composeAcknowledgmentEmailHtml()` (the plain-text `letterText` wrapped in a one-line lead-in and
converted to escaped HTML) lands in the existing `src/lib/ledger-acknowledgment-letter.ts`. Emailing
a letter is the same domain as generating and printing one; DECISION-072's "sibling module, not a
third one, without a genuinely new domain" lineage applies directly. The route is a new sibling
file, `src/app/api/admin/ledger/acknowledgments/letters/email/route.ts`, next to the existing
`.../letters/generate/route.ts`, gating itself with the identical `auth()` + `hasFeature(...,
FEATURES.LEDGER_RECORD)` pattern — API routes are outside `src/proxy.ts` entirely (it early-returns
on any `/api/` path) and outside `admin-page-feature-gates.test.ts`'s scope (page.tsx files only),
so this self-gate is the *only* protection either route has, and the new one must copy it exactly,
not merely resemble it. UI is a new action + email-status column on the existing
`AcknowledgmentLetterSelector` component and its existing gated page
(`/admin/ledger/donors/letters`) — no new admin nav entry, no new page. (2) **`sendBulkMemberEmail()`
keeps its name**; its doc comment gets a one-line broadening ("recipients need not be club
members — this is 'send individually to N addresses,' not a membership check") rather than a
rename. The function is referenced by two already-resolved decisions (DECISION-085/086); renaming a
decided, shipped primitive for vocabulary reasons a doc-comment can fix is churn without a behavior
change, and nothing about donor-eligibility or the deny-by-default guard depends on the name.
(3) **`ledgerAcknowledgments.sentVia: text` (nullable, `'email' | 'print'`) is added**, migration
`0088_ledger_ack_sent_via.sql`, `ADD COLUMN IF NOT EXISTS`. The existing PATCH mark-sent route sets
`'print'`; the new send route sets `'email'` on success. Legacy rows stay `NULL` — no backfill,
matching the "forward-looking disambiguation, not a backfill claim" reasoning Phase 1 gave and the
project's existing posture on ungraded legacy rows (DECISION-026 lineage). (4) **The new send route's
`sentAt`/`sentVia` write must be a single conditional `UPDATE ... WHERE id = $ackId AND sent_at IS
NULL RETURNING id`, one row at a time, not the read-then-write shape `generateAcknowledgmentLetters()`
uses today.** Regeneration before a letter is sent is deliberately idempotent-safe (DECISION-073 item
2), which is why that function's existing select-then-batch-update pattern (and the existing PATCH
mark-sent route's own select-then-check-then-update) is fine for what they do. An email send is not
idempotent-safe — a donor must not receive the same letter twice because two requests both read
`sentAt IS NULL` before either wrote it — so the send path may not reuse that shape even though it's
sitting right next to it.

**Rationale:** Every one of these rulings is "extend what already carries the exact same
invariant, rather than open a new surface that has to reprove it." The module-pair ruling follows
the same reasoning the acknowledgment-letter feature itself was built on (DECISION-072/073's
sibling-module lineage) — a fifth module for a fourth verb in the same domain would be the kind of
fragmentation those decisions were written to prevent. The naming ruling weighs the actual cost of
each option: a rename touches two decision-logged call sites for a doc-accuracy problem a one-line
comment fully resolves, while the substantive safety property Phase 1 was actually worried about —
"a dev run must never reach a real donor" — turns out to hold regardless of the function's name,
because `src/lib/email.ts`'s non-production guard is deny-by-default for every `sendEmail()` call
since the 2026-08-12 incident rewrite, not conditioned on the `_bulkMemberSend` flag alone. The
`sentVia` ruling accepts Phase 1's recommendation as-is; it's the only structural fix for "who still
needs a printed copy" the treasurer's own stated need requires, and NULL-for-legacy costs nothing a
future report can't already tolerate. The atomic-update ruling exists because this is the one place
in the whole acknowledgment-letter feature where the existing "regeneration is safe to repeat"
assumption stops holding — sending mail is a real-world side effect a retried or double-clicked
request cannot safely repeat, unlike overwriting a text column.

**Impact:** `src/lib/ledger-acknowledgment-letter-queries.ts` gains `emails: string[]` on
`GeneratableAcknowledgmentRow.donor` (already-selected `ledgerDonors` row, zero new query) and a new
`emailAcknowledgmentLetters()` write function using the atomic conditional-update pattern.
`src/lib/ledger-acknowledgment-letter.ts` gains `composeAcknowledgmentEmailHtml()` (pure). New route
`src/app/api/admin/ledger/acknowledgments/letters/email/route.ts`. `src/lib/db/schema.ts` gains
`ledgerAcknowledgments.sentVia`; new migration `0088_ledger_ack_sent_via.sql` (idempotent
`ADD COLUMN IF NOT EXISTS`, no backfill). `src/lib/email.ts`'s `sendBulkMemberEmail()` doc comment
broadened, no signature change. `src/components/admin/ledger/acknowledgment-letter-selector.tsx`
gains an email-status column and a "Send by Email" action. No new `FEATURES` key (reuses
`LEDGER_RECORD`). No new npm dependency. Full contract for the API route, email HTML composition,
component plan, and partial-multi-address-failure semantics is Phase 3's (tech-lead), per the
work-log linked above.

---

## DECISION-086: Dues Reminder Emails — shared `resolveTreasurer()` extracted to `src/lib/board-positions.ts`; `sendEmail()`/`email_queue` gain `cc`/`bcc`; migration numbers split 0086/0087

**Status:** Resolved
**Date:** 2026-08-12

**Decision:** Phase 3 of the Dues Reminder Emails feature
(`docs/work-log/2026-08-12-dues-reminder-emails.md`) makes three implementation calls beyond what
Phase 2 specified. (1) The "who is the Treasurer" lookup — needed by the dues-reminder signer and
now, per the treasurer's own scope-widening ask, by five existing treasury emails' new CC — is
extracted once into a new `src/lib/board-positions.ts` (`resolveTreasurer()`), rather than
duplicated inside `dues-reminders-queries.ts` a second time. This is exactly the "third consumer"
trigger Phase 2 itself named as the condition for extraction (it declined to extract out of
`/api/public/leadership/route.ts` with only two consumers of differing semantics). (2)
`sendEmail()` gains `cc`/`bcc` options and returns the persisted `email_queue` row's id on every
call; `email_queue` gains matching nullable `cc`/`bcc` columns. `sendBulkMemberEmail()` (from
DECISION-085) is implemented as a thin per-recipient wrapper around `sendEmail()` using a new
internal-only `_bulkMemberSend` flag that widens the existing non-production guard's condition by
one clause (`isClubDistributionList(to) || options._bulkMemberSend`) rather than adding a second
code path — no persistence logic is duplicated. (3) Migration numbering: `0086_dues_reminders.sql`
keeps the number DECISION-085 already assigned it; the new `email_queue` `cc`/`bcc` migration
becomes `0087_email_queue_cc_bcc.sql` rather than colliding with it.

**Rationale:** A resolver duplicated between `dues-reminders-queries.ts` and the ledger routes
would immediately create two places that could disagree about who "the Treasurer" is — the exact
failure mode DECISION-085's own module-boundary reasoning exists to prevent, just one layer up.
The five treasury emails' CC failure mode is deliberately *tolerant* (log and send without a CC)
where the dues-reminder signer is *hard-blocking* (no Send button at all) — two different callers
of the same single source of truth, not two definitions of it. Extending `sendEmail()`'s guard with
one added boolean clause, rather than giving `sendBulkMemberEmail()` its own persistence path,
keeps the "queue insert + blocked-status write" logic in exactly one place, matching DECISION-085's
own instruction to reuse rather than duplicate it.

**Impact:** New file `src/lib/board-positions.ts`, new file `src/lib/dues-reminders.ts` (pure
template rendering), new file `src/lib/dues-reminders-queries.ts` (DB-facing), `src/lib/email.ts`
modified (`cc`/`bcc`, `_bulkMemberSend`, `sendBulkMemberEmail()`), `src/lib/db/schema.ts` modified
(`emailQueue.cc/bcc`, new `duesReminders` table), two new migrations (`0086_dues_reminders.sql`,
`0087_email_queue_cc_bcc.sql`), five existing ledger-route sends gain a CC. Full contract —
API routes, email copy, component plan, edge cases, and the thirteen required unit tests — is in
the Phase 3 section of the work-log linked above.

**Amended 2026-10-01 by DECISION-106:** the reimbursement `approve` action no longer exists, so its CC site is gone and
the tolerant treasury-CC sites number **four**, not five (two in the reimbursement route: rejected and paid; two in
`src/app/api/admin/ledger/transactions/route.ts`). The reimbursement-submit notification adds `resolveTreasurer()` as a
*recipient* consumer with a different tolerance (falls back to the other `ledger.record` holders rather than skipping).
The "five" in the text above is the count as of 2026-08-12 and is left as written.

---

## DECISION-085: Dues Reminder Emails — bulk-send safety guard moves into the shared `email.ts` chokepoint, not a feature-local reimplementation; new `dues_reminders` table, not a reuse of `email_queue`

**Status:** Resolved
**Date:** 2026-08-12

**Decision:** The Dues Reminder Emails feature (`docs/work-log/2026-08-12-dues-reminder-emails.md`,
Phase 2) gets the standard pure/DB-facing module pair — `src/lib/dues-reminders.ts` (template
rendering, pure) + `src/lib/dues-reminders-queries.ts` (cohort via the existing
`listMemberDuesStatus()`, Treasurer signer resolution, reminder-log CRUD) — rather than growing
`dues.ts`/`dues-queries.ts`, following the split DECISION-074 established and DECISION-084
generalized. More significantly: Phase 1 proposed a second, feature-local non-production guard
inside the reminders route that hand-rolls `sendEmail()`'s own `email_queue`/
`blocked_non_production` persistence to keep every real member address from leaving the building
in dev/QA. That is overridden here. The shared guardrail in `src/lib/email.ts`
(`isClubDistributionList()`, added after the 2026-08-09 incident) stays untouched and
address-based for its existing two-distribution-list case, but gains a sibling entrypoint,
`sendBulkMemberEmail()`, that wraps `sendEmail()` per recipient and unconditionally blocks
non-production delivery for *any* bulk-individual-recipient send — no address matching, so it
can't be gamed by a member added to dev data after a list was written — reusing `sendEmail()`'s
existing queue-insert/blocked-status mechanism rather than duplicating it. Data model: a new
`dues_reminders` table (`memberId`, `fiscalYear`, `sentAt`, `sentByUserId`, `signedAsMemberId`,
nullable `emailQueueId` FK with `onDelete: "set null"`, indexed on `(memberId, fiscalYear)` and
`(fiscalYear, sentAt)`), migration `0086_dues_reminders.sql` — not a reuse of `email_queue`, which
has no `memberId`/`fiscalYear` columns and is a delivery log, not a domain record. No new
`FEATURES` key: `dues.manage` already exists and covers the send action; the page and route
handler must each independently enforce it (stricter than the proxy's coarse `dues.view`-level
area gate, derived per top-level path segment from `ADMIN_NAVIGATION`).

**Rationale:** A feature-local safety guard makes protection opt-in per feature — the same shape
that produced the 2026-08-09 incident in the first place, since a future feature that mails
members in bulk and forgets to build its own wall inherits nothing. The existing guard covering
only two named distribution lists is itself the signal that the abstraction is too narrow, not a
reason to keep bolting on parallel walls next to it. Gating on call *shape* (bulk vs.
transactional) rather than on address is also strictly safer than address-matching (today's
guard can be defeated by a fresh member row dev data doesn't yet know is "real") while staying
narrow enough not to break dev testing of every other feature's legitimate single-recipient sends
(password reset, a single minutes-email recipient). `email_queue` was designed as a delivery log
(free-text `to`, no member linkage) and matching "who was reminded, for which year" against it
would be fragile by construction — the badge query in Flow 3 needs a real domain record, not a
best-effort text match.

**Impact:** `src/lib/email.ts` gains `sendBulkMemberEmail()` as a second sanctioned entrypoint
alongside `sendEmail()` — any future "email many members at once" feature is expected to reach for
it rather than looping `sendEmail()` directly; a feature that hand-loops `sendEmail()` instead is a
visible, reviewable deviation from this precedent. New table `dues_reminders` + migration `0086`.
No new `FEATURES` key or permissions migration. Full ruling, including the server/client split and
the `/admin/dues/reminders` nested-page gating nuance (proxy admits at `dues.view`, page/route must
independently enforce `dues.manage`), is in the Phase 2 section of the work-log linked above.

---

## DECISION-084: Project/Activity Proposal form — new top-level module pair, one-key permission gate, two-table append-only decision history

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** The Project/Activity Proposal feature (`docs/work-log/2026-08-09-project-proposal-form.md`,
Phase 2) gets a new top-level lib module pair — `src/lib/proposals.ts` (pure helpers/validators) +
`src/lib/proposals-queries.ts` (DB-facing) — following the split DECISION-074 established for
minutes/documents, generalized to a third domain rather than folded into `ledger-*` or `minutes.ts`.
Member surface lives at `src/app/members/proposals/` (flat top-level directory, following the
`members/reimbursements/` / `members/financial-reports/` "any linked member, no `FEATURES` gate" shape,
not the `records/` hub shape — proposals is one feature, not a federation of two). Admin surface lives at
`src/app/(dashboard)/admin/proposals/`, gated by one new key, `FEATURES.PROPOSALS_REVIEW`
(`"proposals.review"`), bound to `admin` + `board_member` via a new idempotent migration (`0084_*`) —
one key covers both viewing submitted proposals and deciding them, matching `DOCUMENTS_MANAGE`'s
precedent (one role authors and adopts) rather than the Ledger's view/record/approve split, whose
separation-of-duties reasoning is money-specific and doesn't transfer to a once-a-month board vote.
No new npm dependency: the form is hand-rolled `useState` + `fetch`-to-route-handler, matching every
existing form including the closest analog (`reimbursement-form.tsx`); `react-hook-form` stays
installed-but-unused rather than adopted for this one feature (flagged separately for the 30-day
dependency review — remove it or adopt it project-wide on purpose, not implicitly via this feature).
Data model is two tables, not one: `proposals` (one row per proposal, mutable while
`status` is `Draft`/`Submitted`, denormalized current `status` column) + an append-only
`proposalDecisions` history table (one row per status transition, reusing the `documentVersions` shape:
`decidedByUserId` / `decidedAt` / `citingMinutesId`, nullable and backfillable).

**Rationale:** Reuses three precedents already proven in this codebase (module-pair split, any-linked-
member gating, `DOCUMENTS_MANAGE`-style single review key) instead of inventing new shapes. The two-table
decision history departs from a single mutable decision-column set specifically because `Deferred` is a
routine, repeatable transition (a board can defer the same proposal in consecutive months) — a mutable
column set would silently overwrite an earlier deferral's `decidedAt`/`decidedByUserId` the moment a later
decision is recorded, losing exactly the "who decided what, when" audit trail this club's governance
culture already expects elsewhere (`documentVersions`, permanently-retained minutes).

**Impact:** New tables `proposals` and `proposalDecisions` land in `schema.ts` first, then a matching
idempotent migration; new `FEATURES.PROPOSALS_REVIEW` key + role-binding migration; new
`ADMIN_NAVIGATION` entry (so `getAdminProtectionRules()` derives proxy protection per DECISION-082); the
admin page must still carry its own `auth()` + `hasFeature()` check per
`src/lib/admin-page-feature-gates.test.ts`. Two new top-level directories
(`src/app/members/proposals/`, `src/app/(dashboard)/admin/proposals/`); no new dependencies. Tech-lead
designs the detailed schema/API contract in Phase 3, including a tri-state (value + "not sure yet" flag)
shape for the money/date/headcount fields rather than overloading `NULL`.

---

## DECISION-083: Newsletter subscriber PII gets its own permission key, `subscriptions.view` — not a reuse of `contact.view` — closing the Phase 5 re-verification FAIL on `/admin/subscriptions`

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** New key `FEATURES.SUBSCRIPTIONS_VIEW = "subscriptions.view"` ("View the newsletter
subscriber list and export subscribers"), bound via `drizzle/migrations/0083_subscriptions_view_permission.sql`
to exactly the two roles that already held `contact.view` — `admin` and `board_member` — a like-for-like
swap, not a widening or narrowing of who can reach the subscriber list. `contact.view` is untouched
everywhere, including on `/admin/contact`. `ADMIN_NAVIGATION`'s "Newsletter" item (`src/lib/permissions.ts`)
now declares `requiredFeature: FEATURES.SUBSCRIPTIONS_VIEW` instead of `FEATURES.CONTACT_VIEW`;
`/admin/subscriptions/page.tsx` gates on the same key; `/api/admin/newsletter/export/route.ts` now checks
`hasAnyFeature([SUBSCRIPTIONS_VIEW, REPORTS_EXPORT])` instead of `REPORTS_EXPORT` alone (a second,
adjacent "wrong key" gap found while fixing the page — see Impact).

**Rationale:** The Phase 5 re-verification of docs/work-log/2026-08-09-governance-document-versioning.md's
DECISION-082 loop-back found `/admin/subscriptions` performing `auth()` only, no `hasFeature()` call at
all — a `contact.view`-only account could read every subscriber's name and email. The obvious first fix
was to gate on `contact.view`, matching the nav item's existing (pre-refactor) declaration and closing the
FAIL with a one-line change. That was rejected in favor of a dedicated key for a reason stronger than
taste: `contact.view` was seeded with the description "View contact form submissions" (migration 0007) —
a genuinely different dataset (people who filled out the contact form) than newsletter subscribers (people
who opted into the mailing list). Reusing it is the exact "wrong key, not missing key" pattern DECISION-082
itself already found and fixed once, for `/admin/members` vs `/admin/membership`. This was confirmed
empirically, not just argued: qa's own regression spec (`e2e/admin-subscriptions-page-gate.spec.ts`)
composes its fixture by granting `contact.view` to an otherwise-unprivileged role specifically to prove
the pre-fix vulnerability — which means a fix that gates on `contact.view` cannot make that spec pass,
since the fixture legitimately holds that key. Matching the nav's pre-existing key would have "fixed" the
FAIL on paper while leaving the exact account shape the regression test was built to catch still able to
see the page. The task brief explicitly reserved the "invent a new key" decision for a recommendation, not
a unilateral implementation — but a required, already-written regression test that only a dedicated key
can satisfy removes that ambiguity: this is what closing the FAIL actually requires, not a preference.

**Impact:** `src/lib/permissions.ts` (`FEATURES.SUBSCRIPTIONS_VIEW`, `FEATURE_DESCRIPTIONS` entry,
`FEATURE_CATEGORIES.SUBSCRIPTIONS`, `ADMIN_NAVIGATION`'s Newsletter item), new migration
`drizzle/migrations/0083_subscriptions_view_permission.sql` (run against dev via `pnpm db:migrate`,
confirmed via `psql`: `admin` and `board_member` both hold the new key, `contact.view` unchanged),
`src/app/(dashboard)/admin/subscriptions/page.tsx` (page-level gate added, using the new key),
`src/app/(dashboard)/admin/permissions/page.tsx` (separate, pre-existing missing-gate defect closed in
the same pass — `auth()` + `hasFeature(ADMIN_ROLES)` added, matching `/admin/roles`'s own pattern),
`src/app/api/admin/newsletter/export/route.ts` (an adjacent latent gap found while auditing this PII
surface: the export endpoint checked `REPORTS_EXPORT` alone — a generic, cross-cutting export permission
also used by `dues`/`ledger`/`members` exports — with no relationship to `contact.view` or the new
`subscriptions.view`; not live-exploitable today since only `admin`/`board_member` hold `reports.export`
and both already hold `subscriptions.view`, but a future role granted `reports.export` for an unrelated
report would have silently gained the ability to download the full subscriber PII list. Changed to
`hasAnyFeature([SUBSCRIPTIONS_VIEW, REPORTS_EXPORT])`, matching the OR-pattern `dues/export` and
`ledger/export` already use). New static regression test `src/lib/admin-page-feature-gates.test.ts`
(67 tests) asserting every top-level `/admin/*` area is declared in `ADMIN_NAVIGATION` and every such
page's `page.tsx` calls a permission-gate function, with a small documented allowlist (`sync-log`,
`release-notes`) for the two areas ADMIN_NAVIGATION itself designs to have no permission of their own —
confirmed non-vacuous by reverting the two page fixes and re-running (3 tests failed for the right
reason, restored, re-ran green). **Not fixed, flagged as a follow-up:** `/api/admin/members/export/route.ts`
has the identical standalone-`REPORTS_EXPORT` shape as the newsletter export route did — not
live-exploitable today for the same reason (`reports.export` currently implies `admin`/`board_member`
only), but out of this pass's scope (a members-data question, not a subscriptions one) and worth its own
look. See `docs/work-log/2026-08-09-governance-document-versioning.md`'s Phase 4 loop-back 2 for the full
22-area admin-page audit this decision closes out.

---

## DECISION-082: Admin proxy route-protection rules are derived from `ADMIN_NAVIGATION`, not hand-maintained in `src/proxy.ts` — ends the 5x-recurring "new admin area, missing proxy rule" bug class structurally

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** `src/proxy.ts`'s `protectionRules` array no longer hand-lists which feature(s) admit each admin sub-area. `getAdminProtectionRules()` (new, `src/lib/permissions.ts`) walks `ADMIN_NAVIGATION` itself, groups items by the top-level path segment under `/admin/` (e.g. "ledger", "minutes", "documents"), and unions each segment's items' `requiredFeature`(s) into one rule per segment. `proxy.ts` calls this function directly (`...getAdminProtectionRules()`) instead of maintaining a parallel list; the generic `ADMIN_DASHBOARD` catch-all and the `/members` rule are the only rules still hand-written, since neither derives from a nav item. Segment patterns are bounded (`^/admin/<segment>(?:/|$)`, not a bare prefix) so a segment name can never accidentally also match a longer sibling segment (e.g. "members" matching "membership").

**Rationale:** This is the fifth recorded instance of the same defect — an admin area ships gated on a permission narrower than `admin.dashboard`, but nobody remembers to also add a matching `protectionRules` entry, so the intended holder of that narrower permission is bounced to `/access-pending` by the generic catch-all before the page's own, correct `hasFeature()` check ever runs (budget-committee ×2, `/admin/ledger`, `/admin/minutes`, `/admin/documents` — see `docs/work-log/2026-08-05-admin-area-gating.md` and `docs/work-log/2026-08-09-governance-document-versioning.md`'s Phase 4 loop-back). The previously-raised objection to deriving one list from the other was real and specific: several existing rules need "any of several features admitting one area" (e.g. Ledger's eight nav items each requiring a different feature, all of which should admit `/admin/ledger*`) while `ADMIN_NAVIGATION` was assumed to model one feature per nav item. That objection dissolves on inspection — `AdminNavItem.requiredFeature` already supports `FeatureName | FeatureName[]` (used by Budgeting today), and grouping by top-level segment and unioning across every item in that segment reproduces the "any of several features" shape the hand-written Ledger rule needed without inventing a second mechanism. The one real gap found while verifying exact preservation: the hand-written `/admin/minutes` rule admitted `MINUTES_DELETE` in addition to `MINUTES_MANAGE`, but the Minutes nav item declared only `MINUTES_MANAGE` — closed by adding `MINUTES_DELETE` to that item's `requiredFeature` array (inert in practice, since only `admin` — who bypasses the proxy entirely — holds `minutes.delete`), rather than by inventing a separate override list, keeping `ADMIN_NAVIGATION` the actual single source of truth rather than "the source of truth plus a side list of exceptions."

**Impact:** `src/proxy.ts` no longer needs a manual edit when a new `ADMIN_NAVIGATION` item ships with a `requiredFeature` other than `ADMIN_DASHBOARD` — the derivation picks it up automatically, closing the specific failure mode behind all five prior incidents. Verified byte-for-byte preservation of the eight pre-existing hand-written rules (`members`, `users`, `roles`, `permissions`, `campaigns`, `groups`, `ledger`, `minutes`) via a pinned regression test (`src/lib/permissions.test.ts`, `getAdminProtectionRules` describe block) and the full e2e suite. As a side effect, eleven admin areas that had a nav entry with a narrower-than-`admin.dashboard` `requiredFeature` but no explicit proxy rule (`membership`, `dues`, `documents`, `events`, `announcements`, `testimonials`, `programs`, `subscriptions`, `contact`, `suggestions`, `security`) are now correctly proxy-admitted for their own feature-holders instead of silently requiring `admin.dashboard` — this is a genuine widening, but not a broadening of authority: every one of those pages already enforces its own `hasFeature()` check at the page level (audited in the Phase 4 loop-back work-log), so the proxy layer now simply stops rejecting legitimate holders before that check runs. **What this does NOT guarantee**, stated plainly rather than overclaimed: an admin page that is never added to `ADMIN_NAVIGATION` at all (not merely missing a proxy rule, but absent from the nav data itself) has no `requiredFeature` for this function to read and still falls to the `ADMIN_DASHBOARD` catch-all — a different, so-far-unobserved failure mode this change does not close.

---

## DECISION-081: Governance Documents — `documents.currentVersionId` ships with NO database-level FK constraint (app-enforced only), closing the circular-FK question DECISION-076 left open

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** `documents.currentVersionId` is a plain `uuid NULL` column with no `.references()` in
`schema.ts` and no `ALTER TABLE ... ADD CONSTRAINT` in the migration. `documentVersions.documentId →
documents.id` keeps its normal forward FK (no ordering problem there). Enforcement of "the pointer
always references a real, matching version" is entirely in `documents-queries.ts`, which is the only
code path that ever writes `currentVersionId` and always does so inside the same transaction as the
version row it points to.

**Rationale:** DECISION-076 (architect, Ruling 1) named two options for the `documents` ↔
`documentVersions` circular table-creation dependency and left the choice to database-admin at Phase
4: a real FK added via a guarded `ALTER TABLE` in a third migration statement, or no DB-level
constraint at all (DECISION-041 precedent). Deciding now, in Phase 3, rather than leaving it for
Phase 4 to rediscover: this project's build pipeline runs `pnpm db:migrate` (raw SQL) and then
`drizzle-kit push --force` on every deploy (CLAUDE.md, Common Commands). A constraint added by raw
SQL but never declared in `schema.ts` is exactly the shape of drift `push --force` can treat as
unmanaged and drop — turning a nominally idempotent migration into a constraint that silently
disappears on the deploy immediately after it's added, or reappears/vanishes depending on push
ordering. That risk is concrete and specific to this codebase's pipeline, not a generic caution, so
it's worth resolving before an implementer hits it as a surprise mid-build rather than as a design
choice.

**Impact:** `src/lib/db/schema.ts`'s `documents` table declares `currentVersionId` with no
`.references()` call; the migration is two plain `CREATE TABLE IF NOT EXISTS` statements with no
guarded `ALTER TABLE` step. `documents-queries.ts` is the sole writer of `currentVersionId` and must
keep every write to it inside the same transaction as the version insert/adopt it accompanies — this
is a code-review invariant for that file going forward, not just a one-time implementation note. See
`docs/work-log/2026-08-09-governance-document-versioning.md`, Phase 3, "Data Model."

---

## DECISION-080: Meeting Minutes — notetaker-of-record field: nullable member FK + write-time name snapshot, resolved server-side, never shown alongside `authorUserId` (further Phase 4 increment)

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** `minutes` gains `notetakerMemberId` (nullable, `ON DELETE SET NULL` to `members.id`) and
`notetakerNameSnapshot` (nullable `text`) — the notetaker *of record*, i.e. who took the minutes,
selectable via a member picker in the admin editor and shown on both the admin/member detail views and
the emailed version. This is explicitly **not** a replacement for `authorUserId` (data-entry
attribution — whoever created/is editing the row), which continues to be stamped from the session and,
per this decision, continues to be shown nowhere in the UI — confirmed via `grep` that it was never
displayed before this change either, so choosing not to surface it is a continuation of existing
practice, not a new omission.

Both new columns are **nullable**, deliberately unlike `minutesAttendance.memberNameSnapshot`'s old `NOT
NULL`: that `NOT NULL` was safe because an attendance *row* only ever existed once a member had been
picked (the row's existence implied a name). Here the notetaker is one optional field on a row that
always exists regardless of whether a notetaker was ever recorded — historical minutes entered later may
have no clear record of who took them, and forcing a value would fabricate data rather than capture
accountability. The FK/snapshot *pairing* itself, though, follows the shape the schema already got right
for the (now-removed) attendance design exactly: nullable member FK with `ON DELETE SET NULL` so a hard
member-delete degrades gracefully, paired with a name snapshot that is the sole display source of truth
and is **never** recomputed from, or invalidated by, the current roster. A notetaker who later resigns
still shows as the notetaker of that meeting, forever — only a hard member-delete nulls the FK, and even
then the name snapshot survives untouched.

The name snapshot is resolved **server-side**, not trusted from client-supplied text: the client submits
only `notetakerMemberId`; the route (`POST /api/admin/minutes`, `PATCH .../[id]` `{action:'update'}`)
calls a new `getMemberNameSnapshot(memberId)` in `minutes-queries.ts` — a plain `members` lookup — and
snapshots the current `"{firstName} {lastName}"` at that exact write. An id that doesn't resolve to an
existing member 400s before `createMinutes()`/`updateMinutesDraft()` is ever called, rather than writing
a row with a dangling/guessed name. This mirrors the removed `minutesAttendance` design's own
`snapshotMemberNames()` precedent (member FKs get canonical, server-resolved names; free-text fields like
motions' `moverName`/`seconderName` and action items' `ownerName` — which can legitimately name a
non-member guest — do not).

The picker (`getMinutesFormMemberOptions()` in `minutes-admin-form-data.ts`) lists **every** member,
active or not — deliberately unfiltered, unlike the active-only convention `link-member-form.tsx`'s
caller (`/admin/users`) uses — because editing or backfilling a historical minutes record must still be
able to name a notetaker no longer active; a currently-inactive member's option label is suffixed `"(no
longer active)"` so the picker stays legible about the live roster without hiding anyone. The form
defaults the picker to the signed-in user's own linked member id (`session.user.memberId`) **only** when
no notetaker has been recorded yet (a fresh create, or a still-unset draft) — an already-recorded
notetaker is never silently overridden by whoever next opens the record, and the picker is always freely
changeable regardless of the default, per the treasurer's own framing ("select who the notetaker is if
someone else is entering the notes online").

Display: a "Recorded by {name}" line (or "not recorded" when null) sits directly under the meeting date
in `MinutesDetail` (shared by the admin read-only view and `/members/records/[id]`) and directly under
the meeting date in the emailed HTML (`minutes-email-render.tsx`), ahead of the sender's optional note —
minutes conventionally name their recorder near the top of the record, not buried in the body. Not added
to the admin list table (`/admin/minutes`) — the brief asked for the detail view and the email, not the
summary list; a future increment can add it there if that need surfaces.

**Rationale:** The record's existing `authorUserId` answers "who did the data entry," not "who took the
notes" — the secretary may take notes on paper and someone else types them up later, or a substitute may
cover a meeting, so the two are frequently different people. Minutes conventionally name their recorder
as a governance fact, not a UI nicety, which is why this is a first-class column pair rather than free
text folded into `bodyMarkdown`. Nullable-both (rather than reusing attendance's `NOT NULL` snapshot
shape verbatim) is the correct read of "consider that historical minutes may be entered later with no
clear record of who took them" — an unrecorded notetaker is a real, expected state, not an error.
Server-side name resolution (rather than trusting client-submitted text, the way motions/action-items'
free-text names are trusted) is the correct read of "follow the pattern the schema already got right for
attendance" — attendance's one FK-to-roster field always got its display name from a live `members`
lookup at write time, never from client text, and that's the property worth preserving for a second
FK-to-roster field.

**Impact:** `src/lib/db/schema.ts` (`minutes.notetakerMemberId`/`notetakerNameSnapshot`, new
`ix_minutes_notetaker` index), `drizzle/migrations/0079_meeting_minutes.sql` (amended in place — see that
file's header for why amending rather than a follow-up migration is safe here, same reasoning
DECISION-079 already established: never committed to git, never shipped), `src/lib/minutes-queries.ts`
(`CreateMinutesInput`/`UpdateMinutesInput`/`MinutesDetail` gain the two fields; new
`getMemberNameSnapshot()`), both `/api/admin/minutes*` route files (server-side resolution + 400 on an
unresolvable id), `src/lib/minutes-admin-form-data.ts` (new `getMinutesFormMemberOptions()`),
`minutes-form.tsx` (picker UI + default-to-self logic), `minutes-editor-shell.tsx` and both
`/admin/minutes` pages (threading `memberOptions`/`currentMemberId`), `minutes-detail.tsx` and
`minutes-email-render.tsx` (display). Unit tests added in `minutes-queries.test.ts` (`getMemberNameSnapshot`),
a new `src/app/api/admin/minutes/route.test.ts` (POST-create notetaker resolution — this route had no
prior dedicated test file), `[id]/route.test.ts` (PATCH-update notetaker resolution, including the
"omitted key leaves it unchanged" contract), and `[id]/email/route.test.ts` (the rendered "Recorded by"
line). `pnpm exec tsc --noEmit` clean, `pnpm test` at 1263 (no regression from the 1251 baseline; +12 new
tests), `pnpm build:only` clean. Migration applied to the dev database only (`DATABASE_URL`, confirmed by
hostname distinct from `PROD_DATABASE_URL`) — production was never touched.

---

## DECISION-079: Meeting Minutes — attendance is a single headcount, not a per-member roster; `minutesAttendance` dropped entirely (Phase 4 loop-back, supersedes DECISION-078)

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** The treasurer clarified the actual requirement mid-implementation, after DECISION-078 had
already fixed a data-loss defect in the per-member design: *"I wanted a single count number for
attendance."* This is not a refinement of DECISION-078's merge contract — it eliminates the per-member
model the defect lived in. `minutesAttendance` (the child table: `memberId` FK, `memberNameSnapshot`,
`present`, the unique `(minutesId, memberId)` constraint, its two indexes) is **removed outright**, not
deprecated or soft-migrated. `minutes` gains one nullable `present_count integer` column instead — a
plain scalar alongside `title`/`bodyMarkdown`, set or left null on every create/update exactly like any
other content field.

Because `drizzle/migrations/0079_meeting_minutes.sql` had never been committed to git (confirmed via
`git ls-files`/`git log` — untracked at the time of this pivot) and therefore had never shipped to any
deployed database, it was **amended in place** rather than followed with a separate drop migration —
there is no production state to migrate away from; the amended file IS the first version anyone will
ever run. The one local dev database that had already applied the pre-pivot migration got a direct,
one-off `DROP TABLE minutes_attendance CASCADE` (dev-only, never production) so its schema matches the
amended migration exactly, plus a re-run of `pnpm db:migrate` to pick up the new
`ALTER TABLE minutes ADD COLUMN IF NOT EXISTS present_count integer` (idempotent, safe on any
environment regardless of which shape of `0079` it last ran).

Every consumer of the removed per-member shape was rewritten to the scalar, not patched around it:
`minutes-queries.ts` (`createMinutes`/`updateMinutesDraft` take `presentCount` instead of an
`attendance` array; `getMinutesDetail`/`listMinutesForAdmin`/`listMinutesForMembers` return
`presentCount` directly off the `minutes` row, no join; `searchMinutes` drops the
`minutesAttendance.memberNameSnapshot` search branch entirely — a number isn't a searchable name), both
`/api/admin/minutes*` routes (`parseAttendance()` replaced by `parsePresentCount()`, a non-negative-
integer-or-null validator), the admin editor (`AttendanceChecklist` and its roster-fetching
`getMinutesFormRoster()` deleted outright; `MinutesForm` gains one plain number input), the email
renderer (`minutesEmailMarkdownComponents` present/absent name lists replaced by one "Present: N" line),
and the member-facing `MinutesDetail` component (same simplification). DECISION-078's merge-vs-replace
contract question, and the data-loss defect it fixed, are moot with no child-row array left to lose
anything from — its regression test, `e2e/minutes-attendance-snapshot-survival.spec.ts`, was deleted
(not adapted) since it tests a concept that no longer exists.

**Rationale:** Building the exact contract the requester asked for beats repairing a more elaborate one
they didn't. The per-member design (attendance rows FK'd to `members`, a roster checklist UI, a
name-snapshot survival guarantee) was a reasonable-looking elaboration of "record who attended," but it
was never actually requested — DECISION-074's original brief described a "roster checklist" without the
treasurer ever having been asked "roster, or just a number?" Once asked directly, the answer was the
simpler shape, and it was still uncommitted, so the honest move was to replace it rather than carry
merge-semantics complexity (DECISION-078) forward in service of a data model nobody wanted. This also
resolves DECISION-078's own accepted last-write-wins concurrency gap for attendance specifically — a
single scalar column has no row-omission failure mode to begin with; ordinary last-write-wins on a
scalar field (already accepted for `title`/`bodyMarkdown`) is all that's left.

**Impact:** Schema: `src/lib/db/schema.ts` (`minutesAttendance` table removed; `minutes.presentCount`
added), `drizzle/migrations/0079_meeting_minutes.sql` (amended in place, not a new migration file).
Server: `src/lib/minutes-queries.ts`, `src/app/api/admin/minutes/route.ts`,
`src/app/api/admin/minutes/[id]/route.ts`, `src/components/admin/minutes/minutes-email-render.tsx`.
Client: `src/components/admin/minutes/minutes-form.tsx` (rewritten), `attendance-checklist.tsx`
(deleted), `minutes-editor-shell.tsx`, `src/lib/minutes-admin-form-data.ts` (`getMinutesFormRoster`
deleted), `src/components/minutes/minutes-detail.tsx`, both `/admin/minutes` pages. Tests:
`src/lib/minutes-queries.test.ts` (DECISION-078's merge-contract block removed; `searchMinutes` fixture
updated), `src/app/api/admin/minutes/[id]/email/route.test.ts` (fixture updated), and
`e2e/minutes-attendance-snapshot-survival.spec.ts` (deleted). No unrelated test coverage was lost —
`pnpm test` returns to the exact same 1246 count qa's Phase 5 report recorded as the pre-loop-back
baseline. A future quorum check (still deliberately not built, per the treasurer's standing decision) is
a direct, obvious consumer of `presentCount` against the by-laws' "majority of the members in good
standing" threshold for a regular meeting — noted, not built.

---

## DECISION-078: Meeting Minutes — attendance-update contract changed from whole-array-replace to merge-only (Phase 4 loop-back) — SUPERSEDED by DECISION-079

**Status:** Superseded by DECISION-079
**Date:** 2026-08-09

**Decision:** `PATCH /api/admin/minutes/[id]` `{action:'update'}`'s `attendance` array is no longer
delete-then-reinserted. `updateMinutesDraft()` now **upserts** each submitted `{memberId, present}`
entry by the existing `(minutesId, memberId)` unique constraint (`ON CONFLICT ... DO UPDATE`) and
**never deletes a `minutesAttendance` row through this action, under any circumstances.** An
attendance row that exists but isn't mentioned in a given payload is left completely untouched.
`motions`/`actionItems` are explicitly **not** included in this change — they keep the
delete-then-reinsert semantics DECISION-077/Phase 3 already specified; this loop-back is scoped to
attendance only, per the treasurer's own framing ("attendance should have nothing to do with members
records") and qa's Phase 5 finding, not a general re-litigation of the update contract.

Paired UI change: `AttendanceChecklist` now renders every attendance row already on the record whose
member is off the live active/prospective roster as an **editable** checkbox (defaulting to its
last-recorded `present` value), not a read-only informational line — the notetaker must deliberately
uncheck a former member to record them absent; simply saving an unrelated edit leaves their row
exactly as it was. A row whose `memberId` has gone `NULL` (the member was hard-deleted, not just
resigned) has no live id to upsert against and is shown as a plain, non-interactive line — it survives
automatically because nothing in the new contract ever deletes it.

**Rationale:** qa's Phase 5 finding (`docs/work-log/2026-08-08-meeting-minutes.md`) reproduced concrete
data loss: an ordinary `membershipStatus -> 'ended'` resignation, followed by any unrelated save,
silently destroyed the resigned member's attendance row and its `NOT NULL memberNameSnapshot` — even
though the schema (`memberId` nullable + `ON DELETE SET NULL`, paired with the snapshot column) was
explicitly built so the row survives. The Phase 3 API contract's "attendance... fully replace... when
present, delete-then-reinsert" was the actual defect: any client whose payload can only reflect the
*current* roster (which every realistic client must, since it's rendering a checkbox list) will
necessarily omit anyone no longer on that roster, and delete-then-reinsert treats that omission as "this
person's attendance is deleted" rather than "the client doesn't have an opinion about this row." Merge
semantics (upsert what's given, never delete what's omitted) makes the loss structurally impossible
rather than relying on every future client to remember to round-trip every former-member row it's shown.
This also strengthens the accepted "last write wins" concurrent-edit gap named in Phase 3's Edge Cases:
two notetakers saving concurrently can no longer cause one save to delete the other's freshly-added
attendance row for a member the first payload didn't happen to mention (whether because that member
just resigned, or was just added by the other editor) — only the shared `present` value of a row **both**
payloads mention can still race, which is the narrower, already-accepted gap.

**Impact:** `src/lib/minutes-queries.ts` (`updateMinutesDraft()` attendance handling — upsert loop, no
delete), `src/components/admin/minutes/attendance-checklist.tsx` (former-attendee rows become editable
checkboxes when `memberId` is non-null), `src/components/admin/minutes/minutes-form.tsx` (former-attendee
state merged into the submitted `attendance` payload), `src/app/api/admin/minutes/[id]/route.ts`
(doc-comment only — `parseAttendance()`'s shape validation is unchanged since the wire shape didn't
change, only what the server does with it). New unit test coverage in `minutes-queries.test.ts` asserts
`minutesAttendance` is never targeted by `tx.delete()` inside `updateMinutesDraft()`, closing the
coverage gap qa's Phase 5 report named explicitly ("a direct unit test... would have made the
whole-array-replace behavior obvious immediately"). No schema or migration change — the nullable
`memberId` / `ON DELETE SET NULL` / `NOT NULL memberNameSnapshot` shape was already correct; only the
application layer defeated it.

---

## DECISION-077: Meeting Minutes — Phase 3 implementation calls: `minutes.title` (nullable, disambiguation only) added beyond the architect's column list; motions' mover/seconder and action items' owner are free text, NOT `members` FKs (attendance stays the one FK-to-roster per DECISION-074 Ruling 3); `escapeIlikeTerm()` duplicated into `minutes.ts` rather than imported from `ledger.ts`; `MINUTES_KIND_EMAIL` values are `{address, requiresApproval}` objects, not bare strings, to encode the treasurer's send-gating rule in data; Word-paste HTML pre-clean is pure string transforms so it stays unit-testable without adding `jsdom`; member-facing route is `/members/records` ("Club Records" tile) while admin nav and the `src/lib/minutes*`/`src/components/minutes/` module names stay "minutes"; `minutesAttendance.memberId` is nullable `ON DELETE SET NULL` with a denormalized `memberNameSnapshot`; reopening approved minutes does not clear `approvedByUserId`/`approvedAt`; no unique constraint on `(kind, meetingDate)`

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** Phase 3 technical-design calls for `docs/work-log/2026-08-08-meeting-minutes.md`,
filling in the shape-level details DECISION-074/075 (architect) deliberately left to tech-lead ("exact
DDL is database-admin's call," "file location TBD by tech-lead").

1. **`minutes` gets one column beyond the architect's Ruling 3 list: `title text NULL`.** Two minutes
   records can legitimately share a `kind` and `meetingDate` (edge case: two sets of minutes for one
   meeting — no unique constraint prevents this, see #9 below), and search results need a human-scannable
   label. `title` is optional — the UI falls back to `"{kind} minutes — {meetingDate}"` when null. Not a
   structural change to anything the architect ruled on, additive only.
2. **Motions' mover/seconder and action items' owner are plain `text` columns, not FKs to `members`.**
   DECISION-074 Ruling 3 FK'd attendance to `members` for a specific, stated reason — Flow 2 describes it
   as "a roster checklist," an explicit member-picker UI concept. Motions/action items were never given
   that same treatment: Flow 2 describes them as free-form "(text, mover, seconder, result)" /
   "(text, owner, due date)" with no picker UI implied. Forcing a member-FK here would be over-structuring
   exactly the failure mode the brief warned about (item 2: "over-structuring makes the secretary's weekly
   job worse") — a mover or seconder is sometimes a guest, and typing a name is strictly lower-friction
   than cross-referencing the roster for a fact that, unlike attendance, this club has no stated intent to
   ever query by member identity. The client UI may typeahead-suggest against active member names for
   convenience; the stored value is always the text the notetaker ended up with. This also sidesteps the
   snapshot problem entirely for these three fields — there's no live FK to go stale when a member is
   later deleted, because there was never a FK to begin with.
3. **`escapeIlikeTerm()` is duplicated (not imported) into `minutes.ts`.** The existing implementation
   lives in `src/lib/ledger.ts:2238`, exported and otherwise reusable verbatim. Importing it into
   `minutes-queries.ts` would create a real `minutes → ledger` module dependency — exactly the coupling
   DECISION-074 Ruling 2 ruled out ("minutes shares no tables, no permission keys, and no audience
   boundary with the Ledger; prefixing it `ledger-*`... would misrepresent it as a Ledger sub-feature").
   The function is two lines of pure string-escaping with no ledger-specific meaning; duplicating it costs
   nothing and preserves the module-independence the architect was explicit about.
4. **`MINUTES_KIND_EMAIL` values are `{ address: string; requiresApproval: boolean }` objects, not bare
   address strings.** DECISION-075 ruled the map itself (partial, hardcoded, co-located with
   `MINUTES_KINDS`) but not this detail. The treasurer's later send-gating decision — "drafts MAY be
   emailed to `board@` at any status; `club@` receives minutes ONLY once approved" — is a per-recipient
   policy, not a per-`kind` string comparison, and hard-coding "if kind === 'general'" into the email route
   would silently stop being correct the day a second kind is ever mapped to `club@` or to some other
   whole-membership list. Encoding `requiresApproval` on the map entry itself keeps the policy declarative
   and co-located with the address it governs, matching DECISION-075's own stated reason for co-locating
   the map with `MINUTES_KINDS` in the first place (same cadence, same actor, same file).
5. **The Word-paste HTML pre-clean (un-faking `mso-list` pseudo-bullets, flagged as a real implementation
   gap by DECISION-074 Ruling 1) is written as pure string/regex transforms over the raw clipboard HTML
   string, run BEFORE handing the cleaned string to `turndown`— not as a `DOMParser`/DOM-walk pass.**
   This is a real constraint, not just a style preference: this project's Vitest config
   (`vitest.config.ts:7`) runs `environment: "node"`, and no `jsdom`/`happy-dom` dependency exists in
   `package.json` today. A DOM-walk implementation would only be testable by adding a new devDependency
   purely to unit-test one helper — a dependency question nobody has evaluated. Turndown's own DOM-consuming
   conversion is a mature, independently-tested library and does not need re-testing here; the
   project-authored pre-clean logic is exactly the part that does, and writing it as string transforms
   keeps that coverage inside the existing test setup at zero new dependency cost. `turndown` itself is
   still only ever invoked from the `"use client"` editor component, unchanged from Ruling 1.
6. **Member-facing route is `/members/records` (tile: "Club Records"); admin routes, `src/lib/minutes.ts`
   /`minutes-queries.ts`, and `src/components/minutes/`/`src/components/admin/minutes/` keep the "minutes"
   name.** The brief for this design ("the Minutes tile will later also hold governing documents — name it
   accordingly, but do not build that") only extends to the member-facing surface a member actually clicks
   — the admin sidebar entry, the module/file names, and the component directories the architect already
   ruled on (DECISION-074 Ruling 2) describe what the code IS today (minutes only), not what the tile will
   grow into. Renaming ruled module names to anticipate an unbuilt feature would be scope creep in the
   other direction. `/members/records` is a pure routing/label choice sitting on top of unchanged
   `minutes.ts`/`minutes-queries.ts` logic — when documents ship, the route gains a second section; nothing
   here needs to move.
7. **`minutesAttendance.memberId` is nullable, `ON DELETE SET NULL`, with a `memberNameSnapshot text NOT
   NULL` captured at attendance-row creation.** Minutes retention is permanent (Phase 1 research,
   DECISION-074's own citation of it), but member deletion is a real hard-delete
   (`src/app/api/admin/members/[id]/route.ts:233`, `db.delete(members)...`, not a soft-delete). A plain
   `NOT NULL` FK with `ON DELETE SET NULL` — the pattern already sitting uncorrected in
   `ledgerReimbursements.submittedByUserId` (schema.ts:1236) — would throw a not-null-violation the moment
   a member with attendance history is ever deleted, silently blocking a routine admin action. Making the
   column nullable and snapshotting the name at write time means a later member deletion degrades the row
   gracefully (the fact "Jane Doe — present" survives) rather than erroring or silently losing the record.
   Not fixing the pre-existing `ledgerReimbursements` inconsistency here — out of scope, flagged for the
   30-day code review.
8. **Reopening an approved minutes record does not clear `approvedByUserId`/`approvedAt`.** Mirrors
   `ledgerBudgetApprovals`' own stated design ("neither clears the other, so the most recent lock and most
   recent unlock are both visible at once," schema.ts:1016-1020) applied to a two-state instead of
   lock/unlock pair: reopening only flips `status` back to `'draft'`; a subsequent approve overwrites the
   trio with fresh values. This gives "previously approved MM/DD/YYYY, currently reopened for correction"
   as a free read from existing columns, no new history table needed.
9. **No unique constraint on `(kind, meetingDate)`.** Two sets of minutes for one meeting (edge case,
   item 9) must be representable — a split or a re-do is a real scenario for a volunteer secretary. The
   "next meeting" pointer and "most recent approved minutes" queries resolve the ambiguity at read time
   (prefer `status='approved'` over `'draft'`; break remaining ties by most recent `approvedAt`/`createdAt`)
   rather than the schema forbidding the situation from existing.

**Rationale:** Every call either fills a gap the architect explicitly deferred to tech-lead (exact child-
table DDL, the email components-map file location) or resolves a real ambiguity the Phase 1/2 documents
didn't reach (mover/seconder structure level, the `MINUTES_KIND_EMAIL` policy shape, the member-hard-delete
interaction with attendance). None of it reopens a treasurer decision, DECISION-074, or DECISION-075.

**Impact:** Full detail in the Phase 3 section of `docs/work-log/2026-08-08-meeting-minutes.md`. Schema:
`minutes` (+ `title`), `minutesAttendance`, `minutesMotions`, `minutesActionItems` in `schema.ts`, migration
`0079_meeting_minutes.sql` (next free number as of 2026-08-09; database-admin confirms at implementation
time per DECISION-074's own numbering caution). Permission migration via the `add-permission` skill,
likely `0080` (confirmed at implementation time). New files `src/lib/minutes.ts`, `src/lib/minutes-queries.ts`,
`src/components/rich-markdown-content.tsx` (promoted), `src/components/admin/minutes/*`,
`src/components/minutes/*`, `src/app/(dashboard)/admin/minutes/*`, `src/app/members/records/*`. No new
npm dependency beyond the already-approved `turndown`/`turndown-plugin-gfm` (DECISION-074 Ruling 1);
`jsdom` explicitly NOT added.

---

## DECISION-076: Governance Document Versioning — sibling `documents`/`documentVersions` tables (not merged with minutes), `currentVersionId` pointer updated transactionally, no `kind` column for a corpus of one; `diff` (jsdiff) approved as a third new dependency, server-only (the inverse boundary of `turndown`); new `src/lib/documents.ts`/`documents-queries.ts` sibling pair; diff computed server-side, no client bundle impact, no size concern at 642 lines; seed is a one-off `scripts/*.ts` script, never a migration; git transcription file kept as a frozen historical artifact; `documents.manage` bound to `notetaker`/`admin`, pending substantive versions gated to `documents.manage` holders; `visibility` column (not route placement) expresses public-vs-members

**Status:** Resolved
**Date:** 2026-08-09

**Decision:** Phase 2 architectural ruling for
`docs/work-log/2026-08-09-governance-document-versioning.md`, split out of
`docs/work-log/2026-08-08-meeting-minutes.md` on 2026-08-09 once governance-document versioning grew
into a comparably-sized second feature. DECISION-074 and DECISION-075 stand exactly as written for
minutes — nothing below touches them.

1. **Two tables, `documents` and `documentVersions`, confirmed sibling-not-merged.** Minutes' real
   structure (attendance, motions, action items, kind-based email routing) and documents' real
   structure (an immutable version chain, `changeType` branching, adoption/citation) share no columns
   worth merging — doing so would reproduce, one level up, the same "bag of mutually-exclusive nullable
   columns" anti-pattern DECISION-072 already rejected once for `ledgerLetterTemplates` vs.
   `ledgerSettings`. The two systems share the *adoption pattern* as vocabulary
   (`approvedByUserId`/`approvedAt`/nullable minutes FK on one side, `adoptedByUserId`/`adoptedAt`/
   nullable `citingMinutesId` on the other), never a shared table. `documents` carries no `kind` column
   — the current inventory is one document, and a taxonomy for a corpus of one is the same
   premature-generalization trap already declined elsewhere in this feature's own Phase 1. "Current" is
   `documents.currentVersionId`, a pointer updated transactionally on every editorial save and on every
   adoption — never a computed `MAX(versionNumber)` or derived "latest adopted" query — so what a member
   sees is a single indexed lookup with no ambiguous in-between state.
2. **`diff` (jsdiff) is approved** — this feature's third new-dependency question, evaluated against the
   same five criteria `turndown` was, not waved through on precedent. Hand-rolling a line-level diff is
   not credible here for the same reason `turndown` wasn't hand-rolled: a well-understood algorithm
   (Myers/LCS) with real, named failure modes (off-by-one backtracking, trailing-newline handling,
   Unicode) whose entire job is to be the artifact the board trusts to show "exactly what changed" in a
   governing document — a correctness-critical, already-solved problem, not a reimplementation-for-its-
   own-sake. **Unlike `turndown`, `diff` must run server-only** — it has no DOM dependency (unlike
   `turndown`'s `DOMParser` requirement), so the architectural choice is to keep it out of every client
   bundle entirely: computed in a Server Component or server module, the resulting diff passed to any
   client wrapper as already-computed, serializable props. `diff` may never be imported from a
   `"use client"` file — the mirror image of `turndown`'s client-only rule, for the same underlying
   reason (a narrow, deliberate import boundary per dependency, not an accident of habit).
3. **New sibling pair `src/lib/documents.ts` (pure) / `src/lib/documents-queries.ts` (DB)**, the exact
   shape DECISION-074 Ruling 2 already established for minutes, applied on documents' own terms — not
   merged into `minutes.ts`/`minutes-queries.ts`, not joining the `ledger-*` family. `documents.ts` holds
   the `changeType`/`visibility` DECISION-041-pattern consts/validators and the pure
   `diffDocumentVersions()` helper (unit-testable without a DOM, `vitest.config.ts` runs
   `environment: "node"`). Admin compositions live in `src/components/admin/documents/`; member-facing
   read-side pieces in `src/components/documents/`. **Rendering reuses the promoted
   `rich-markdown-content.tsx` (DECISION-074 Ruling 2), never `ReleaseNotesViewer`'s `rehype-raw`-enabled
   pipeline** — an explicit correction, since Round 1's original by-laws plan reasoned from a
   git-authored trust boundary that Round 2 knowingly overturned; once versions are typed/pasted through
   an admin form, the trust tier is minutes'/budget-notes', not release notes'.
4. **Diff renders server-side; no practical size problem at this scale.** The seeded document (642
   lines / ~16 pages) diffs in millisecond order — no pagination/virtualization needed for the diff view
   at this size. A version-history list plus a compare view (default: this version vs. the one it
   superseded, but any two versions selectable) covers "how a member reviews history," computed
   server-side per request.
5. **The seed is a one-off `scripts/*.ts` script, never a migration.** This is the exact bug class that
   has already bitten this project for real — the standing memory note on the Ledger's Quicken-export
   seed ("NEVER re-run import — delete-and-reinsert wipes post-seed edits") is the concrete precedent a
   migration-based seed would risk repeating, since a `WHERE NOT EXISTS` guard protects against
   re-insertion but not against a human later re-running an edited migration file against a database
   where versions 2+ already exist on top of version 1. The script self-guards (no-op if the target
   `slug` already exists) as defense-in-depth, but its primary safety property is structural: it is not
   wired into `drizzle/migrations/` or any deploy step, so it cannot be silently re-triggered by a
   routine `pnpm build`/`db:migrate`. `docs/club-constitution-and-bylaws.md` stays committed as a frozen
   historical artifact (the human-reviewed-against-the-scan provenance record) but is never read by the
   app again after the one-time script runs — the database is authoritative from that point forward.
6. **`documents.manage` bound to `notetaker` and `admin`, no `documents.delete`** — confirmed, same
   module-separation reasoning as `minutes.manage` (no shared tables, and, per this ruling, not even a
   shared read-audience boundary). **A pending, not-yet-adopted substantive version is visible only to
   `documents.manage` holders until adoption** — ruled in, not left open: a pending version is a proposed
   amendment, not yet the club's actual text, and showing it indistinguishably from the adopted current
   version risks a member citing text that was never voted in. This is a principled divergence from
   minutes' "drafts visible to any member immediately" call, not an inconsistency — a minutes draft
   describes something that already happened (an imperfectly-transcribed meeting); a pending document
   version describes something that hasn't happened yet (a vote). **Public-vs-members visibility (B-38)
   is a `documents.visibility text NOT NULL` column** (DECISION-041 pattern), not route placement as
   Round 1 first proposed — Round 1's route-based idea was reasoned for a single static git-authored
   page with one reading surface; documents now has multiple reading surfaces (current view, history,
   diff) per row and must "express public without a rewrite" per the brief, which a column satisfies
   with a one-row update and a route-placement encoding does not. A pending substantive version is never
   public regardless of the document's `visibility` — the `documents.manage`-only gate applies on top of,
   not instead of, the document's general visibility.

**Rationale:** Every ruling either directly extends an already-resolved pattern in this codebase
(DECISION-072's rejection of merged mutually-exclusive-column tables; DECISION-041's no-CHECK taxonomy
pattern, applied here to `changeType`/`visibility`; DECISION-074's sibling pure/DB module split and
promoted-renderer reuse; the standing Ledger-seed memory note's cautionary precedent) or makes an
explicit, honestly-reasoned call where Phase 1 had flagged genuine ambiguity (`diff`'s server-only
boundary as the inverse of `turndown`'s client-only one; ruling the pending-version visibility question
in rather than leaving it open; `visibility` as a column once the by-laws' reading surface multiplied
beyond Round 1's single-page premise). Nothing here reopens a treasurer decision or DECISION-074/075's
settled minutes design.

**Impact:** New tables `documents`, `documentVersions` in `src/lib/db/schema.ts` + one idempotent
migration (exact number TBD at Phase 4 implementation time; `0078` is the highest on disk today, and
this migration must be sequenced after the not-yet-implemented `minutes` table exists, since
`documentVersions.citingMinutesId` references `minutes.id`). New files `src/lib/documents.ts`,
`src/lib/documents-queries.ts`. New component directories `src/components/admin/documents/`,
`src/components/documents/`. New npm dependency: `diff` (server-only import boundary enforced,
mirroring `turndown`'s client-only one). New `FEATURES` key `documents.manage` (no `documents.delete`),
bound to `notetaker`/`admin` via the `add-permission` skill. No changes to `minutes`/`minutes-queries.ts`
or the `minutes.manage`/`minutes.delete` keys. Full detail: Phase 2 section of
`docs/work-log/2026-08-09-governance-document-versioning.md`.

---

## DECISION-075: Meeting Minutes — email distribution addendum (companion to DECISION-074): `renderToStaticMarkup()` over the existing renderer for Markdown→HTML, no second dependency; a dedicated inline-styled email components map, not the web renderer's; partial `kind`→address map with no default and no save-block for unmapped kinds; address map co-located with `MINUTES_KINDS`, not a settings table; mandatory draft-status banner in the email body; `sendEmail()` reused unmodified; `CLUB_GROUP_EMAIL` exported for reuse

**Status:** Resolved (send-gating for draft club-wide minutes to `club@` left open — flagged for the treasurer, not decided here)
**Date:** 2026-08-08

**Decision:** The treasurer added post-save email-distribution requirements to
`docs/work-log/2026-08-08-meeting-minutes.md` after Phase 2 closed and before Phase 3 began: a
post-save prompt offering to email the minutes, board-kind → `board@westervillelions.org`,
general/club-kind → `club@westervillelions.org`, an optional sender note, and the minutes rendered
inline as HTML (no attachment). This decision rules on the resulting structural questions, appended to
the Phase 2 review as an addendum rather than a rewrite.

1. **`renderToStaticMarkup()` (from `react-dom/server`) over the DECISION-074 promoted renderer
   generates the email HTML — no new dependency.** It reuses the already-approved parsing engine
   (`remark-gfm` + the Markdown→AST→React pipeline) with a second, email-specific `components` map, in
   a server-only module (never a `"use client"` file). A parallel server-side remark/rehype string
   pipeline would duplicate capability already in the stack and was rejected on dependency-evaluation
   criterion 1 (already solved by an existing dependency). This is the feature's second
   new-dependency question; unlike `turndown` (a genuine capability gap), this one resolves to "not
   warranted."
2. **The email path gets its own inline-styled components map, not the web renderer's Tailwind-classed
   one.** Confirmed by reading this app's existing transactional email HTML
   (`api/contact/route.ts`, `api/auth/forgot-password/route.ts`, `api/suggestions/route.ts`,
   `lib/members.ts`): all plain HTML with light inline `style=` attributes, no classes — the existing
   house convention for mail, chosen because mail clients strip class-based CSS. The new
   `minutesEmailMarkdownComponents` map follows that convention; the web renderer's component map is
   not reused as-is for email.
3. **A `kind` with no address mapping gets no email prompt** — not a default address (a future
   committee-only kind silently defaulting to the whole-membership `club@` would be a real
   governance/privacy mistake) and not a block on saving (would re-couple "add a kind" to "resolve an
   address," defeating DECISION-074's no-migration-to-add-a-kind ruling). `MINUTES_KIND_EMAIL` is a
   partial map; an unmapped kind is fully usable, just not emailable, until a real address is added.
4. **Address mapping is a hardcoded const co-located with `MINUTES_KINDS` in `src/lib/minutes.ts`, not
   a `ledgerSettings`-style singleton table.** It changes at the same cadence, for the same reason, by
   the same actor as `kind` itself. Explicitly identified as the same open question Phase 1 already
   raised for `kind` (open question 3: hardcoded array vs. self-service table) — if promoted later,
   promote both together, not as two separate follow-ups.
5. **Draft-status disclosure is a required content rule, not a permission rule: any minutes email sent
   while `status != 'approved'` must carry an unmissable "DRAFT — subject to approval" banner.** This
   follows mechanically from an already-treasurer-settled fact (approval happens at the next meeting)
   and doesn't block the board's normal draft-review-by-email workflow. **Left explicitly open, not
   decided:** whether an unapproved general/club-kind draft may be emailed to `club@` (the whole
   membership) at all, or only board-kind drafts to `board@` pre-approval — a governance-policy call
   in the same register as the treasurer's earlier board-minutes-readability reversal, his to make.
6. **`sendEmail()` (`src/lib/email.ts`) is reused unmodified.** A Google Group address is an ordinary
   recipient from Resend's point of view; no changes needed. Its existing failure path
   (`{success, error}` returned synchronously after in-request retries; `status: 'failed'` persisted to
   `email_queue` with retry only via the admin-triggered `POST /api/admin/email-queue/retry` — confirmed
   no cron/scheduled job exists in this project) is correctly out of scope to change. New requirement:
   the post-save send action must surface `sendEmail()`'s result directly to the notetaker at the
   moment of the attempt, not a generic "saved" toast that implies the email went out regardless — a
   UI-plan requirement for Phase 3.
7. **The two addresses are not symmetric.** `club@westervillelions.org` is `CLUB_GROUP_EMAIL` in
   `src/lib/google-groups.ts` — already auto-synced by this app to every active member.
   `board@westervillelions.org` appears nowhere in that file — an external, presumably
   manually-managed group outside this app's sync surface. Doesn't change the send mechanism, but
   `CLUB_GROUP_EMAIL` should be exported (currently module-private) and imported into the new
   `MINUTES_KIND_EMAIL` map rather than re-typed as a second literal.

**Rationale:** Every ruling either directly extends an already-resolved DECISION-074 call (the
`kind`/no-migration principle governing the address map's shape; the `pendingDeleteAt`-style
"reuse the pattern, not blindly the behavior" discipline applied here to "reuse the renderer, not
blindly its styling") or grounds a new call in this codebase's already-observed conventions (existing
plain-HTML transactional email style; `sendEmail()`'s existing queue/retry contract). The one item left
open is left open deliberately — it is a governance policy question, not a structural one, and this
review has already established the precedent (DECISION-074's own citation of the board-minutes-readability
reversal) that such calls belong to the treasurer, not the architect.

**Impact:** No new npm dependency (second dependency question this feature raised, resolved "no").
`src/lib/minutes.ts` gains `MINUTES_KIND_EMAIL` next to `MINUTES_KINDS`. New email-only components map
for the promoted Markdown renderer (file location TBD by tech-lead — likely co-located with the
renderer or the new minutes-email-sending module). `src/lib/google-groups.ts`'s `CLUB_GROUP_EMAIL`
changes from module-private to exported. `src/lib/email.ts` unchanged. One open question carried into
Phase 3 for the treasurer: may an unapproved draft of a club-wide (general) minutes record be emailed
to `club@` at all, or only board-kind drafts to `board@` pre-approval?

---

## DECISION-074: Meeting Minutes — `turndown` approved (client-only, single line-item); new `minutes.ts`/`minutes-queries.ts` sibling pair kept out of the `ledger-*` module family; shared Markdown renderer promoted (not cloned) out of `budget-notes-markdown.tsx`; Dues/Reimbursements/Impact/Financial-Reports routes preserved (navigation-only regroup); `meetingDate` is `date` not `timestamp`; attendance keys on `members`, not `users`; new `notetaker` role + `minutes.manage`/`minutes.delete` features

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** Phase 2 architectural ruling for `docs/work-log/2026-08-08-meeting-minutes.md`, closing
the six structural questions the Phase 1 doc (READY WITH NOTES, revised per treasurer feedback) left
open for the architect.

1. **`turndown` (+ `turndown-plugin-gfm`) is approved as a new dependency**, evaluated against the
   no-dependency alternative honestly rather than rubber-stamping the analyst's recommendation:
   hand-rolling Word-HTML-to-Markdown conversion means re-implementing, untested, exactly what
   Turndown already does well. It clears the dependency-evaluation criteria cleanly — not solved by
   anything in `package.json` (no HTML→Markdown capability exists there today), MIT-licensed,
   long-stable — and its defining property is that it **can only run client-side** (built on the
   browser's `DOMParser`), which is stricter than "nice to have": it is now a hard rule that
   `turndown`/`turndown-plugin-gfm` may only be imported from a `"use client"` file (the admin minutes
   paste-handler), never a route handler or server action. Bundle impact is contained to that one
   admin-only route chunk via Next's per-route code-splitting — the public-site/member-portal-read-side
   bundle is untouched. One implementation-level gap flagged for Phase 3's edge-cases list, not a
   dependency concern: Turndown alone doesn't specifically un-fake Word's `mso-list` pseudo-bullets;
   that needs a small Word-specific DOM pre-clean pass in code, not another dependency.
2. **Two new top-level sibling modules, `src/lib/minutes.ts` (pure) / `src/lib/minutes-queries.ts`
   (DB)** — generalizing the Ledger's pure/DB split to a new domain, but deliberately **not** joining
   the `ledger-*` module family (DECISION-049/062/065/069/072 lineage): minutes shares no tables, no
   permission keys, and no audience boundary with the Ledger, and prefixing it `ledger-*` would
   misrepresent it as a Ledger sub-feature. Search (`searchMinutes()`) stays inside
   `minutes-queries.ts` rather than pre-emptively splitting a `minutes-search-queries.ts` sibling —
   the lineage's *reasoning* (split when the parent gets oversized) doesn't yet apply to a module
   starting at zero lines. Search uses `ILIKE`, no full-text index — directly consistent with
   `ledger-search-queries.ts`'s own "sequential ILIKE scans are cheap at this club's data volume"
   ruling at comparable-or-larger record volume (minutes: ~30/year).
3. **The Markdown renderer is promoted out of `budget-notes-markdown.tsx` into a new neutral top-level
   component** (e.g. `src/components/rich-markdown-content.tsx`), not cloned. Cloning would create two
   near-identical ~90-line renderers with two places to fix a bug or extend the element set — already
   a live smell, since `markdown-content.tsx` and `budget-notes-markdown.tsx` are two overlapping
   renderers today (flagged for the next 30-day code review, not fixed here). The promoted component's
   two existing call sites (`budget-notes-editor.tsx`, `budget-print-worksheet.tsx`) get their imports
   updated; minutes imports the same component. `markdown-content.tsx` is left untouched — it has real,
   different callers (event descriptions) using its simpler element set, and conflating the two risks
   bleeding table/print styling into plain event prose. The "never `rehype-raw`" comment travels with
   the promoted file verbatim. Whether the promoted component still needs `"use client"` (the original
   has no hooks/state/handlers — may be inherited convention, not necessity) is left for Phase 3 to
   actually check rather than copy blindly.
4. **IA restructure is navigation-only — no route moves.** `/members/dues`, `/members/reimbursements`,
   `/members/impact`, and `/members/financial-reports` keep resolving exactly as they do today; "Profile
   absorbs Dues/Reimbursements" and "Club Finances absorbs Impact/Financial-Reports" are entry-point
   changes at `/members/page.tsx` only, both hubs fanning out to unchanged underlying pages — the same
   shape `ADMIN_NAVIGATION`'s "Treasury" group already establishes. This applies one consistent
   resolution to two structurally identical "hub absorbs sub-pages" moves (Phase 1 had already implied
   this for Club Finances but left Profile's wording more ambiguous about route fate). Avoids breaking
   bookmarks, emailed links, and browser history; a tabbed Profile UI must still resolve to the real
   underlying routes, not a route merge.
5. **Two data-model type calls, settled now rather than picked arbitrarily in Phase 3:** `minutes.meetingDate`
   is a `date` column, not `timestamp` — directly following DECISION-001's reasoning (occurrence-keyed
   data uses `date` to sidestep timezone ambiguity), explicitly **not** copying `eventRsvps.occurrenceDate`'s
   naive-timestamp pattern, which DECISION-001 itself already named as the known project bug. And
   `minutesAttendance.memberId` references `members`, not `users` — attendance is a notetaker-checked
   roster of known club members (per Phase 1's Flow 2), the same table Directory/Dues already key off
   of, unlike `eventRsvps.userId` which must support anonymous/any-signed-in-account RSVPs.
6. **No schema change to the three `boardMinute` free-text fields** (`ledgerTransactions.boardMinute`,
   `ledgerBudgetApprovals.boardMinute`, `ledgerReimbursements.boardMinute`) in this pass — concurring
   with the analyst's Out-of-Scope call. `minutes.id` being a standard stable `uuid` PK is already
   sufficient to keep a future nullable `boardMinutesId` FK a clean additive migration; nothing further
   needs to be shaped now.
7. **Permissions:** two new `FEATURES` keys, `minutes.manage` (create/edit any kind/status, approve,
   reopen) and `minutes.delete` (soft-delete/restore, admin-only), plus new role `notetaker`. Follows
   the `budget_committee`/DECISION-069 migration shape exactly — idempotent `INSERT ... WHERE NOT
   EXISTS` for the features, the role, and each `role_features` bind, with `admin` explicitly bound to
   both keys per that migration's own stated convention. No `minutes.view`/read gate — reading any
   minutes, any kind, any status, is intentionally ungated per the treasurer's explicit call, not
   reintroduced "for symmetry." `pendingDeleteAt` column shape is reused from `ledgerBudgets`; its
   purge-on-finalize *behavior* is explicitly not — minutes never auto-purges, matching nonprofit
   permanent-retention practice the analyst's Phase 1 research already established.

**Rationale:** Every ruling either reuses an already-established pattern in this codebase (DECISION-001's
date-column reasoning, DECISION-041's no-CHECK taxonomy pattern, DECISION-069's role-binding migration
shape, the Ledger's pure/DB module split, `ADMIN_NAVIGATION`'s hub-fan-out precedent) or makes an
explicit, honestly-reasoned call where no precedent existed (the `turndown` dependency gate; promote-
not-clone for the renderer; `members` not `users` for attendance). Nothing here re-litigates a treasurer
decision or a Phase 1 recommendation already backed by real research — the six items were genuinely
undecided structural questions, not disagreements.

**Impact:** New tables `minutes`, `minutesAttendance`, `minutesMotions`, `minutesActionItems` in
`schema.ts` + one idempotent migration (exact number TBD at Phase 4 — `0076` is reserved in-narrative
by the concurrently in-flight DECISION-072 work but not yet on disk, `0077` already exists). New files
`src/lib/minutes.ts`, `src/lib/minutes-queries.ts`. New component directories
`src/components/admin/minutes/`, `src/components/minutes/`. `src/components/admin/ledger/budget-notes-markdown.tsx`
relocated to a new top-level neutral name with two import-site updates. New npm dependency: `turndown`
+ `turndown-plugin-gfm` (client-only import boundary enforced). New `FEATURES` keys `minutes.manage`/
`minutes.delete`, new role `notetaker`, migration via the `add-permission` skill. `src/app/members/page.tsx`
tile grid changes from 8 tiles to 6; no existing member-portal routes are removed or moved.

---

## DECISION-073: Acknowledgment Letter Generation — Phase 3 implementation calls: added `ledgerAcknowledgments.quidProQuoDescription` column (Pub. 1771 requires a description of goods/services, not just FMV); regenerate allowed freely pre-`sentAt`, hard-refused post-`sentAt`; generate route writes directly (no separate preview endpoint) since pre-send regeneration already covers the review step; threshold guard stays solely at ack-creation time, not re-derived at generation time; new purpose-built `listGeneratableAcknowledgments()` read instead of extending `listPendingAcknowledgments()`; reuse `BudgetNotesMarkdown` for letter rendering instead of a new renderer

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** Phase 3 technical-design calls for
`docs/work-log/2026-08-08-acknowledgment-letter-generation.md`, filling in the content-level details
DECISION-072 (architect) deliberately left to tech-lead.

1. **New nullable column `ledger_acknowledgments.quid_pro_quo_description`** (migration
   `0078_ledger_ack_quid_pro_quo_description.sql` — `0077` is already claimed by the concurrently
   in-flight, unrelated `docs/work-log/2026-08-08-donor-multiple-emails.md`). Pub. 1771's
   quid-pro-quo disclosure requires a *description* of the goods/services provided, not just their
   fair-market value — `quidProQuoValueCents` alone (the only field that existed) can't name what a
   donor actually received (e.g. "a Rudolph Run 5K entry"), so the composed letter could only say
   "goods or services" generically. This wasn't named in DECISION-072's stated impact; flagged here
   explicitly as a scope addition rather than silently expanded. `AcknowledgeDialog` gets one new
   optional field to capture it; the composer falls back to the generic phrase when null (legacy
   rows), never blocking generation on its absence.
2. **Regenerate is allowed, freely, until `sentAt` is set; refused entirely after.** Reconciles Phase
   1's "preview then Save" flow with Phase 2's ruling that the generate route writes directly (no
   separate preview endpoint): since a not-yet-sent ack's `letter_text` can be safely overwritten any
   number of times, clicking "Generate" IS the review step — the treasurer edits the template or
   donor record and regenerates until it looks right, then marks it sent. After `sentAt` is set,
   generation hard-refuses (`skipped: "already sent"`) rather than silently overwriting the
   historical record of what was actually mailed — mirrors `amountCents`'s DECISION-026 immutability.
3. **The below-$250/$75 threshold guard is NOT re-checked at generation time.** It already lives at
   ack-*creation* time (`POST .../acknowledge` already requires `deriveAckType()` non-null unless a
   treasurer supplies `typeOverride`). Re-deriving and rejecting on mismatch at generation time would
   create a second decision point that could reject a legitimate manual override, directly against
   DECISION-072 §3's "exactly one place decides the ack type" invariant. Generation only enum-checks
   that `ack.type` is one of the two known values (corrupted-row defense, not a second threshold
   policy). The `ackNotRequired` category guard, by contrast, IS re-checked fresh at generation time
   (via a JOIN, not inherited from queue membership) — the two guards sit at different points
   deliberately, not inconsistently: one is a stable per-row fact set once at creation, the other can
   change after the ack row already exists (a category's flag can be toggled later).
4. **New `listGeneratableAcknowledgments()` in the new `ledger-acknowledgment-letter-queries.ts`
   module, not an extension of `listPendingAcknowledgments()`.** The existing pending-queue query
   (`ledger-queries.ts:4976`) doesn't select the fields this feature needs (`type`,
   `quidProQuoValueCents`, `quidProQuoDescription`) and is a live dependency of `AckQueue` today —
   extending it risks regressing that screen. A purpose-built read carries zero blast radius to the
   existing queue.
5. **Reuse `BudgetNotesMarkdown` (`src/components/admin/ledger/budget-notes-markdown.tsx`) to render
   composed letter text**, rather than writing a second Markdown-rendering component. It's already a
   generic, budget-agnostic renderer (react-markdown + remark-gfm, deliberately no raw-HTML
   passthrough) — this is a real second caller appearing, the exact trigger DECISION-065's
   generalize-on-second-need discipline calls for, not a case of building ahead of need. Only its doc
   comment needs a one-line update naming the second consumer; ux-developer's call whether a rename
   is also worth it.

**Rationale:** Each call above resolves a genuine tension left open by Phase 1/Phase 2 (preview-vs-
write-directly; how precise vs. how conservative to be about Pub. 1771's actual required content;
which existing query/component to extend vs. leave alone) using the same discipline already applied
elsewhere in this codebase — reuse over duplication, but only once a real second need exists, and
flag scope additions explicitly rather than quietly expanding them.

**Impact:** Second migration `0078_ledger_ack_quid_pro_quo_description.sql` alongside DECISION-072's
`0076_ledger_letter_templates.sql`. One new field on `AcknowledgeDialog`. No new rendering component
(reuses `BudgetNotesMarkdown`). Full detail: Phase 3 section of
`docs/work-log/2026-08-08-acknowledgment-letter-generation.md`.

---

## DECISION-072: Acknowledgment Letter Generation — new singleton `ledger_letter_templates` table with named editable slots only (required IRS block generated in code, unreachable from the template's writable surface); new `ledger-acknowledgment-letter-queries.ts` + pure `ledger-acknowledgment-letter.ts` sibling modules; one batch-capable generate route; print reuses the existing `print:hidden`/`break-before-page` pattern; template edits audited via the existing `ledger_audit_log` table with no schema change

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** Phase 2 architectural ruling for
`docs/work-log/2026-08-08-acknowledgment-letter-generation.md`, closing the seven structural
questions Phase 1/the treasurer's brief left open.

1. **New table `ledgerLetterTemplates` (`ledger_letter_templates`), singleton row**, following
   `ledgerSettings`' existing singleton pattern exactly (same seed idiom:
   `INSERT ... SELECT ... WHERE NOT EXISTS`, `drizzle/migrations/0044_ledger_books.sql:352-360`) —
   not a column on `ledgerSettings` (a bag of unrelated scalar knobs, wrong axis for structured
   content) and not a per-type or per-entity table (Treasurer Decision: one shell, ack-type-adaptive).
   Columns are named editable slots (`greeting`, `bodyText`, `closing`, `signatureName`,
   `signatureTitle`) plus `updatedByUserId`/`updatedAt`. No version-history table — `letter_text` on
   `ledger_acknowledgments` already snapshots the merged result per letter (DECISION-026 lineage);
   template version history is a distinct, unrequested feature, deferred until a real second need
   appears (same discipline DECISION-065 already applied to this exact audit table).
2. **Generated structure + editable text is modelled as named slots on the template plus a fixed
   skeleton in a pure composer function, `composeAcknowledgmentLetter()`** — not free text with
   required substrings. The template's five columns are the entire allowlist its edit endpoint
   accepts; there is no field anywhere the required statement (entity name, EIN, amount, date,
   no-goods-or-services / quid-pro-quo FMV statement) could be typed or deleted, because that text is
   never treasurer-authored — it's generated fresh from `ack.type`/`entity`/`ack` data by an unexported
   helper the template's write path cannot reach. This makes a legally deficient letter structurally
   unreachable, not merely validated, per the Carried-forward invariant.
3. **Two new sibling modules**, continuing the DECISION-049/061/062/065/069 lineage:
   `src/lib/ledger-acknowledgment-letter-queries.ts` (DB reads/writes — template CRUD +
   `generateAcknowledgmentLetters()`), kept out of the already-oversized `ledger-queries.ts`
   (5,182 lines) and out of the unrelated `ledger-category-queries.ts`; and
   `src/lib/ledger-acknowledgment-letter.ts` (pure, DB-independent, unit-testable without a DOM —
   `vitest.config.ts` runs `environment: "node"`), holding `composeAcknowledgmentLetter()`. The pure
   module imports `deriveAckType`'s already-derived `ack.type` rather than re-deriving it, keeping
   exactly one place in the codebase (`lib/ledger.ts`) that decides `written_ack_250` vs
   `quid_pro_quo_75`.
4. **One route, plural ids**: `POST /api/admin/ledger/acknowledgments/letters/generate`, body
   `{ ackIds: string[] }`. Mirrors `POST /api/admin/ledger/budgets/seed`'s existing precedent:
   deterministic pre-validation per row (donor linked, donor has an address, category still passes
   `listPendingAcknowledgments()`'s existing filter predicate — not a second exclusion list) classifies
   each id as `generated` or `skipped: <reason>` before any write; only passing rows are written, all
   inside one `db.transaction()`. Single-letter generation is the same endpoint called with a one-item
   array — no second implementation to drift out of sync with batch skip logic.
5. **No new print route.** Reuses the exact pattern already established in
   `admin/ledger/budgeting/page.tsx`: an interactive `print:hidden` region alongside an unconditionally
   mounted print-only component, toggled by the print stylesheet rather than React state. A new
   `AcknowledgmentLettersPrint` component renders one `<section>` per letter with `break-before-page`
   on every section after the first — the same Tailwind print utility `budget-print-worksheet.tsx:333`
   already uses. Covers both single-letter preview/print (a selection of one) and batch print (a
   selection of many) with one component.
6. **No new npm dependency.** No templating library (a handful of named-slot substitutions, not
   user-authored logic); no PDF library (locked precedent, reused verbatim).
7. **Invariants:** no new `FEATURES` key — generate/preview/deliver stays on `LEDGER_RECORD` (same
   gate as `AcknowledgeDialog`/`MarkSentDialog`); club-wide template edits are gated `LEDGER_MANAGE`,
   ruled in now rather than left open, since it's a direct application of the existing blast-radius
   bar `LEDGER_MANAGE` already sets for funds/categories/entities/settings, not a new judgment call.
   Template edits are audited through the **existing** `ledger_audit_log` table with **no schema
   change** — its nullable `targetCategoryId` is left `null` (nothing to point at; there's one
   template row) and its generic `before`/`after`/`details` columns already hold arbitrary JSON diffs,
   exactly the shape DECISION-065's own comment anticipated a future non-category caller would use.
   New idempotent migration `0076_ledger_letter_templates.sql`, no SQL-level ordering dependency on
   `0075_ledger_category_ack_not_required.sql` (different table); the deploy-timing dependency between
   the two (0075 must have actually run in production before this feature ships, per the treasurer's
   carried-forward sequencing note) is flagged as a pre-push/qa checklist item for this feature, not a
   migration-ordering concern.

**Rationale:** Every ruling reuses an already-established pattern in this codebase (singleton-
settings shape, sibling-module split, `print:hidden`/`break-before-page` print convention, the
generalized `ledger_audit_log` table, `budgets/seed`'s pre-validate-then-transact batch shape) rather
than inventing a new one. The one genuinely new design decision — modelling the compliance boundary as
named slots a pure composer function assembles, instead of free text with required substrings — is the
Phase 1 recommendation made concrete at the schema/function-signature level, which is what makes an
edit that produces a legally deficient letter a non-existent code path rather than a validation
someone could get wrong.

**Impact:** New table `ledgerLetterTemplates` in `schema.ts` + `drizzle/migrations/0076_ledger_letter_templates.sql`.
New files `src/lib/ledger-acknowledgment-letter-queries.ts`, `src/lib/ledger-acknowledgment-letter.ts`.
New route `src/app/api/admin/ledger/acknowledgments/letters/generate/route.ts` (+ a template CRUD
route). New components under `src/components/admin/ledger/` (template editor, generate dialog,
`AcknowledgmentLettersPrint`). No new `FEATURES` key (existing `LEDGER_RECORD`/`LEDGER_MANAGE` reused).
No new npm dependency. Full detail: Phase 2 section of
`docs/work-log/2026-08-08-acknowledgment-letter-generation.md`.

---

## DECISION-071: Ack Not Required category flag — UI-gated, not server-blocked; not exposed at category creation

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** `ledger_categories.ack_not_required` (docs/work-log/2026-08-08-ack-not-required-flag.md) has no
server-side restriction on which category it can be set on — the PATCH route accepts it on any category, income or
expense, either entity. The admin UI (`CategoryFlagsDialog`) only *offers* the checkbox for an income category on a
donations-deductible entity (Foundation today), because that's the only combination `listPendingAcknowledgments()`
(`ledger-queries.ts`) ever checks the flag against. Also not added to `CategoryCreateDialog` (unlike `countsAsGiving`,
which that dialog does expose at creation time).

**Rationale:** Setting the flag on an expense category or a non-deductible entity's category is inert, not harmful —
`listPendingAcknowledgments()`'s own WHERE clause already scopes to `donationsDeductible = true AND flow = 'income'`
before the flag is ever consulted, so a stray `true` elsewhere can never suppress an acknowledgment that would
otherwise fire. Adding a server-side block would duplicate that scoping logic in two places for a category that
can't do anything wrong. Skipping category-creation exposure: this flag names five specific, already-existing,
recurring categories (race-entry fees, event receipts, pooled fundraiser deposits, grants, an internal transfer) —
a genuinely rare exception, not a routine creation-time decision the way giving-vs-overhead (`countsAsGiving`) is.

**Impact:** `CategoryFlagsDialog` conditionally renders the checkbox on `category.flow === "income" &&
entityDonationsDeductible`; `EntityCategoryData.donationsDeductible` (new field) carries that down from the Server
Component page. `CategoryUpdatePatch.ackNotRequired` and the PATCH route's validation are otherwise symmetric with
`countsAsGiving`'s handling, minus the `ConfirmDialog`/dollar-impact step — the flag has no public-facing or
retroactive-dollar-total effect (it only changes what's queued in the internal Acknowledgments list), so it saves
plainly alongside `form990Line`.

---

## DECISION-070: Budget Context on Transaction Entry — Phase 3 implementation calls: `resolveDisplayBudgetCents` reused for the null-vs-zero budget convention, FY-switch handled by comparing payload FY to derived FY (not a loading boolean), amber-only over-budget styling reused from `budget-overview-table.tsx`'s `StatCell`, reimbursement dialog confirmed out of scope

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** Phase 3 technical design for `docs/work-log/2026-08-08-budget-context-on-transaction-entry.md`, executing
DECISION-069's rulings. Five implementation-level calls, each within DECISION-069's architecture rather than reopening it:

1. **Null-vs-zero budget convention:** `getBudgetContext()` applies `resolveDisplayBudgetCents()` (`lib/ledger.ts:2077`)
   to every category row, exactly as `getFundReport()` already does — a starred/noted `$0` annotation-only row reads as
   `budgetCents: null` ("no budget set"), not a fabricated `$0`. Reuses the existing convention Phase 2 flagged rather
   than inventing a second null-vs-zero rule for this one payload.
2. **FY-boundary refetch race:** the panel doesn't gate its Loading state on a `fetchInFlight` boolean (which can lag
   one render behind a fast prop change). It compares the fetched payload's own `fiscalYear` field to the current
   `derivedFiscalYear` prop and renders Loading whenever they disagree, plus discards any response whose requested FY
   no longer matches `derivedFiscalYear` at resolution time. This is the concrete fix for Phase 1's single
   highest-consequence risk (Flow 3, back-dating across a FY boundary) — a boolean flag alone doesn't cover the
   out-of-order-response race a slow-then-fast pair of fetches can produce.
3. **Over-budget styling:** reuses the existing `text-amber-700` "warn" treatment `budget-overview-table.tsx`'s
   `StatCell` (line 139) already uses for a negative `Net` figure, rather than introducing a new color. Applied only to
   the expense framing — explicitly never applied when income exceeds its expected figure, since exceeding an income
   budget is good news (treasurer decision #4), not a risk signal.
4. **No shared FY-parse helper extracted.** The 4-line `getFiscalYear(new Date(txnDate + "T00:00:00"))` parse is now
   duplicated a third time (`transaction-form.tsx`, `budget-line-picker.tsx`, `budget-context-panel.tsx`). Left
   un-extracted deliberately — it was already duplicated twice without complaint, and a third inline copy is more
   honest than a one-line-saving abstraction three call sites deep. Revisit only if a fourth call site appears.
5. **Reimbursement mark-paid dialog (`pay-reimbursement-dialog.tsx`) confirmed OUT OF SCOPE** for this increment, per
   Phase 1's own recommendation, not overridden by the treasurer's 2026-08-08 decisions. `BudgetContextPanel`'s prop
   shape is generic enough to wire in later as a small follow-up (the reimbursement dialog's `amount` is currently a
   fixed, non-editable string, so the projected-figure UX needs a small adjustment there first).

**Rationale:** Each call reuses an existing pattern already proven in this exact codebase (the annotation-only budget
convention, the `StatCell` warn color, the effect-dependency-vs-payload-comparison staleness guard style already implicit
in other fetch-effect components) rather than inventing a new one, keeping this feature's failure modes — and its visual
language — consistent with the rest of The Ledger.

**Impact:** No new files beyond what DECISION-069 already named. Full contract, panel states, and named unit tests are in
`docs/work-log/2026-08-08-budget-context-on-transaction-entry.md`'s Phase 3 section. Implementer split: api-developer
(query module + route) → ux-developer (panel + form integration).

---

## DECISION-069: Budget Context on Transaction Entry — new `ledger-budget-context-queries.ts` sibling module; fetch scoped to `(fundId, derived fiscal year)` via a client-fetched route handler, not per-category-selection and not whole-entity-across-all-FYs; posted/pending both returned as separate labeled fields, never a silent toggle

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** Phase 2 architectural ruling for `docs/work-log/2026-08-08-budget-context-on-transaction-entry.md`, closing the five structural questions Phase 1 left open.

1. **Fetch strategy: neither of the two extremes Phase 1 flagged.** Not "preload the whole entity across every fiscal year it has ever budgeted" (that's `getBudgetLineOptions()`'s existing shape for static line *metadata*, but actuals are live data that changes on every posted/pending transaction — preloading every historical FY multiplies cost for years the treasurer isn't entering against). Not "fetch per category/line selection" either — Phase 1 confirmed zero precedent for that anywhere in this form. The right grain is **`(fundId, fiscalYear-derived-from-txnDate)`**: one request returns every category's and every budget line's budgeted/used figures for that one fund+FY slice, and the category/budget-line pickers keep doing what they already do — filtering a preloaded set client-side with no further round trip. A `useEffect` in the new panel component depends on `[fundId, derivedFiscalYear]` (the *derived* FY, not raw `txnDate` — so editing the day-of-month within the same fiscal year never refetches), matching the dependency shape `transaction-form.tsx`'s existing `budgetLineId` auto-clear effect (line 284) already uses for the same date-crosses-FY-boundary case. This also answers Flow 4 (edit mode): the effect fires on mount using `initialValues`' already-set `fundId`/`txnDate`, same as every other effect in this file.
2. **New sibling module, `src/lib/ledger-budget-context-queries.ts`**, not an extension of `getFundReport()` and not a new call site inside `ledger-queries.ts` (already the largest file in `src/lib`). Mirrors the precedent `financial-report-queries.ts` (DECISION-049), `ledger-search-queries.ts` (DECISION-062), and `ledger-category-queries.ts` (DECISION-065) all set: a distinct, narrower read surface composing the existing pure-arithmetic engine in `lib/ledger.ts`, not a rework of `getFundReport()`. `getFundReport()` is not reused directly as the data source because it computes several things this feature doesn't need (fund-wide rollforward, an extra categories query, the full posted-only cause-actuals pool) and is missing the one thing this feature does need (a per-category/per-line *pending* breakdown — `getFundReport()` only ever surfaces `pendingExpenseCents` as a single fund-wide total, never broken out by category). The new module owns exactly one exported query, scoped to `(fundId, fiscalYear)`, returning budgeted/posted/pending figures per category and per budget line in that slice.
3. **Reuse `lib/ledger.ts`'s existing pure helpers rather than a fourth implementation of budget-vs-actual arithmetic.** The new query imports and reuses `resolveCauseLineActual`, `causeLineReferenceKey`, `isEligibleForFuzzyCauseMatch`, and `buildCauseActualsByKey` for cause-line-grain actuals — becoming a third consumer of `resolveCauseLineActual` alongside `getFundReport()` and `computeOneMonthCashActuals()`, exactly the pattern its own doc comment anticipates ("Called once per cause line by every consumer"). The category-grain budgeted/remaining figure reuses `budgetVariance()` unchanged. `lib/ledger.ts` has no DB import and is already client-safe (confirmed: only imports `getFiscalYear` from `fiscal-year.ts`), so the same `budgetVariance()` call is reused again, client-side, for the "projected after this transaction" figure — one function computing that arithmetic everywhere it's computed, not a client-side reimplementation. This is the concrete mechanism that keeps this feature's numbers from drifting out of agreement with the fiscal report and the admin fund report: the *posted* half of this feature's figure and `getFundReport()`'s figure are required to share the identical `status === 'posted'` predicate and the identical grouping/resolution helpers, not just "an equivalent computation."
4. **Posted vs. pending is expressed as two separate, explicitly labeled fields on every returned row — not a boolean `opts` toggle and not two call sites.** The new query always computes and returns both `postedCents` and `pendingCents` per category/line (this feature is the only consumer today; there's no second call site to diverge from). A labeled dual-figure return is self-documenting at the type level — a future posted-only caller reads `postedCents` and ignores `pendingCents` without needing to know a flag existed — and it directly satisfies the treasurer's requirement that the UI label what it counts, since the component has both numbers in hand rather than one pre-collapsed sum.
5. **Server/client split:** a new `GET /api/admin/ledger/budget-context` route handler (Node runtime, `auth()` + `hasFeature(BUDGET_VIEW) || hasFeature(LEDGER_MANAGE)`, per the treasurer's explicit gate) calls the new query and returns JSON. A new client component, `src/components/admin/ledger/budget-context-panel.tsx` (`'use client'`), owns its own fetch effect keyed on `[fundId, derivedFiscalYear]`, receives `categoryId`/`budgetLineId`/`flow`/`amount` as props from `transaction-form.tsx`, and does the "current vs. projected" and received-vs-expected arithmetic locally against the fetched baseline — pure client computation, no additional fetch per keystroke. This is the first client-side `fetch()` inside `transaction-form.tsx` itself, but not a new pattern for this *directory* — `category-merge-dialog.tsx`, `budget-cause-editor.tsx`, and several other client components under `src/components/admin/ledger/` already fetch their own route handlers on demand; this feature follows that existing convention rather than inventing a new one. `TransactionFormDialog`/`TransactionForm`'s existing preloaded-props pattern for `categories`/`budgetLines` is untouched — this is additive, not a replacement.
6. **No new dependency.** Confirmed against the dependency-evaluation criteria: this is arithmetic on data already in Postgres via Drizzle, rendered with existing Tailwind/shadcn primitives. Follows the strong prior stated in the brief.

**Rationale:** Every ruling favors the shape that keeps exactly one code path per concern (one query module for this grain, one shared arithmetic library reused three-plus times, one labeled response shape for posted/pending) over a shape that would require either a heavier whole-entity fetch, a second independent arithmetic implementation, or a hidden mode flag — consistent with the DECISION-049/061/062/065 lineage this feature explicitly continues.

**Impact:** New file `src/lib/ledger-budget-context-queries.ts` (query + types). New file `src/app/api/admin/ledger/budget-context/route.ts`. New file `src/components/admin/ledger/budget-context-panel.tsx`. Modified: `src/components/admin/ledger/transaction-form.tsx` (renders the new panel, passes props, first client-fetch in this file). No schema changes, no new `FEATURES` key (existing `BUDGET_VIEW`/`LEDGER_MANAGE` reused per the treasurer's explicit gating call). Full component wiring and the API contract are Phase 3's to lock.

---

## DECISION-068: Ledger Category Management — merge now ALSO refuses the whole operation when any affected fiscal year is EARLIER than the current fiscal year, regardless of lock status; the lock-based guard from DECISION-067 was necessary but not sufficient

**Status:** Resolved
**Date:** 2026-08-08

**Decision:** DECISION-067's whole-merge, lock-based refusal is a correct implementation of
what it says, but the Phase 6 re-check (`docs/work-log/2026-08-07-ledger-category-management.md`,
"Phase 6 Re-Check (loop-back)") found it doesn't actually restore the boundary it was written to
restore. Tracing the real `Awards` → `Member recognition` merge concretely against the live dev
DB: `Awards` carries exactly one budget row, FY2025, and **no fiscal year has ever actually been
locked** for either entity — every `ledger_budget_approvals` row on record is a QA e2e artifact,
all `unlocked`, and Club FY2025 has no approval row at all. Because DECISION-067's guard triggers
only on `status = 'locked'`, that merge would proceed today, silently re-pointing FY2025's
approved budget row — exactly what `scripts/merge-club-budget-categories.ts`'s own header comment
refused to do ("would falsify the historical record") and exactly what DECISION-067 was written to
prevent. The guard is a correct reading of DECISION-067's literal text; it does not restore the
precedent script's actual boundary, which was **fiscal-year scope**, not lock status.

New rule, effective now, checked in `mergeCategories()` **before** the existing locked-year check
(both checks remain; this one runs first because it doesn't depend on anyone having remembered to
lock a closed year — in practice, nobody ever has): **merge refuses the whole operation, naming
the prior fiscal year(s), whenever ANY fiscal year it would re-point is earlier than the current
fiscal year** — derived from the existing `currentFiscalYear(new Date())` helper in
`src/lib/fiscal-year.ts` (never hardcoded). This is a whole-merge refusal, same discipline as
DECISION-067's lock-based one: not a partial merge that quietly skips the prior year and proceeds
for the rest. The treasurer's own framing: a merge moves a budgeted *amount*, and a prior fiscal
year's budget is already closed — the club shouldn't quietly restate it, and that correctness
shouldn't depend on locking discipline nobody has practised.

One concrete, known, and *intended* consequence: `Awards` now has only its FY2025 row left (its
FY2026 row was already merged by an earlier script), so merging `Awards` → `Member recognition`
through the UI is now refused outright — there is nothing left in `Awards` to merge in the current
fiscal year. The merge dialog (`category-merge-dialog.tsx`) and the refusal message itself say so
plainly (distinct wording from the locked-year refusal, since the reasons differ), so a treasurer
reads this as "nothing to do here, and the old row is safe as approved" rather than a bug.

**Rationale:** A guard that depends on a manual, easy-to-skip action (locking a fiscal year) that
has never actually been performed in this database's real history is not a safety guarantee, it's
a policy statement that happens to have zero live enforcement. The treasurer's actual intent — do
not quietly restate a budget the club has already closed out — is better and more simply
guaranteed by comparing the fiscal year directly to the one everyone already treats as "current"
(the same `currentFiscalYear()` helper every other Ledger surface uses), independent of whether
anyone remembered to run Approve & Lock for that year. Keeping the lock-based check alongside this
one (rather than replacing it) still matters: a future or current-year budget row can be locked for
reasons unrelated to being prior (e.g. a current-year approval the board has already signed off
on), and that case is still correctly blocked by DECISION-067's check.

**Impact:** `src/lib/ledger-category-queries.ts` (`mergeCategories()` gains a new refusal step,
inserted immediately after the both-sides-budget-collision check and before the existing
locked-year check — filters the computed `plan[]` for any `fiscalYear < currentFY` and refuses the
whole call, for both `confirm:false` and `confirm:true`, naming every prior year with correct
singular/plural grammar; module and function doc comments updated). `src/app/api/admin/ledger/categories/merge/route.ts`
(doc comment gains the new refusal step, renumbering the locked-year step from 8 to 9).
`src/lib/ledger-category-ui.ts` (new pure helper `isPriorFiscalYearMergeRefusal()`, unit-tested in
`ledger-category-ui.test.ts`). `src/components/admin/ledger/category-merge-dialog.tsx` (top doc
comment, `Dialog.Description` copy, and a non-alarming presentation for this specific refusal —
"Nothing to merge in the current fiscal year" — instead of the generic red failure treatment).
Unit tests added to `src/lib/ledger-category-queries.test.ts` (new prior-fiscal-year tests; the
three existing locked-year tests and the plan/apply-agreement test had their fixture fiscal years
moved off prior years — FY2024/2025 → FY2027/2028 for the locked-year tests, FY2024/2026 →
FY2026/2027 for the plan/apply test — so each test continues to isolate the specific condition its
name says it tests, now that a fiscal year can trigger either refusal independently). `e2e/ledger-category-management.spec.ts`
extended with a real-data test using `Contingency` (Foundation, 0 transactions, real FY2025 budget
row) merging toward `Disaster relief` (same scope, zero budget rows) — confirms the refusal fires
against real prior-year data with no fiscal year locked, matching the Phase 6 re-check's own
finding. **DECISION-067's Status line and item 2 below are corrected in place, struck through, not
deleted** — see that entry.

---

## DECISION-067: Ledger Category Management — merge now REFUSES the whole operation when any affected fiscal year is locked; corrects DECISION-066 item 3's inaccurate "matches both precedent scripts exactly" claim

**Status:** Resolved; item 2's closing claim corrected in place by DECISION-068 (2026-08-08) — the
lock-based guard below is necessary but was found NOT sufficient on its own (no fiscal year has
ever actually been locked in this database), so merge now ALSO refuses on fiscal-year scope,
independent of lock status. See DECISION-068 for the full correction; struck-through text below is
kept, not deleted.
**Date:** 2026-08-07

**Decision:** Two things, logged together because the second corrects the first:

1. **DECISION-066 item 3 was wrong and is corrected here, not silently edited.** It claimed the
   shipped merge behavior — re-pointing a locked prior fiscal year's budget row, disclosed via a
   `locked: true` chip but never blocked — "matches both precedent scripts exactly." It does not.
   `scripts/merge-club-budget-categories.ts` is hardcoded to a single `FY = 2026` throughout —
   every query and every `UPDATE` is scoped `WHERE fiscal_year = ${FY}` — and its own header
   comment states FY2025's `Awards`/`Supplies` rows were "DELIBERATELY NOT TOUCHED... rewriting an
   approved prior-year budget to match this year's naming would falsify the historical record."
   The shipped `mergeCategories()` (as of Phase 4/DECISION-066) fetched and re-pointed budget rows
   for every fiscal year the source category had ever touched, locked or not — a broader,
   materially different operation than the script it was supposed to match. This was caught by
   the analyst's Phase 6 shipped-vs-intent review (`docs/work-log/2026-08-07-ledger-category-management.md`)
   and confirmed by the treasurer before this feature shipped.
2. **New rule, effective now: merge REFUSES the entire operation, naming which fiscal year(s) are
   locked and why, if ANY fiscal year it would re-point is locked** — for both the `confirm:false`
   plan and the `confirm:true` apply (one code path, so they can never diverge). This is a
   **whole-merge refusal, not a partial merge that skips the locked year(s) and proceeds for the
   rest** — a partial merge would leave one category's history split across two names with no
   obvious record of why, which is harder to reason about later than simply refusing and asking
   the treasurer to unlock the year (or use a separate, more explicit path) first. The distinction
   that drives this, in the treasurer's own words: a category *name* is a label, not a figure —
   relabeling a locked year (rename) is fine. A *merge* moves a budgeted *amount* between
   categories in a year the board approved and locked — a different kind of change, and ~~the one
   place merge now hard-blocks on a lock beyond the current fiscal year.~~ **Corrected by
   DECISION-068 (2026-08-08):** this was true of the code as shipped, but the Phase 6 re-check
   found this guard alone was vacuous in practice — no fiscal year has ever actually been locked
   for either entity, so the check above never fired for the real `Awards`/`Supplies` merges it
   was meant to protect. Merge now ALSO hard-blocks on any affected fiscal year being earlier than
   the current one, regardless of lock status — see DECISION-068.

**Rationale:** Precedent scripts are only a safe spec for automated UI behavior if they're read
correctly — DECISION-066 asserted an equivalence it hadn't actually verified against the script's
own scoping and its own stated reasoning for declining to touch FY2025. Once the treasurer read
the gap in Phase 6's honest telling, the fix was clear from the same "label vs. figure" logic
Treasurer Decision 1 (rename) already established: rename never blocks on a lock because a name
isn't board-approved history in the way a budgeted amount is; merge, which does move an amount,
should therefore be the one operation that *does* block on any lock it would touch, not just the
current year's.

**Impact:** `src/lib/ledger-category-queries.ts` (`mergeCategories()` gains a new refusal step,
inserted after the both-sides-budget-collision check and before the plan is returned — checks
every entry in the computed plan for `locked: true` and refuses the whole call if any exist,
naming the year(s) in the message; `MergePlanEntry.locked` therefore always reads `false` on any
plan actually returned to a caller). `src/app/api/admin/ledger/categories/merge/route.ts` (doc
comment gains refusal step 8). `src/components/admin/ledger/category-merge-dialog.tsx` (dialog
copy explains the locked-year block plainly; the amber "locked" chip is now defensive/unreachable
display, kept rather than removed in case a future increment relaxes the block). Unit tests added
to `src/lib/ledger-category-queries.test.ts`; `e2e/ledger-category-management.spec.ts` extended
using the existing Approve & Lock fixture. DECISION-066's Status line is updated to note this
partial supersession — items 1, 2, 4, 5, and 6 of that decision are unaffected and still stand.

---

## DECISION-066: Ledger Category Management Phase 3 — one impact endpoint for three callers, 120-char caps on `name`/`form990Line`, merge shows-but-doesn't-block on locked prior years, deactivate open-balance is a warning not a block, create stays unaudited

**Status:** Superseded in part by DECISION-067 (item 3 only — items 1, 2, 4, 5, and 6 below are
unaffected and still stand)
**Date:** 2026-08-07

**Decision:** Six implementation calls closing the Phase 3 design for `docs/work-log/2026-08-07-ledger-category-management.md`, left open by Phase 1 (analyst) and/or explicitly deferred by Phase 2 (architect):

1. **One `GET .../[id]/impact` response shape serves all three callers** (rename preview, `countsAsGiving` dollar impact, deactivate open-balance warning) — `{ category, transactions: { total, postedGivingCents }, budgetLines: { total, fiscalYears[] }, openBalance }`. `postedGivingCents` reuses `getPhilanthropy`'s exact filter (`status='posted'`, no transfer group, `flow='expense'`, fund kind in `activity|charitable|scholarship`) minus the `countsAsGiving` condition, computed unconditionally so the figure is meaningful both before and after a flip.
2. **`MAX_CATEGORY_NAME_LENGTH = 120` and `MAX_FORM_990_LINE_LENGTH = 120`**, both app-layer only (DECISION-041 precedent, no DB `CHECK`), matching the existing `MAX_BUDGET_LINE_LABEL_LENGTH` cap already in `ledger.ts`. `form990Line` stays free text with a length cap only — no enum/autocomplete in v1, since no canonical IRS-line list exists anywhere in this codebase or `docs/` for one to be built against.
3. ~~**Merge's lock check stays scoped to the current fiscal year only** (architect Ruling #5, reaffirmed) — a locked *prior* year with a source-only budget row is still re-pointed by merge, matching both precedent scripts exactly. The merge plan/impact response annotates `locked: boolean` per affected year so the treasurer sees it before confirming, but it is disclosure, not a block. This is a deliberate asymmetry: merge hard-blocks only on the current year; rename shows-but-never-blocks on any locked year (Treasurer Decision 1); deactivate doesn't look at locks at all (next item).~~ **This claim was inaccurate and is corrected by DECISION-067 (2026-08-07):** `merge-club-budget-categories.ts` does NOT match this behavior — it is scoped to a single hardcoded fiscal year and its own header states the prior year's rows were "DELIBERATELY NOT TOUCHED" to avoid falsifying approved history. As of DECISION-067, merge instead REFUSES the whole operation, naming the year(s), whenever any fiscal year it would re-point is locked.
4. **Deactivating a category with an open, non-locked, non-zero current-FY budget row is a warning, not a hard block.** Phase 1 flagged this as unresolved; the architect explicitly left it to Phase 3 ("no lock-based failure case identified... worth an explicit warning, not necessarily a hard block"). Rationale: deactivation only flips `isActive` and never writes to `ledger_budgets`, so there's no data-integrity reason to block it — only a UX concern that `openBalance.hasNonLockedBudgetRow` surfaces inside the `<ConfirmDialog>` body.
5. **Category creation is not audited in v1.** Treasurer Decision 3's list (renames, merges, deactivations, flag changes) does not include creation, and architect Ruling #3 leaves `POST /api/admin/ledger/categories` completely unchanged. `ledgerAuditLog.action` reserves `'category_created'` as a documented-but-unused future value rather than silently wiring an audit write into a route Phase 2 already ruled untouched.
6. **PATCH audit-action precedence when multiple fields change in one call:** `name` changed → `category_renamed`; else `isActive` `false→true` → `category_reactivated`; else `isActive` `true→false` → `category_deactivated`; else (flags only) → `category_flags_updated`. `before`/`after` always capture every changed field regardless of which action name wins, so a simultaneous rename+deactivate loses no information to the single-action label.

**Rationale:** Each call closes a gap Phase 1 raised and Phase 2 either deferred or left as a Phase 3 judgment call, rather than inventing new structure — the impact endpoint reuses `getPhilanthropy`'s own filter instead of a parallel giving calculation; the length caps reuse the existing `MAX_BUDGET_LINE_LABEL_LENGTH` convention; the merge/rename/deactivate lock-vs-warning-vs-silent split follows directly from what each operation actually writes (merge changes `category_id` on `ledger_budgets` rows — the one place a lock-integrity argument applies; rename and deactivate change unrelated columns, so a lock check there would be protecting nothing).

**Impact:** `src/lib/db/schema.ts` (`ledgerAuditLog`), `drizzle/migrations/0074_ledger_category_audit.sql`, `src/lib/ledger.ts` (new length consts + `validateCategoryEditInput`, extended `validateCategoryCreateInput`), `src/lib/ledger-category-queries.ts` (new), four route files under `src/app/api/admin/ledger/categories/**`, new UI under `src/app/(dashboard)/admin/ledger/settings/categories/` and `src/components/admin/ledger/`. Full contracts in the work-log's Phase 3 section.

---

## DECISION-065: Ledger Category Management — new `ledger_audit_log` table (generalized schema, category-only code), `ledger-category-queries.ts` sibling module, merge reuses the scripts' dry-run/`--apply` shape as `confirm: boolean`

**Status:** Resolved
**Date:** 2026-08-07

**Decision:** Phase 2 architectural ruling for `docs/work-log/2026-08-07-ledger-category-management.md`. Seven placement/structure calls:

1. **New table `ledgerAuditLog`** (`ledger_audit_log`), not an extension of `permissionAuditLog`/`googleGroupSyncLog`/`failedLoginAttempts` (none are ledger-shaped) and not a category-only table (`ledger_category_audit_log`). Mirrors `permissionAuditLog`'s existing convention of typed nullable FK columns per target kind (`targetCategoryId` today; `targetTransactionId`/`targetBudgetId` addable later via additive migration) rather than a polymorphic `(targetType, targetId)` pair, which has no precedent in this codebase. The **schema** is deliberately named/shaped to grow into the treasurer's stated future want (transaction/budget audit) at zero later cost (one additive `ALTER TABLE ADD COLUMN IF NOT EXISTS`); the **code** is not pre-generalized — the audit-write helper lives inside `ledger-category-queries.ts` with its one real caller, per DECISION-061's "don't build the parallel structure ahead of a second consumer" precedent. Extraction to a shared `logLedgerAudit()` helper happens when a second real caller (transaction/budget audit) is actually built.
2. **New sibling module `src/lib/ledger-category-queries.ts`**, following the DECISION-049/DECISION-061 split precedent (`reconciliation-queries.ts`, `financial-report-queries.ts`, `ledger-search-queries.ts`) rather than adding to the 5,149-line `ledger-queries.ts`. Owns all new mutations (`renameCategory`, `updateCategoryFlags`, `setCategoryActive`, `mergeCategories`) plus the new read (`getCategoryImpact`); continues importing `getCategories`/`getEntityById`/`getFunds`/`assertBudgetUnlocked` from `ledger-queries.ts` unchanged.
3. **API surface:** `GET /api/admin/ledger/categories` (new, list+filters) alongside the existing unchanged `POST`; `PATCH /api/admin/ledger/categories/[id]` (new) handles rename, `countsAsGiving`, `form990Line`, **and `isActive`** as one general-purpose edit endpoint — deliberately not a one-way `POST .../deactivate` action route, because categories lack the multi-guard state machine (`reconciledSessionId`, `transferGroupId`, etc.) that justifies `transactions/[id]/{approve,reject,split}` being separate routes. Treating `isActive` as an ordinary PATCH field makes reactivation free at the API layer regardless of what Phase 3 exposes in the UI. `GET /api/admin/ledger/categories/[id]/impact` (new, read-only) serves both the rename-impact display and the deactivate open-balance warning from one query. `POST /api/admin/ledger/categories/merge` (new, top-level — not nested under `[id]`, since merge is inherently two-category, mirroring `budgets/cause-lines/collapse`/`group`) takes `{ sourceId, destinationId, confirm?: boolean }` — `confirm: false`/omitted returns the plan without writing, `confirm: true` executes, which is the exact dry-run/`--apply` discipline `merge-club-budget-categories.ts` already uses, promoted from a CLI flag to a request-body flag rather than inventing a separate preview endpoint.
4. **UI placement:** new sub-route `src/app/(dashboard)/admin/ledger/settings/categories/page.tsx`, not a section or tab on `settings/page.tsx` (which is laid out `max-w-2xl` for a short form) — same reasoning that already makes `budgeting/[fundSlug]` a distinct route from `budgeting`. `settings/page.tsx` gains one small nav-card addition linking to it.
5. **Server/client split:** route-handler-driven throughout (no server actions — no exception exists anywhere under `/api/admin/ledger/**` today). Impact preview and merge plan are fetched on demand from client components exactly like `reconciliation-match-picker.tsx`/`split-transaction-dialog.tsx`/`fund-manage-dialog.tsx` already do, with `router.refresh()` as the sole post-mutation refresh idiom (already used in 34 files under `src/components/admin/ledger/`) — no new data-fetching library.
6. **Merge transactional integrity:** one Drizzle transaction inside `mergeCategories()`, checking only the *current* FY's lock (matching both scripts — never every year the category has touched), refusing outright on any source transaction (Treasurer Decision 2) or any fiscal year where both source and destination already have a budget row (the exact unique-constraint collision `merge-club-budget-categories.ts` guards against), computed identically for both the `confirm: false` plan and the `confirm: true` execution so they can never diverge.
7. **No new npm dependency** — confirmed against all five evaluation criteria.

**Rationale:** Every ruling extends an already-established pattern in this codebase (module-splitting precedent, `[id]`-scoped vs. top-level action routes, route-handler + `router.refresh()` convention, `permissionAuditLog`'s typed-FK audit shape, the two scripts' own dry-run/lock-check/rollback discipline) rather than inventing a new one. The one genuinely new design choice — generalizing the audit table's schema now while deferring code generalization — is deliberately asymmetric: schema changes get harder to make non-breaking the longer real rows exist under the old shape, while code extraction is cheap and safe to defer until a second real caller exists.

**Impact:** New `schema.ts` entry `ledgerAuditLog` (Ledger section, after `ledgerCategories`) + matching idempotent migration `drizzle/migrations/0074_ledger_category_audit.sql` (`CREATE TABLE IF NOT EXISTS`, guarded indexes). New file `src/lib/ledger-category-queries.ts`. New route files: `categories/[id]/route.ts`, `categories/[id]/impact/route.ts`, `categories/merge/route.ts`; `categories/route.ts` gains a `GET`. New route `src/app/(dashboard)/admin/ledger/settings/categories/`, new components under `src/components/admin/ledger/`. No new `FEATURES` key (existing `LEDGER_MANAGE` covers everything, per Treasurer Decision 5). No new npm dependency.

---

## DECISION-064: `membershipType` — snake_case token taxonomy stored in `src/lib/members.ts` (not `ledger.ts`); gated by `MEMBERS_EDIT` (not `DUES_MANAGE`); edited on the existing member-form, not a dedicated sub-route; no admin member-list column in this increment

**Status:** Resolved
**Date:** 2026-08-07

**Decision:** Four implementation calls closing the Phase 3 design for `docs/work-log/2026-08-07-membership-categories.md`, left open by Phase 1 (analyst):

1. **Token format:** stored values are lowercase `snake_case` tokens (`active`, `member_at_large`, `honorary`, `privileged`, `life_member`, `associate_member`, `affiliate_member`), paired with a `{ value, label }` options array for display — not literal display strings (`"Life Member"`) stored directly.
2. **Const location:** the taxonomy array and `isValidMembershipType()` live in `src/lib/members.ts`, next to `MembershipStatus`/`isActiveForStatus()` — not in `src/lib/ledger.ts` next to `BUDGET_CAUSES`.
3. **Permission gate:** writes go through the existing `FEATURES.MEMBERS_EDIT` gate on `PATCH /api/admin/members/[id]`, not a new `DUES_MANAGE`-gated sub-route mirroring `dues-category-control.tsx`.
4. **UI surface:** the control is a new `<select>` on the existing `member-form.tsx`, next to the Membership Status field — not a new admin members-list table column.

**Rationale:**

(1) This app has two existing enum-taxonomy precedents that point opposite directions: `membershipStatus`/`duesCategory` store bare single-word snake_case tokens compared via `===`/`.includes()` in code (`isActiveForStatus()`, dues-rate lookups); `BUDGET_CAUSES` stores full display strings verbatim (`"Vision & Eye Care"`). The `BUDGET_CAUSES` shape exists for a specific, non-repeating reason — those values must stay byte-identical to `deriveCause()`'s historical CSV-derived output (docs comment in `ledger.ts:46-53`) — a constraint `membershipType` doesn't share (fresh backfill, no historical free text to match). Phase 1's own stated payoff for this field is a future per-capita *count-and-bucket* derivation, which favors stable, code-shaped tokens over prose strings with spaces/ampersands that need normalization before comparison. Three of the seven LCI type labels are inherently multi-word ("Life Member," "Associate Member," "Affiliate Member"); the token keeps the "Member" suffix (`life_member`, not `life`) so the raw DB value is unambiguous without a label lookup, avoiding exactly the status/type collision risk Phase 1 flagged for the word "Active" — `member_type = 'life_member'` reads unambiguously next to `membership_status = 'active'` in a raw query or CSV export, where `member_type = 'life'` would not.

(2) `src/lib/ledger.ts` is a Ledger-specific module (budgets, transactions, causes) and this feature is explicitly barred from touching the Ledger (Treasurer Decision 1: "must NOT be wired into any dues run... or billing surface"). `src/lib/members.ts` already holds the sibling `MembershipStatus` type and its pure, DB-call-free, unit-tested helpers (`src/lib/members.test.ts`) — the same shape this taxonomy needs (a closed-list type + a pure validator), and the file this field is most conceptually adjacent to.

(3) Phase 1 flagged this as an open question and recommended `MEMBERS_EDIT`, noting `duesCategory` uses the narrower `DUES_MANAGE` because it has direct billing consequences. Treasurer Decision 1 resolves the open question by removing the premise: `membershipType` is explicitly walled off from dues/billing in this increment ("Dues are unaffected... must NOT be wired into any dues run"), so the rationale that justified `duesCategory`'s narrower gate doesn't apply here. `membershipType` is a general membership-record attribute edited by the same people, on the same form, as `membershipStatus` — `MEMBERS_EDIT` is the correct precedent to follow. If a future increment wires `membershipType` into billing/per-capita, that increment should revisit this gate then, not preemptively narrow it now against a use case explicitly out of scope.

(4) `duesCategory` gets its own route+component (`dues-category-control.tsx`, `/admin/dues/[memberId]`) because it's edited from the *dues* workflow by treasurer staff working the dues module, independent of the member-edit flow. `membershipType` has no equivalent standalone workflow — Phase 1 Flow 1 names the entry point as the existing member edit page, and Treasurer Decision 2 keeps it admin-only with no new surface implied. Adding it to `member-form.tsx` next to `membershipStatus` matches Phase 1's explicit labeling-discipline requirement ("admin list/detail views must show both fields adjacent to each other... so nobody edits one thinking they set the other") more directly than a separate page would. The admin members list table already carries 7 columns (name, email, branch, status, dues status, group, actions per `page.tsx:229-255`); Phase 1's Pass 1 mentions "detail/list view" but Treasurer Decision 2 only commits to admin visibility, not a specific surface. Deferring the list column keeps this increment additive-only on a page that's already dense, at the cost of requiring a click into a member's edit page to see their type — an acceptable tradeoff for a field the treasurer expects to consult rarely (Phase 1 Pass 1: "rare... only on a status milestone"). Revisit if usage shows the list column is needed.

**Impact:** `src/lib/db/schema.ts` (new `membershipType` column), `drizzle/migrations/0073_members_membership_type.sql`, `src/lib/members.ts` (`MEMBERSHIP_TYPES`, `MembershipType`, `isValidMembershipType()`), `src/components/admin/member-form.tsx` (new field + `TYPE_OPTIONS`), `src/app/api/admin/members/[id]/route.ts` and `route.ts` (validate + persist), `src/app/(dashboard)/admin/members/[id]/page.tsx` (pass `membershipType` into `MemberFormData`). No change to `src/lib/ledger.ts`, `dues-queries.ts`, or any dues/billing route.

---

## DECISION-063: Ledger & Budget Search — subtotals split by flow (never netted); inapplicable transaction-only filters are ignored-and-noted on the Budget lines section rather than forcing zero; missing-permission sections are omitted entirely (opposite rule); `?highlight=` scrolls-and-flashes only, no auto-open; lump-sum `ledgerBudgets` rows out of scope for increment 1

**Status:** Resolved
**Date:** 2026-08-06

**Decision:** Phase 3 technical-design calls for `docs/work-log/2026-08-06-ledger-search.md`, five related choices logged together:

1. **Search-result subtotals are split into `totalIncomeCents`/`totalExpenseCents`, never netted into one number**, on both `searchTransactions()` and `searchBudgetLines()`. `amountCents` is always stored positive on both tables; `flow` carries the sign. A single search term can legitimately match both income and expense rows, and netting them would silently combine opposite-direction dollars — every other ledger surface (fund-balance cards) already keeps income/expense separate rather than netting.
2. **Two different policies for "a filter doesn't affect a section," chosen deliberately opposite to each other:** a transaction-only filter (bank account, date range, status) set while viewing Budget-lines results is **ignored for scoping and called out with an inline note**, never forced to zero — forcing zero would look like "nothing matched" when the true statement is "this axis doesn't exist for budget lines." A **missing permission**, by contrast, **omits the whole section, header included** — the treasurer isn't missing an axis, she's missing the data, and a "0 budget lines" header would leak the section's existence to a user with no right to query it.
3. **`?highlight=<id>` scrolls-into-view and flashes the matching row on the register / budgeting drill-down; it does not auto-open the transaction edit dialog or the cause-line editor.** Phase 2 left this open explicitly. Both destination components already manage their own open/editing state independently of the URL; threading "start already open, on this specific row" through a server-rendered list into two structurally different client components is real added surface for a read/navigate-only feature, when "click into the details" is already satisfied by landing on the visibly-marked row. Auto-open is a self-contained fast-follow if the extra click proves annoying in practice.
4. **Lump-sum `ledgerBudgets` rows with zero `ledgerBudgetLines` children are out of scope for increment 1's budget-line search**, even when the parent's own `note` field would match the term. The query is rooted at `ledgerBudgetLines`, so a childless budget row produces no result row regardless. The treasurer's own headline example ("what do we have on WARM") is a `cause` match, and `cause` is `NOT NULL` only on lines — searching lines correctly covers the request as stated; surfacing parentless lump sums is a named, cheap-if-wanted follow-up, not a silent gap.
5. **`fyBounds()` relocates from a private helper in `ledger-queries.ts` to an exported function in `src/lib/fiscal-year.ts`**, and a new `escapeIlikeTerm()` pure helper is added to `src/lib/ledger.ts` — both pure, DB-independent functions belong with the other pure fiscal-year/ledger helpers, not duplicated into the new `ledger-search-queries.ts` module a third time.

**Rationale:** Each of these resolves an item Phase 1 (analyst) or Phase 2 (architect) explicitly flagged as unresolved rather than leaving it to Phase 4's improvisation. The common thread across 1–3 is the same one DECISION-061/060 already established for this feature area: resolve ambiguity as far upstream as possible, and prefer the answer that keeps a read/navigate-only surface honest about what it does and doesn't know, rather than the answer that's cheapest to build.

**Impact:** New file `src/lib/ledger-search-queries.ts` (`searchTransactions()`, `searchBudgetLines()`, `LedgerSearchFilters`). `src/lib/fiscal-year.ts` gains exported `fyBounds()`; `src/lib/ledger-queries.ts` loses its private copy and updates six call sites. `src/lib/ledger.ts` gains `escapeIlikeTerm()`. New route `src/app/(dashboard)/admin/ledger/search/page.tsx` and five new components under `src/components/admin/ledger/`. `src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx` and `budget-cause-editor.tsx`/`budget-fund-editor.tsx`/`budgeting/[fundSlug]/page.tsx` gain optional `highlight` handling via a new shared `row-highlighter.tsx`. Full contract, URL param table, and 8 named unit tests are in the Phase 3 section of `docs/work-log/2026-08-06-ledger-search.md`.

---

## DECISION-062: Ledger & Budget Search — new `ledger-search-queries.ts` sibling module; `?highlight=<id>` deep-links into the existing register/budgeting pages instead of a new detail surface; no `pg_trgm`/new index at current data volume

**Status:** Resolved
**Date:** 2026-08-06

**Decision:** Phase 2 architectural ruling for `docs/work-log/2026-08-06-ledger-search.md`. Three placement calls:

1. **New sibling module `src/lib/ledger-search-queries.ts`**, not an addition to `ledger-queries.ts` (already 5,161 lines / ~199KB — the largest file in `src/lib`). Mirrors the precedent set by `reconciliation-queries.ts` and `financial-report-queries.ts` (DECISION-049): a distinct cross-cutting read surface composing the existing engine, not a rework of it. `listTransactions()`'s existing `search` opt (party/memo only, single-entity-scoped) is not reused as-is — the new module writes its own cross-entity, full-field queries — but the private `fyBounds(fy)` helper (currently unexported in `ledger-queries.ts`, used by every other FY-filtered query in that file) should be exported (or, preferably, relocated to `src/lib/fiscal-year.ts` alongside `getFiscalYear`/`currentFiscalYear` — it's pure date math with no DB dependency and belongs there structurally) rather than reimplemented a third time.
2. **`?highlight=<id>` deep-link param, owned by search, honored by the existing register and budgeting-drill-down pages** — not a new search-owned detail surface. A bespoke detail page would be a third rendering path for the same transaction/budget-line data (alongside the register and the budgeting drill-down), duplicating permission checks and going stale relative to whichever of the other two pages can actually edit the row. `/admin/ledger?entity=&fy=&highlight=<txnId>` and `/admin/ledger/budgeting/[fundSlug]?entity=&fy=&highlight=<budgetLineId>` are small, additive, backward-compatible params on pages that already read `?entity=&fy=`. Whether the highlight scrolls-and-styles only or also auto-opens `TransactionFormDialog` is a Phase 3 UX call, not an architectural one.
3. **No new index, no `pg_trgm`.** `ledger_transactions` already carries 7 indexes and `ledger_budget_lines` one, none on the free-text columns this feature searches (`party`, `memo`, `beneficiary_cause`, `check_number`, `cause`, `label`, `note`); the codebase has zero existing trigram/GIN precedent in `drizzle/migrations/`. At "a few hundred transactions" a sequential `ILIKE` scan is not a performance problem worth a new Postgres extension and 4–7 maintained indexes for an admin-only, on-demand search box.

**Rationale:** Every one of these mirrors an existing, already-approved pattern in this codebase (module-splitting precedent, `?entity=&fy=`-style URL-driven pages, `ILIKE`-based search, no premature indexing) rather than inventing a new shape. The alternative on each — dumping into `ledger-queries.ts`, a standalone search-detail page, or a `pg_trgm` index — would either worsen an existing hotspot (file size) or add infrastructure this club's data volume doesn't need.

**Impact:** New file `src/lib/ledger-search-queries.ts`. New route `src/app/(dashboard)/admin/ledger/search/`. New components under `src/components/admin/ledger/` (quick-search box, advanced filter panel, transaction/budget-line result renderers). Two existing surfaces (register, budgeting drill-down) gain optional `highlight` handling. `ledger-queries.ts`'s `fyBounds()` becomes exported or moves to `fiscal-year.ts` (tech-lead's call in Phase 3) — additive, no behavior change to existing callers. No schema changes, no new npm dependency, no new `FEATURES` key.

---

## DECISION-061: Explicit transaction↔budget-line link (B-30) — enrich `causeLines[]` in place rather than a parallel map; reimbursement mark-paid requires a category; PATCH auto-clears a stale link instead of rejecting; collapse-count sourced from the report already in hand

**Status:** Resolved
**Date:** 2026-07-30

**Decision:** Four related implementation choices from B-30's Phase 3 design
(`docs/work-log/2026-07-30-transaction-budget-line-link.md`), logged together since none
reads sensibly alone:

1. **The exact/fuzzy report aggregation enriches each `FundReportCategoryLine.causeLines[]`
   item in place** (`linkedActualCents`, `linkedTransactionCount`, `actualCents`,
   `isFuzzyFallback`, all resolved via a new `resolveCauseLineActual()` pure helper) rather
   than adding a parallel top-level `actualByBudgetLineId` map to `FundReport` that every
   consumer would have to re-key against `causeLines[].id` themselves. Every consumer
   (admin Fund Report table, member Statement, the collapse-warning count) wants the
   per-line number already resolved, not a raw map to join against a second time.
2. **The reimbursement mark-paid pay action's new `categoryId` field is REQUIRED, not
   merely encouraged** — Phase 1 had left this an open lean ("required-or-strongly-
   encouraged"). Made required because the entire point of this pass is closing the
   permanent blind spot Phase 1 confirmed (reimbursement-derived transactions invisible to
   every budget-vs-actual view); an optional field would let the gap persist by default for
   every treasurer who doesn't notice it.
3. **The transaction PATCH route auto-clears a now-stale `budgetLineId` link (moving the
   FY or category out from under it) rather than rejecting the whole edit with a 400.**
   Silently-stale would be worse (Phase 1's own framing), but a hard rejection would block
   an otherwise-valid date/category correction just because an old link no longer applies.
   Auto-clear + a `budgetLineLinkCleared: true` response flag (surfaced as toast microcopy)
   lets the edit succeed while making the side effect visible, not silent.
4. **The collapse-with-links `<ConfirmDialog>`'s linked-transaction count is sourced from
   data the report query already fetches** (`linkedTransactionCount` on each enriched
   `causeLines[]` item, per decision 1 above) rather than a new endpoint or a live query
   fired when the treasurer clicks "Collapse." Zero extra round-trip; the count is already
   sitting in the same props `BudgetCauseEditor` already receives via `causeActualsByKey`'s
   existing bubble-through path.

**Rationale:** All four are the same underlying call — resolve information as far
upstream (the query layer) as possible, so every downstream consumer (three report
surfaces, one confirm dialog, one route handler) reads a value that's already correct
rather than re-deriving or re-fetching it. This mirrors DECISION-060's own reasoning for
promoting `computeFundPlanSums` to a shared export: two-plus consumers of the same
computation should share one source, not reimplement or re-key it.

**Impact:** `src/lib/db/schema.ts` gains `ledgerTransactions.budgetLineId` (nullable FK,
`onDelete: 'set null'`) + index; `drizzle/migrations/0072_ledger_txn_budget_line.sql`.
`src/lib/ledger.ts` gains `resolveCauseLineActual()`, `isEligibleForFuzzyCauseMatch()`,
`shouldClearBudgetLineLink()` (each unit-tested). `src/lib/ledger-queries.ts`'s
`getFundReport()` and `src/lib/financial-report-queries.ts`'s `computeOneMonthCashActuals()`
/ `getMonthlyStatement()` gain the exact/fuzzy split described above.
`src/app/api/admin/ledger/reimbursements/[id]/route.ts`'s pay action gains a required
`categoryId` body field (behavior change to an existing flow — flagged for qa's
click-through). `src/app/api/admin/ledger/transactions/[id]/route.ts` gains the auto-clear
logic + response flag. Full design in `docs/work-log/2026-07-30-transaction-budget-line-link.md`'s
Phase 3 section.

---

## DECISION-060: Budget-level Notes & Assumptions get their own table; the shared fund-plan-sum helper moves from a print-private function to a `src/lib/ledger.ts` export

**Status:** Resolved
**Date:** 2026-07-30

**Decision:** Two related implementation choices from the Budgeting Overview/Drill-Down Restructure's Phase 3 design (`docs/work-log/2026-07-30-budgeting-overview-restructure.md`), logged together since neither reads sensibly alone:

1. **`ledger_budget_notes` is a new, separate table** — `(id, entity_id, fiscal_year, notes, updated_by_user_id, updated_at, created_at)`, unique on `(entity_id, fiscal_year)`, mirroring `ledger_budget_approvals`'s shape — rather than a nullable `notes` column added to `ledger_budget_approvals` itself. Write path gates on `LEDGER_MANAGE`/`BUDGET_EDIT` only; it never checks `locked` (mirrors the existing `budgets/annotations` route's category-star/notes precedent, DECISION-057).
2. **`computeFundPlanSums`** — the pure "sum one fund's committed budget lines into income/expense totals, correctly excluding pending-delete lines/cause-lines" helper — is promoted to a named export in `src/lib/ledger.ts`, beside `computeFundLineSums`. B-31's own Phase 3 design (same work-log, written earlier the same day) had planned this as a private `printFundSums` function inside `budget-print-worksheet.tsx`, reasonable when print was its only consumer.

**Rationale:** (1) A draft budget has no `ledger_budget_approvals` row at all — `getBudgetApproval` returns `null` until the first Approve & Lock — so a nullable column on that table couldn't hold a note written *during* drafting, which is the primary use case (NFF's "notes/assumptions pre-empt board questions," cited in B-31's research). A separate, independently-keyed, lazily-created table is the only shape that supports "write your assumptions down before the row that would host them exists." Gating the write on `LEDGER_MANAGE`/`BUDGET_EDIT` with no lock check mirrors DECISION-057's already-shipped reasoning: commentary isn't a budget figure, and a board that just approved a budget still needs to annotate it. (2) The Budgeting Overview/Drill-Down Restructure's new `BudgetOverviewTable` needs the identical computation B-31 designed for print — same committed `FundSetupItem[]` input, same three-map-then-`computeFundLineSums()` recipe — to derive its on-screen summary rows. Two consumers of one private helper is the exact "don't copy a private helper into a second file" pattern the architect flagged twice in this restructure's Phase 2 review (Rulings 3 and 4, re: `budget-plan-status.tsx` and `LoadErrorCard`); promoting it to a shared export makes "overview screen, drill-down's live editor, and the printed document can never structurally disagree" true by construction — both the overview and print call the same function on the same data — rather than by convention.

**Impact:** `src/lib/db/schema.ts` gains `ledgerBudgetNotes`; `drizzle/migrations/0071_ledger_budget_notes.sql` (idempotent, no seed data); `src/lib/ledger-queries.ts` gains `getBudgetNotes(entityId, fiscalYear)`; new `PATCH /api/admin/ledger/budget-notes` route (inline upsert, mirroring `budget-approvals/route.ts`'s pattern, no `db.transaction()` needed — single-table, single-row). `src/lib/ledger.ts` gains `computeFundPlanSums`, with its own Vitest suite (cause-line-pending-cents case is the one easy-to-drop step, same risk B-31's design already flagged for `printFundSums`). `budget-print-worksheet.tsx`'s rebuild (per B-31's already-written Phase 3 layout/pagination design, unchanged) imports `computeFundPlanSums` from `@/lib/ledger` instead of defining it privately, and gains a `budgetNotes` prop rendered as a front-page "Notes & Assumptions" block. Full component/prop design, migration text, and implementation order are in the Phase 3 section of `docs/work-log/2026-07-30-budgeting-overview-restructure.md`.

---

## DECISION-059: Deposit-in-transit carve-out — full `flow='income'` symmetry, retiring the 12-day Zeffy window and the check+income exclusion; bundled "unremitted deposits" dashboard view

**Status:** Resolved — supersedes DECISION-051 item 3 and the `payment_method='check'` exclusion locked in `docs/work-log/2026-07-28-report-gate-outstanding-checks.md`
**Date:** 2026-07-30

**Decision:** `isMonthGatedForEntity()`'s income-side carve-out becomes `isUnclearedDepositRow(r) => r.flow === 'income'` — every posted, unreconciled deposit, regardless of `paymentMethod` and regardless of age, mirroring `isOutstandingCheckRow()`'s own shape (`paymentMethod` ignored entirely; no time bound). This replaces `isInTransitZeffyDepositRow()` (method-restricted to `zeffy`, bounded to a 12-day `asOf`-anchored window) and reopens the `payment_method='check', flow='income'` case that the 2026-07-28 outstanding-check fix deliberately kept gating. The now-dead `IN_TRANSIT_ZEFFY_DEPOSIT_WINDOW_DAYS` constant, `daysBetween()` helper, and the `asOf` parameter on `isMonthGatedForEntity()` (used only by the retired predicate) are removed; `getLatestOpenMonthForEntity()` keeps its own `asOf` param (it independently drives `ceilingMonth`/`currentMonthKey`) but stops threading it into `isMonthGatedForEntity()`. Ships bundled with a new cross-entity "Unremitted Deposits" panel on the admin Ledger dashboard (`getDashboard()` / `/admin/ledger`), mirroring the existing `uncashedChecks` list — `flow='income', status='posted', reconciled=false`, oldest-first, both entities — so the fix doesn't remove the only visibility a stale/never-clearing deposit had.

**Rationale:** The structural lag the carve-out exists to absorb (bank-posting time + waiting for the treasurer's next reconciliation session) is uniform across every deposit rail — Zeffy, check-received, cash — not Zeffy-specific, so scoping the carve-out to one payment method just relocates the same bug to whichever method is excluded (proven by this bug's own repro: a June batch of 5 Zeffy rows plus one check-received row, where the check-received row was gating independent of the Zeffy window question). The original check+income exclusion assumed a paper check might sit un-banked; checkbook-basis recording (T-24) means a posted `flow='income'` row already represents a deposit the treasurer has made, so that distinction doesn't hold. The gate has never protected displayed figures — Twelve-Month/Budget are posted-basis via `getFundReport()` (no `reconciled` filter at all) and One-Month is bank-clear-date bucketed (already excludes unreconciled rows regardless of gate state) — so relaxing the gate only changes whether a month's card is offered, never a number inside it. The residual risk (a deposit that never truly clears) is a data-integrity concern the system already accepts symmetrically on the expense side via `uncashedChecks`; the new "Unremitted Deposits" panel gives it the same permanent, unbounded-age visibility net rather than leaving the relaxed gate as a net loss of visibility.

**Impact:** `src/lib/financial-report-queries.ts` — `isInTransitZeffyDepositRow`/`daysBetween`/`IN_TRANSIT_ZEFFY_DEPOSIT_WINDOW_DAYS` deleted, replaced by `isUnclearedDepositRow`; `isMonthGatedForEntity()` loses its `asOf` param; `getLatestOpenMonthForEntity()`'s `blockingDates` filter and final re-check updated to match. `src/lib/financial-report-queries.test.ts` — the `STILL gates on an unreconciled check+INCOME row` test flips to assert it no longer gates; the two 12-day-window tests (`does NOT gate on a recent in-transit Zeffy deposit`, `STILL gates on the SAME Zeffy deposit once it's stale`) are replaced with method-agnostic, age-agnostic symmetry tests; `getLatestOpenMonthForEntity`'s `DOES truncate ... genuinely stale` test flips to assert it no longer truncates. `src/lib/ledger-queries.ts` — `getDashboard()` gains a parallel `unremittedDeposits: UnremittedDepositRow[]` query and field on `DashboardData`, no new permission (rides the existing `LEDGER_VIEW`/`LEDGER_RECORD`/`LEDGER_MANAGE` page gate). New `src/components/admin/ledger/unremitted-deposits-panel.tsx`, rendered in `ledger-dashboard.tsx` alongside `UncashedChecksPanel`. No schema change. Full predicate text, retired-param trace, and the exact test list are in the Phase 3 section of `docs/work-log/2026-07-30-deposit-in-transit-carveout.md`.

---

## DECISION-058: Cross-Entity Sweep / Account-Transfer — directional allow-list isolated in a new pure `ledger-transfer-policy.ts`; extend `handleTransfer` rather than a new route; approve-route `boardMinute` becomes "required only if not already set"

**Status:** Resolved (the pair rule, "a pair is exactly two legs", amended by DECISION-126 item 3, Resolved: a decision group is a single row, a pair or a sweep batch) **The over-threshold approval gate and the approve/reject pair rule are superseded by DECISION-130 (Proposed, 2026-11-21); the directional allow-list and the board-minute-on-Sweep citation stand.** **The board-minute-on-Sweep citation is superseded for itemized sweeps by DECISION-133 (Resolved, 2026-12-21).**
**Date:** 2026-07-29

**Decision:** Ship the deny-by-default directional allow-list (`docs/work-log/2026-07-29-ledger-account-transfers.md`)
as a single pure function, `checkTransferDirection(source, dest)` in a new file
`src/lib/ledger-transfer-policy.ts` — one `if` branch per matrix cell, no DB import, fully
unit-testable in isolation. It is called from inside the existing `handleTransfer` in
`src/app/api/admin/ledger/transactions/route.ts`, which is extended in place (new body fields
`sourceBankAccountId`/`destBankAccountId` replacing the single `bankAccountId`, plus optional
`boardMinute`/`destCategoryId`) rather than forked into a new route — the two "modes" (Transfer,
Sweep) collapse into one allow-list decision and share all existing amount/date validation. The
over-threshold disbursement-approval check (`disbApprovalThresholdCents`) is now applied once to
the pair and both legs are inserted with the same derived `status` inside the existing
transaction-wrapped two-row insert — closing the "transfers always post, bypassing approval" gap.
`POST .../[id]/approve` and `.../[id]/reject` become pair-aware (fetch the partner leg by
`transferGroupId`, validate both pending, update both atomically); the approve route's
`boardMinute` requirement changes from unconditionally-required to **required only when the row
doesn't already have one** — a Sweep's creation-time board-minute citation survives an
over-threshold approval instead of being silently overwritten by a blank field. `PATCH
.../[id]?both=true` is fixed to stop applying an edited `bankAccountId` to both legs of a pair
(`route.ts:464`) — per-leg bank account becomes immutable post-creation for any transfer/sweep
pair, correcting a bug the old same-entity/one-bank-account invariant made invisible.

**Rationale:** Isolating the allow-list in its own file (rather than adding it to
`src/lib/ledger.ts`, which computes DB-derived reporting metrics like `firewallViolations` from an
already-fetched transaction list) keeps a pre-insert decision gate — primitive inputs, no DB,
called before any row exists — testable without mocking the database; every cell of the Phase 1
matrix becomes one direct function call in a unit test. Extending `handleTransfer` instead of
adding a new route avoids duplicating validation that's already correct and shared. The
`boardMinute`-preservation fix is a strict generalization of the existing approve-route behavior
(ordinary expenses, which never have a pre-set `boardMinute`, are unaffected) rather than a new
special case.

**Impact:** New file `src/lib/ledger-transfer-policy.ts`. Rewrites: `handleTransfer()` in
`src/app/api/admin/ledger/transactions/route.ts`; `POST .../[id]/approve/route.ts`; `POST
.../[id]/reject/route.ts`; the `?both=true` branch in `PATCH .../[id]/route.ts`;
`getPendingApprovals` in `src/lib/ledger-queries.ts` (dedup a pending pair to one row). Client:
`TransactionForm`'s single `"transfer"` `FlowMode` splits into `"transfer"`/`"sweep"`, with a new
`crossEntityContext` prop on Club pages only; `[fundSlug]/page.tsx` fetches the Foundation's
funds/bank-accounts/categories when rendering for the Club entity. No schema changes, no new
`FEATURES` key. See the Phase 3 design in `docs/work-log/2026-07-29-ledger-account-transfers.md`
for the full matrix, field-by-field leg construction, edge cases, and the unit-test list.

---

## DECISION-057: Budget Star & Notes — lazy-create upsert keeps `annualAmountCents` out of the conflict `SET`; star/note routed through two new endpoints that never call `assertBudgetUnlocked()`

**Status:** Resolved
**Date:** 2026-07-29

**Decision:** Add `starred boolean not null default false` + `note text` (nullable, no default) to
both `ledger_budgets` and `ledger_budget_lines` (`drizzle/migrations/0068_ledger_budget_star_notes.sql`).
Category-grain star/note writes go through a new `PATCH /api/admin/ledger/budgets/annotations`,
backed by `setBudgetCategoryAnnotation()`, whose lazy-create upsert puts `annualAmountCents: 0`
**only** in the insert `.values()` and builds the `onConflictDoUpdate` `set` clause
**conditionally** — `starred`/`note` are included only when the caller actually sent them, so a
star-only click never blanks an existing note and never touches an existing budgeted amount.
Cause-line-grain star/note writes go through a new sibling `PATCH
/api/admin/ledger/budgets/cause-lines/annotations`, backed by `setBudgetCauseLineAnnotation()` —
a plain conditional `UPDATE` against an existing row by `id`, no lazy-create (a cause line only
ever exists once actually created). **Neither new query function calls
`assertBudgetUnlocked()`, on purpose** — both route files carry a loud header comment stating the
omission is intentional (Phase 1 Decision 6: stars/notes stay editable even when the FY budget is
Approve-&-locked) and citing this decision, so a future "audit every write path for a missing lock
check" pass doesn't silently "fix" it.

**Rationale:** The lazy-create shape mirrors `upsertBudgetLine`'s existing insert/conflict pattern
closely enough that copying it verbatim (as `upsertBudgetLine` itself does, re-writing
`annualAmountCents` in both the insert and the conflict `set`) would be an easy, silent way to
zero out a real budgeted amount the first time someone stars an already-budgeted category — the
architect flagged this in Phase 2 as the single highest-risk implementation-correctness landmine
in this feature, so the exact Drizzle shape is spelled out here rather than left to be
independently re-derived. Routing star/note through two brand-new endpoints, rather than a third
body shape on either existing lock-gated PATCH dispatcher (`/budgets`, `/budgets/cause-lines`),
keeps a lock-gated and a deliberately-non-lock-gated write path from sharing one dispatch function
distinguished only by which body keys are present — exactly the shape that gets miscopied later.
Skipping `assertBudgetUnlocked()` at all is itself the first exception to an otherwise-universal
"every budget write path is lock-gated" invariant in this codebase; making that omission loud and
self-documenting at the call site is cheaper than relying on every future reader to already know
this work-log exists.

**Impact:** `src/lib/db/schema.ts` (`ledgerBudgets`/`ledgerBudgetLines` gain `starred`/`note`,
each with a doc comment pointing at this decision and at the Phase 1 Decision 9 admin-only
boundary); `drizzle/migrations/0068_ledger_budget_star_notes.sql`; `src/lib/ledger.ts`
(`MAX_BUDGET_NOTE_LENGTH = 500`); `src/lib/ledger-queries.ts` (`setBudgetCategoryAnnotation`,
`setBudgetCauseLineAnnotation`, `getFundReport`'s widened `FundReportCategoryLine`/`causeLines[]`);
two new route files under `src/app/api/admin/ledger/budgets/`. Full design in
`docs/work-log/2026-07-28-budget-star-notes.md` Phase 3.

---

## DECISION-056: Budgeting Page Restructure — `ledger_budget_lines.pending_delete_at` mirrors `ledger_budgets.pending_delete_at` exactly, one idempotent `ADD COLUMN`, no index/backfill

**Status:** Resolved
**Date:** 2026-07-29

**Decision:** Add `pendingDeleteAt: timestamp("pending_delete_at")` to `ledgerBudgetLines` in
`src/lib/db/schema.ts` — same nullable-timestamp shape, no default, as
`ledgerBudgets.pendingDeleteAt` (DECISION-052/053). One idempotent
`ALTER TABLE ledger_budget_lines ADD COLUMN IF NOT EXISTS pending_delete_at TIMESTAMP;` in
`drizzle/migrations/0067_ledger_budget_lines_pending_delete.sql`, matching
`0066_ledger_budgets_pending_delete.sql` verbatim in shape. No new index — the column is only
ever filtered alongside `budget_id`, already covered by `ix_ledger_budget_lines_budget`. No
backfill — every pre-existing row becomes `NULL` (not pending-delete), the correct default with
zero migration-time write.

**Rationale:** This is the schema half of Q1's resolution (Chris, 2026-07-29 — see
`docs/work-log/2026-07-29-budgeting-restructure.md`): category removal becomes uniformly
reversible-until-finalize regardless of breakdown state. Mirroring the existing column exactly,
rather than inventing a new shape, keeps `setBudgetCauseLinePendingDelete` a pure flag-flip with
the same "restore brings the number back exactly by construction" property the category-grain
function already has.

**Impact:** `src/lib/db/schema.ts`, `drizzle/migrations/0067_ledger_budget_lines_pending_delete.sql`.
Implementer: database-admin.

---

## DECISION-055: Budgeting Page Restructure — line-item removal becomes a `pendingDeleteAt` flag-flip, not a delayed hard `DELETE`; new cause-group route follows the `.../collapse` sibling-route precedent

**Status:** Resolved
**Date:** 2026-07-29

**Decision:** Three implementation calls closing Phase 3 for
`docs/work-log/2026-07-29-budgeting-restructure.md`, on top of the architect's Phase 2 rulings:

1. **Single line-item removal (Flow 4) becomes a `PATCH .../cause-lines { id, pendingDelete }`
   flag-flip, not a delayed hard `DELETE`.** The alternative reading — keep the existing `DELETE`
   handler as a true hard delete and just hold the client's call to it until the toast expires —
   was rejected because it would leave `ledger_budget_lines.pendingDeleteAt` (the column Q1 adds)
   with no interactive write path at all: category-level removal never cascades a write onto
   children (Ruling 4), so the single-line and cause-group removal flows are the *only* places
   that column is ever set. A flag-flip also gives line-item removal the same
   "recoverable-until-finalize via a persistent Restore control" property every other grain now
   has, which is the uniform mental model Q1 asked for — a delayed-but-still-hard delete would
   have made line items the one grain that's unrecoverable once the toast closes, an inconsistency
   the whole feature exists to remove.
2. **Cause-group cascade delete (Flow 5) gets its own sibling route,
   `PATCH /api/admin/ledger/budgets/cause-lines/group`**, rather than a fourth body-shape branch
   on the existing single-line PATCH. Its addressing shape (`fundId, fiscalYear, categoryId, flow,
   cause`) is structurally different from the single-line route's `{ id }` addressing, the same
   reasoning that already gave `.../cause-lines/collapse` its own file instead of folding into the
   main PATCH.
3. **The existing `DELETE /api/admin/ledger/budgets/cause-lines` handler is left in place,
   unused by the new UI, rather than deleted.** Removing dead code is a 30-day code-review
   candidate, not a Phase 4 side quest — deleting it now risks breaking a caller this design
   pass didn't find.

**Rationale:** Every write path this feature introduces reuses the existing PATCH-with-mutually-
exclusive-body-shape convention (DECISION-053 item 1) rather than forking new auth/lock-guard
sequences — the cost of a slightly bigger single-route dispatch is smaller than the cost of N
routes each re-deriving the same fund/category/lock lookups.

**Impact:** New `setBudgetCauseLinePendingDelete` and `setBudgetCauseGroupPendingDelete` in
`src/lib/ledger-queries.ts`; extended dispatch in
`src/app/api/admin/ledger/budgets/cause-lines/route.ts`; new
`src/app/api/admin/ledger/budgets/cause-lines/group/route.ts`. See the Phase 3 design doc in
`docs/work-log/2026-07-29-budgeting-restructure.md` for full request/response shapes.

---

## DECISION-054: Budgeting Page Restructure — blur/click race fixed with `onMouseDown` `preventDefault()`; `computeFundLineSums` gains a third cents-to-subtract parameter; one shared `isCauseLineLive` OR-predicate

**Status:** Resolved
**Date:** 2026-07-29

**Decision:** Two implementation calls closing Phase 3 for
`docs/work-log/2026-07-29-budgeting-restructure.md`:

1. **The blur-vs-click race (Gap 4) is fixed with `onMouseDown={(e) => e.preventDefault()}` on
   every add/remove/restore/collapse control** across `budget-editor.tsx` and
   `budget-cause-editor.tsx`, over the analyst's other two candidate directions. Rejected:
   guaranteeing "no remount ever happens" across every render path this feature touches (too
   fragile to future regression, no test would catch a re-break). Rejected: disabling every
   control during any in-flight commit anywhere on the page (fights the feature's own "reliable on
   the first click" goal by adding friction to non-racing sequences). Chosen: suppress the
   blur-triggered commit from ever queuing in the first place when the mousedown target is a
   control about to consume the click — this is the standard fix for this exact class of bug and
   needs no assumption about the rest of the tree's remount behavior.
2. **`computeFundLineSums` (`src/lib/ledger.ts`) gains a third parameter**,
   `causeLinePendingCents: Record<string, number>` (`${categoryId}_${flow}` → cents to subtract),
   defaulted to `{}` for backward compatibility. Needed because cause-line-grain pending-delete
   never touches the parent's `annualAmountCents` (architect Ruling 1) — without this third
   subtraction, the re-seeded `lineValues` a category's live total is built from would silently
   include a dead cause line's dollars after every `router.refresh()`, not just between
   keystrokes.
3. **One shared pure predicate, `isCauseLineLive(causeLinePendingDeleteAt, categoryPendingDeleteAt)`**,
   added to `src/lib/ledger.ts` and reused by the print worksheet's data assembly and the
   `causeLinePendingCents` seed function in `guided-budget-setup.tsx` — the architect's explicit
   ask that the print worksheet, live-totals helper, and finalize-purge not each reinvent slightly
   different exclusion logic.

**Rationale:** All three keep the existing Vitest-seam discipline (pure functions, no DB access)
this feature area already established, and none require a new dependency.

**Impact:** `src/lib/ledger.ts` (`computeFundLineSums` signature change, new `isCauseLineLive`
export); `src/components/admin/ledger/budget-editor.tsx` and `budget-cause-editor.tsx` (new
`onMouseDown` handlers); `src/components/admin/ledger/guided-budget-setup.tsx` (new
`causeLinePendingCents` state, seeded/re-synced alongside the existing `lineValues`/
`pendingDeleteKeys` pair). See the Phase 3 design doc for full detail.

---

## DECISION-053: Budget soft-delete (Increment 2) — one PATCH route with a mutually-exclusive body shape, a shared pure client decision function, string-typed `pendingDeleteAt`, and print excludes pending-delete lines

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Five implementation calls closing Phase 3 for `docs/work-log/2026-07-28-budgeting-page-redesign.md` Increment 2, on top of DECISION-052's rulings:

1. **One route, one mutually-exclusive body shape — no new route.** `PATCH /api/admin/ledger/budgets` gains a second, mutually-exclusive request shape: `{ fundId, fiscalYear, categoryId, flow, pendingDelete: boolean }` alongside the existing `{ ..., annualAmountCents: number | null }`. A request carrying both `annualAmountCents` and `pendingDelete` is a 400. This keeps one endpoint, one auth check, one 409-shape for the lock race — consistent with `upsertBudgetLine`'s own "one shared core" precedent — rather than forking a second route that would duplicate the fund/category/lock/cause-line-children guard sequence.
2. **The new write path 404s when no row exists, for both directions.** `setBudgetLinePendingDelete` (sibling to `upsertBudgetLine`) requires an existing `(fundId, fiscalYear, categoryId, flow)` row and returns 404 if none is found — it never silently creates one. The client-side "genuinely-never-saved blank is a no-op" rule (DECISION-052 item 2) means the UI should never actually trigger this 404 in normal use; it exists purely as defense-in-depth against a stale-tab race (e.g., someone else deleted the category concurrently), matching this codebase's existing posture of not trusting client-side gates alone.
3. **A shared pure decision function, `resolveBudgetLineDeleteAction(hasExistingRow, rawValue)`, lives in `src/lib/ledger.ts` and is unit-tested directly** rather than leaving the blank-vs-no-op branch as inline logic inside `budget-editor.tsx`'s event handlers. This is the one piece of Increment 2's client logic that has no natural place in a Vitest suite otherwise (everything else routes through server functions), and the codebase already has precedent for pulling UI-decision logic into pure, tested helpers in `ledger.ts` (`isBudgetLocked`, `computeBudgetBalanceStatus`, `formatBudgetReferenceCents`).
4. **`pendingDeleteAt` is serialized to an ISO string (or `null`) at the `getFundReport` boundary, not passed as a raw `Date`.** Matches the existing convention at this exact Server-Component-to-Client-Component boundary (`budgeting/page.tsx`'s `formatApprovalDate` already converts `LedgerBudgetApproval`'s `Date` fields to strings/labels before handing them to `GuidedBudgetSetup`) rather than introducing a new pattern of passing `Date` objects across that boundary.
5. **The print worksheet (`budget-print-worksheet.tsx`) excludes pending-delete lines entirely** rather than printing them with a "deleted" annotation. A worksheet exists to plan and hand-annotate the budget that will actually take effect; a line already marked for removal isn't part of that forward-looking plan, and Increment 1's worksheet is a static, forward-looking snapshot by design (Phase 1: "render the current value as static text"). `GuidedBudgetSetup` (the interactive, on-screen view) still renders pending-delete rows with the strikethrough/Restore treatment — only the print path filters them out.

**Rationale:** Every one of these keeps the "one code path per concern" shape DECISION-052 already established for this increment: one route instead of two, one server-side existence check instead of a special no-op response, one pure function instead of scattered inline branches, one boundary-serialization convention instead of a new one, and one clear answer (exclude) to the print-worksheet question the tech-lead brief itself flagged as needing confirmation rather than silent invention.

**Impact:** `src/app/api/admin/ledger/budgets/route.ts` (branch on `pendingDelete` vs `annualAmountCents`, 400 on both/neither), `src/lib/ledger-queries.ts` (`setBudgetLinePendingDelete`, `getBudgetApproval` gains an optional `tx` param, `getFundReport`'s `FundReportCategoryLine.pendingDeleteAt: string | null`), `src/lib/ledger.ts` (`resolveBudgetLineDeleteAction`), `src/components/admin/ledger/budget-editor.tsx` / `guided-budget-setup.tsx` (shared decision function wired into both gestures, `pendingDeleteKeys` client state for the instant `fundSums()` exclusion, Approve dialog's `pendingDeleteCount` + conditional `destructive`), `src/components/admin/ledger/budget-print-worksheet.tsx` (filter pending-delete lines out of every `FlowTable`). Full API contract and named unit tests in the Phase 3 section of the work-log.

---

## DECISION-052: Budget soft-delete (Increment 2) — client-side running-total exclusion, not a `getFundReport` filter; blank-input and trash-icon unified onto one soft-delete path

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Two rulings closing Phase 2 for `docs/work-log/2026-07-28-budgeting-page-redesign.md` Increment 2 (soft-delete/restore-until-finalize on `ledger_budgets`, category/flow grain):

1. **The live "excluded from the running total" behavior is a client-side projection inside `guided-budget-setup.tsx`'s `fundSums()`, not a filter inside `getFundReport()`.** `getFundReport()`'s aggregate totals (`totalIncomeCents`/`totalExpenseCents`/`endingCents`) are already computed from posted actual transactions, never from summed `budgetCents` — there is no fund-level budget aggregate inside that function to filter in the first place. The live balance badge the treasurer sees while editing is computed entirely client-side from local `lineValues` state. `getFundReport` gains one new optional, purely informational field (`pendingDeleteAt` per category line, sourced off the row set it already fetches) but its `budgetCents`/`variance`/totals stay computed from the full, committed row set unchanged — because `getFundReport`'s budget figures also feed the admin fund-report page and, via `financial-report-queries.ts`, the **member-facing** Monthly Statement, both of which must keep showing the committed budget until finalize actually happens. Filtering `getFundReport` globally would leak an uncommitted, mid-session edit onto a member's own statement before the treasurer ever clicks Approve & lock — a direct violation of "only on finalize does the deletion take effect."
2. **Blanking a budget input and clicking the trash icon must be unified onto the same soft-delete write path for any already-persisted row; only a genuinely-never-saved row still gets a true no-op.** Today both gestures call `PATCH { annualAmountCents: null }`, which hard-deletes unconditionally. Leaving blank-input-then-blur/Enter on that path while only decorating the trash icon would leave the more accident-prone gesture (a stray backspace) exactly as dangerous as before soft-delete existed — shipping a feature that doesn't fix the problem it exists to fix. The new write path (a sibling function next to `upsertBudgetLine`, running the identical fund/category/lock/cause-line-children guard sequence) only flips `pending_delete_at`, never touches `annualAmountCents` — this is what makes "restore brings the number back" true by construction rather than by special-casing.

**Rationale:** Both rulings protect the same invariant from two different angles — soft-delete must be reversible-until-finalize in fact, not just in the one UI affordance that got a redesign. Filtering `getFundReport` would make the reversibility fiction leak to members; leaving blank-input wired to hard-delete would make it a fiction for the treasurer's own most common gesture.

**Impact:** `src/lib/db/schema.ts` — `ledgerBudgets` gains nullable `pendingDeleteAt` (migration `0066_ledger_budgets_pending_delete.sql`, `ADD COLUMN IF NOT EXISTS`, no index). `src/lib/ledger-queries.ts` — `getFundReport`'s `FundReportCategoryLine` gains optional `pendingDeleteAt`; new sibling write function alongside `upsertBudgetLine`; `POST /api/admin/ledger/budget-approvals` gains a `db.transaction()` wrapper purging `pending_delete_at IS NOT NULL` rows atomically with the lock write. `src/components/admin/ledger/budget-editor.tsx`/`guided-budget-setup.tsx` — remove-line `ConfirmDialog` dropped (removal is reversible now), both delete gestures rewired to the new path, `fundSums()` excludes pending-delete lines live. Full detail in the Increment 2 Phase 2 section of the work-log.

---

## DECISION-051: Batch reconciliation — array-only match body (no back-compat shim), new session-scoped match-detail query, `asOf`-anchored 12-day in-transit-deposit window

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Four implementation calls closing Phase 3 for `docs/work-log/2026-07-28-zeffy-batch-reconciliation.md`, on top of DECISION-036's schema ruling and the architect's Phase 2 seams:

1. **`POST .../match`'s request body drops the singular `transactionId` entirely in favor of `transactionIds: string[]` (array-only, min length 1) — no back-compat alias.** This route has exactly one caller in the codebase (`reconciliation-match-picker.tsx`), rewritten in this same feature; there is no external consumer to break. A 1-element array is the degenerate single-match case, so there is only ever one code path to maintain, per the architect's Phase 2 recommendation.
2. **A new read helper, `getMatchedTransactionsForSession()`, joins `ledger_reconciliation_matches` → `ledger_transactions` (one query, whole session, no N+1)** rather than trying to make `getBankLinesForSession()`'s `matchedTransactionIds: string[]` carry enough information to render Flow 2's expandable per-transaction list. `candidateTransactions` deliberately excludes already-matched rows, so nothing else in the existing data already supplied date/party/amount for a matched transaction plus the specific `matchId` its Unmatch button needs — inventing that shape as a second query, grouped client-side by `bankLineId`, keeps `BankLineWithMatch` itself simple (just the id array named in the binding decision) rather than overloading one type with two different UI needs.
3. **The month-gate carve-out window is 12 days, anchored to `asOf` (today), not `monthEnd`.** Justified from the verified 2026-07-28 case (rows dated 6/24-6/25 cleared the bank 6/29, a 4-5 day lag) plus Zeffy's ~7-day remittance cycle, rounded up with margin. Anchoring to `asOf` (mirroring `hasMonthElapsed()`'s existing injectable-`asOf`, local-getter pattern in the same file) is not a preference but a correctness requirement the architect flagged explicitly (§5): a `monthEnd`-relative window would exclude a forgotten, never-remitted batch forever as real time passes, which fails the treasurer's stated requirement that a long-stale batch must still flag. The carve-out is threaded through **both** `isMonthGatedForEntity()` and `getLatestOpenMonthForEntity()`'s own `blockingDates` filter — omitting the second would reintroduce the exact candidate-picker-truncation bug already fixed once for outstanding checks.
4. **Correcting a wrong pick inside a committed batch is "unmatch every row down to zero, then re-pick the full corrected set," not "add the missing row back in isolation."** The existing "bank line already has a match → 409" gate in `match/route.ts` stays unchanged (architect §4: a line is matched once, as a complete set) — a partial per-row unmatch leaves the line "claimed" and unable to accept a new POST until every remaining match on it is also removed. Accepted as bounded v1 friction per the binding decision (per-row-only unmatch); a fast-follow that relaxes the gate to "reject only when the line is already balanced" is named as a reversible follow-up if real usage makes this painful.

**Rationale:** All four favor the shape that keeps exactly one code path per concern (one match-body shape, one query per new UI need, one gate-relaxation rule) over a shape that would require either a second request format, an overloaded read type, or an unbounded month-gate exclusion that could hide a broken sync indefinitely.

**Impact:** `src/lib/reconciliation-queries.ts` (`getTieOutAssembly`/`getBankLinesForSession` fan-out fix + `BankLineWithMatch.matchedTransactionIds: string[]`, new `getMatchedTransactionsForSession`/`MatchedTransactionRow`), `src/app/api/admin/ledger/reconciliation/sessions/[sessionId]/match/route.ts` (batch body + 9-step validation + atomic insert), `src/lib/financial-report-queries.ts` (`isInTransitZeffyDepositRow`, `daysBetween`, `asOf` threaded through `isMonthGatedForEntity`/`getLatestOpenMonthForEntity`), `src/components/admin/ledger/reconciliation-match-picker.tsx` (multi-select + running-sum + Zeffy filter chip), `src/components/admin/ledger/reconciliation-matching-grid.tsx` (expandable "Matched · N" + per-row unmatch), `src/components/admin/ledger/guide/reconciliation-section.tsx` §10. Full API contract, query rewrites, and the nine named unit tests are in the Phase 3 section of the work-log.

---

## DECISION-050: Monthly Financial Statement — exclude Quicken-imported rows from One-Month cash bucketing; no fund-picker route segment; Annual-Budget-column balance rows cut from v1

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Three implementation calls closing Phase 3 for `docs/work-log/2026-07-28-monthly-financial-report.md`, on top of DECISION-049's placement ruling:

1. **`computeOneMonthCashActuals()`'s `reconciledAt` fallback excludes Quicken-imported rows rather than mis-bucketing them.** `scripts/import-quicken-ledger.ts` sets `reconciledAt: t.reconciled ? new Date() : null` — every historical reconciled row's `reconciledAt` is the 2026-07-20 import run's timestamp, not a real bank-clear date. Phase 1/2's "fall back to `reconciledAt` for legacy rows" language, read literally, would bucket roughly a year's worth of historical transactions into whichever single calendar month the import happened to land in — a silent, materially wrong number on a feature whose entire premise is "these numbers must never look wrong." The importer already tags every row it writes with a `[quicken-import]` marker in `memo` (`buildMemo()`); the query layer checks for that literal marker (colocated as its own constant in `financial-report-queries.ts`, not imported from `scripts/` — one-off scripts aren't meant to be an app dependency) and excludes matching rows from the One-Month column entirely, surfacing `hasUndatedHistoricalRows` in the footer. These rows are unaffected in the Twelve-Month/Budget columns (txnDate/posted-basis via `getFundReport()`, untouched by this problem). Only true legacy per-row-toggle rows (a human's real-time click, no import marker) use the `reconciledAt`-date fallback as originally recommended.
2. **The `[entitySlug]/[month]` route has no fund segment.** The seed migration (`0044_ledger_books.sql`) creates exactly one fund per (entity, exposed-kind) — `club`/`administrative`, `foundation`/`charitable` — so "which fund" is fully determined by `entitySlug` today; a fund-picker would be a UI control with only one possible choice. `getMonthlyStatement()` still takes a resolved `LedgerFund` and re-checks its `kind` against the allowlist (architect's ruling), so this stays correct if a second exposed-kind is ever seeded — the route just doesn't expose a control for a choice that doesn't exist yet.
3. **The reference reports' Annual-Budget-column "Beginning fund balance"/"Ending fund balance" rows are cut from v1** (rendered as "—"). Checking the actual PDF numbers against `getFundReport()`'s rollforward math confirms this figure isn't derivable from anything in this schema — it's a separate, hand-tracked estimate the prior treasurer kept outside the books software (the Foundation PDF's Budget-column beginning balance matches neither the Twelve-Month column's beginning balance nor any value the rolled-forward-opening logic can produce). Building it would mean inventing a new persisted "budgeted beginning balance" input with no authoring UI in scope — the same class of problem Phase 1 already deferred for per-line notes. Reversible scope cut, not a technical wall; flagged to the user for sign-off alongside the divergence-footnote wording, not blocking Phase 4.

**Rationale:** All three favor catching a real, high-stakes correctness gap (item 1) and not inventing new persisted inputs with no authoring surface (items 2's non-issue and item 3) over reproducing the reference layout at the cost of either wrong numbers or undisclosed scope creep.

**Impact:** `src/lib/financial-report-queries.ts` (`computeOneMonthCashActuals`'s three-tier fallback, `hasUndatedHistoricalRows` flag), `src/app/members/financial-reports/[entitySlug]/[month]/page.tsx` (no fund route segment), `src/components/members/monthly-statement-table.tsx` (Annual Budget column renders "—" on the two balance rows). Full contract in the Phase 3 section of the work-log.

---

## DECISION-049: Monthly Financial Statement — new `financial-report-queries.ts` sibling module; extend `getFundReport()` with an `asOfDate` bound instead of duplicating its rollforward math

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Phase 2 architectural ruling for `docs/work-log/2026-07-28-monthly-financial-report.md`. Two placement calls:

1. **`getFundReport(fundId, fiscalYear)` gains an optional third argument, `opts?: { asOfDate?: string }`**, narrowing the upper bound of its transaction query from "FY end" to `min(fyEnd, asOfDate+1 day)`. The FYTD-actuals, budget-variance, and rolled-forward book-balance figures the monthly statement needs are the *same figures* `getFundReport()` already computes for the admin Ledger — reimplementing that rollforward/budget/cause-line logic in a new function would create a second, independently-maintained path to numbers that must never disagree with what the admin sees. `asOfDate` is additive and optional; every existing call site (the admin fund-report page, budget editor) is unaffected because it's undefined there.
2. **A new sibling module, `src/lib/financial-report-queries.ts`**, holds everything that is genuinely new: the bank-cleared-date "One-Month" column (joining `ledgerTransactions` → `ledgerReconciliationMatches` → `ledgerBankLines.postingDate`, with the `reconciledAt`-fallback for legacy-toggled rows), the transaction-level reconciliation gate (generalizing `getOverview()`'s `unreconciledPriorMonth` predicate to an arbitrary month boundary instead of "today"), the divergence footnote between book balance and one-month cash net, and the member-exposed-fund allowlist (`fund.kind IN ('administrative','charitable')`). This mirrors the precedent already set by `reconciliation-queries.ts` being split from `ledger-queries.ts` (same file's own header cites that split as "a distinct feature surface built on top of the existing ledger_transactions table, not a rework of it") — the monthly statement is likewise a distinct read surface composing the existing engine, not a rework of it.

**Rationale:** The single most load-bearing risk this feature carries (per Phase 1) is member-visible numbers silently drifting from the admin Ledger's numbers. Keeping exactly one function responsible for "what does the book say FYTD/ending balance is" — extended, not forked — forecloses that risk at the architecture level rather than relying on discipline at the query-writing level. The bank-cleared-date lens has no existing home to extend (nothing in `ledger-queries.ts` today buckets by `postingDate`), so it gets a new file rather than being wedged into `getFundReport()` as an unrelated third concern.

**Impact:** `src/lib/ledger-queries.ts` — `getFundReport()` signature gains `opts?: { asOfDate?: string }` (additive, backward-compatible). New file `src/lib/financial-report-queries.ts` — exports a single entry point (name TBD by tech-lead, e.g. `getMonthlyStatement(fundId, year, month)`) returning a discriminated union (`{ status: 'gated' } | { status: 'ready', statement: ... }`) so "not yet reconciled" and "reconciled, zero activity" never collapse into the same shape. New route `src/app/members/financial-reports/...` (Server Components) and `src/components/members/` additions consume only this module's aggregated return type — never raw `ledgerTransactions` rows.

---

## DECISION-048: Labeled cause budget lines — API contract closing Phase 3 (id-dispatch on one route, no in-place cause change, insert-not-upsert on create, entity-scoped label autocomplete)

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Four implementation calls closing Phase 3 for `docs/work-log/2026-07-28-ledger-labeled-cause-lines.md`, left open by DECISION-047 ("exact HTTP verbs, request/response shapes, and the duplicate-`(cause,label)` error contract are tech-lead's call"):

1. **One route, dispatched by the presence of `id`, not a new endpoint.** `PATCH /api/admin/ledger/budgets/cause-lines` still handles both "create the first/next line" (no `id` in the body) and "edit an existing line's amount and/or label" (`id` present) — matching B-17's existing route-count discipline (DECISION-046) rather than adding a third route for what is, from the client's perspective, one form submitting either an add or a save.
2. **Cause is fixed at creation; there is no in-place cause change in this increment.** Phase 1 named exactly one edit verb for existing lines (label) and the binding decision's own wording scopes the single-`UPDATE` retirement of the delete+recreate hack to "edit-amount + edit-label" — not cause. Moving a line to a different cause is DELETE the old line + CREATE a new one, two calls that already exist, rather than a third mutable field on `UPDATE`. This narrows what B-17's shipped UI technically allowed (every committed row had a live cause `<select>`) — flagged explicitly to the user in the Phase 3 doc as a reversible scope cut, not a hard technical constraint, since adding `cause` as an optional third `UPDATE` field later is mechanically trivial (same collision-check codepath).
3. **`createBudgetCauseLine` is a plain `INSERT` with a pre-check, not `onConflictDoUpdate`.** B-17's shipped upsert silently merged a same-cause write into the existing row; under the new model that exact mechanism would silently merge two *distinct, differently-labeled* lines the moment a duplicate `(cause, label)` was submitted — precisely the failure this increment exists to prevent (architect's Phase 2 ruling, DECISION-047 item 3). A `SELECT`-then-`INSERT` gives a clean `409 duplicate_cause_label` in the common case; the `UNIQUE(budget_id, cause, label)` constraint is race-condition defense-in-depth, caught and mapped to the identical response. Seeding keeps upsert semantics (renamed to `upsertBudgetCauseLineForSeed`, hardcoded `label: ''`) since re-running "seed from last year" must still update an existing generic line, not 409 against itself.
4. **The `<datalist>` autocomplete source is scoped to the entity, not the single fund being edited.** `getBudgetCauseLineLabels(entityId)` joins `ledger_budget_lines → ledger_budgets → ledger_funds` and filters on `entity_id`, read once per page load and shared across every `BudgetEditor` instance on that page (both `budgeting/page.tsx`, which renders all of an entity's funds at once, and `[fundSlug]/report/page.tsx`, which renders one). A label used under a sibling fund in the same entity (e.g. Foundation's charitable fund and its scholarship fund) is a reasonable suggestion even for the fund currently being edited — it's an optional autocomplete hint, not a constraint, so an irrelevant suggestion is harmless where a missed one would undermine the whole point of offering consistency across entries.

**Rationale:** All four favor the smallest new surface that satisfies DECISION-047's binding shape (id-keyed writes, `NOT NULL DEFAULT ''` label, one blank per cause) over inventing new endpoints, new mutable fields, or a narrower autocomplete scope that Phase 1's own Gap 8 ("WARM" vs "W.A.R.M." vs "Warm Inc" drifting *across categories or fiscal years*) already argued against.

**Impact:** `src/lib/ledger-queries.ts` (`upsertBudgetCauseLine` split into `createBudgetCauseLine`/`updateBudgetCauseLine`, `deleteBudgetCauseLine` re-keyed to `id`, the former upsert renamed `upsertBudgetCauseLineForSeed` and its conflict target widened to three columns, new `getBudgetCauseLineLabels`), `src/app/api/admin/ledger/budgets/cause-lines/route.ts` (id-dispatch, `reason` now on the wire), `src/app/api/admin/ledger/budgets/seed/route.ts` (one-line call-site rename), `src/components/admin/ledger/budget-cause-editor.tsx` (cause `<select>` only on never-saved rows; grouped-by-cause display for committed ones). Full request/response shapes and the ten named unit tests are in the Phase 3 section of the work-log.

---

## DECISION-047: Labeled cause budget lines — `label` column shape, constraint swap on a populated table, id-keyed write model

**Status:** Resolved
**Date:** 2026-07-28

**Decision:** Three structural calls closing Phase 2 for `docs/work-log/2026-07-28-ledger-labeled-cause-lines.md` (B-17 follow-up, relaxing DECISION-045's `(budgetId, cause)` uniqueness to allow multiple labeled lines per cause):

1. **`label` is `TEXT NOT NULL DEFAULT ''`, not nullable.** The binding functional rule (Chris, 2026-07-28) is "one blank label per cause, plus any number of distinctly-labeled lines" — that requires blank to be a real, collidable value. Postgres unique constraints treat `NULL <> NULL`, so a nullable `label` column under a plain `UNIQUE(budget_id, cause, label)` constraint would silently *allow* unlimited blank-label duplicates per cause — exactly the case that must be blocked. `NOT NULL DEFAULT ''` makes blank an ordinary string that collides with itself, so the existing v1.40.0 rows (which get backfilled to `label = ''` by the same `ADD COLUMN ... DEFAULT ''` statement, metadata-only under Postgres's fast-default path) become each cause's one legitimate "generic" line without any explicit backfill loop.
2. **Uniqueness is a plain composite constraint, `UNIQUE(budget_id, cause, label)` — no partial or expression index.** Because `label` can never be `NULL` under Item 1, a `COALESCE(label, '')`-based partial/expression unique index would be solving a problem that no longer exists; it adds a second, less-obvious mechanism for zero benefit over the plain constraint. The migration swaps the existing `ledger_budget_lines_budget_cause_key` (on `(budget_id, cause)`) for a new `ledger_budget_lines_budget_cause_label_key` (on `(budget_id, cause, label)`). Order of operations, all idempotent so the migration is safe to replay on every deploy: (a) `ALTER TABLE ... ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT ''` — must run first, since the new constraint references the column; (b) drop the old constraint guarded by `IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ...)`; (c) add the new constraint guarded by the equivalent `IF NOT EXISTS` check. This is safe against the live populated table (both dev and production carry v1.40.0 rows) because the *old* constraint was actively enforced the entire time those rows were written — no two existing rows share `(budget_id, cause)`, so they trivially satisfy the new, stricter `(budget_id, cause, label='')` constraint too; the swap cannot produce a duplicate-key error against existing data.
3. **Row identity moves from `(budgetId, cause)` to the line's own `id` for every write.** `upsertBudgetCauseLine`'s cause-keyed `onConflictDoUpdate` and `deleteBudgetCauseLine`'s cause-keyed lookup both stop being viable the moment a cause can have more than one row — cause is no longer sufficient to address a specific line. Create (no id yet) stays close to today's shape (resolve/create the parent `ledger_budgets` row, then insert the child, validating the new `(cause, label)` uniqueness server-side as a 409/400 rather than relying on `onConflictDoUpdate` to silently merge two distinct lines). Edit-amount and edit-label both become a single `UPDATE ledger_budget_lines SET ... WHERE id = $1` — no more delete-then-recreate, which retires the narrow "line transiently gone" failure window `budget-cause-editor.tsx`'s cause-rename path carried in B-17 Increment A. Delete becomes `DELETE ... WHERE id = $1`. All three still resolve the parent's `entityId`/`fiscalYear` via a join back to `ledgerBudgets` for `assertBudgetUnlocked()` — the lock check is unaffected in substance, only in how the row is found first.

**Rationale:** All three favor the shape that is correct by construction over a shape that requires the write path to remember an extra rule. A `NOT NULL DEFAULT ''` column plus a plain composite unique constraint enforces "one blank per cause" at the database level with no special-cased query logic; an id-keyed write model matches the row's actual identity now that two rows can share every other field, and eliminates a known, previously-disclosed class of bug (delete+recreate as a stand-in for rename) rather than doubling that risk onto a second editable field (label).

**Impact:** `src/lib/db/schema.ts` (`ledgerBudgetLines`: new `label` column, constraint renamed to `ledger_budget_lines_budget_cause_label_key` on `(budgetId, cause, label)`), a new idempotent migration under `drizzle/migrations/` (next number after `0063_ledger_budget_lines.sql`), `src/lib/ledger-queries.ts` (`upsertBudgetCauseLine`/`deleteBudgetCauseLine` split into id-keyed create/update/delete operations), `src/app/api/admin/ledger/budgets/cause-lines/route.ts` (request/response shapes gain `id` and `label`), `src/components/admin/ledger/budget-cause-editor.tsx` (rows keyed by `id` once committed; cause-rename-via-delete+PATCH path removed in favor of in-place label/amount edits). Exact HTTP verbs, request/response shapes, and the duplicate-`(cause,label)` error contract are tech-lead's call in Phase 3.

---

## DECISION-046: Cause-tagged budget line items — API surface (no "enter breakdown" endpoint; a dedicated collapse endpoint; seed extension is additive; category eligibility predicate)

**Status:** Resolved
**Date:** 2026-07-27

**Decision:** Four implementation calls closing the Phase 3 design for `docs/work-log/2026-07-27-ledger-cause-budget-lines.md` (B-17 Increment A), left open by DECISION-045's schema/taxonomy ruling:

1. **Entering breakdown mode has no dedicated server endpoint.** The generic `PATCH /api/admin/ledger/budgets/cause-lines` upsert route doubles as the entry point for a category's first cause line. "Preserving the existing lump-sum amount as one `Other community support` line" (Human Answer 4) is a **client-side pre-fill**: clicking "Break down by cause" flips local component state to show one row pre-filled with `cause: OTHER_COMMUNITY_SUPPORT_CAUSE` and `amountCents` = the category's current lump-sum value, and nothing is written until that row commits via the normal blur/Enter pattern. Rejected alternative: a dedicated `POST .../cause-lines/enter-breakdown` endpoint that reads the current lump sum server-side and writes the first line atomically — this would be more "transactionally honest" (no window where the UI shows a pending conversion that hasn't saved), but it's a second endpoint and a second code path for behavior the existing `BudgetEditor` UX (nothing saves until blur/Enter, same as every other row in this editor) already covers correctly. If real usage shows treasurers losing the pre-filled row by navigating away, revisit.
2. **Collapsing breakdown → lump-sum (`POST .../cause-lines/collapse`) does not recompute the parent total — it deletes the children and leaves `ledger_budgets.annualAmountCents` untouched.** This works *because* every prior write already maintains "parent total = sum of children" as a standing invariant, so the parent's stored number is already correct the instant before collapse. No separate summing step is needed or safer than trusting the invariant.
3. **`POST /api/admin/ledger/budgets/seed` is extended additively (`seedCauseLines?: boolean`, default `false`), not split into a second route.** Cause-line seeding reuses the exact same `db.transaction()` as the existing category-level seed loop — a lock rejection partway through must roll back both lump-sum and cause-line writes atomically via the existing `SeedLockedError` pattern, which only holds if they share one transaction.
4. **Category eligibility for showing the "Break down by cause" affordance is `flow === "expense" && categoryCountsAsGiving === true`** (fund-kind eligibility is implicit — `BudgetEditor` only ever renders one fund's categories). This extends Phase 1 Gap 2's picker-level exclusion of the "Fundraising event costs" *cause value* to the category level too: a category already flagged `countsAsGiving = false` (ops, insurance, fundraising overhead — DECISION-030) has no giving-cause story to tell, so it shouldn't offer the picker at all. This is a functional extension beyond what Phase 1/2 explicitly ruled on, not a re-litigation of either — flagged in the Phase 3 doc so it's visible and reversible (one predicate change) if the user wants breakdown offered more broadly.

**Rationale:** All four favor the smallest number of new endpoints/branches that still satisfy the bound Phase 1/2 requirements, reusing `BudgetEditor`'s existing "nothing saves until commit" UX and the seed route's existing single-transaction/rollback pattern rather than inventing parallel ones.

**Impact:** `src/app/api/admin/ledger/budgets/cause-lines/route.ts` (new, PATCH + DELETE), `src/app/api/admin/ledger/budgets/cause-lines/collapse/route.ts` (new, POST), `src/app/api/admin/ledger/budgets/seed/route.ts` (extended), `src/lib/ledger-queries.ts` (`upsertBudgetCauseLine`, `deleteBudgetCauseLine`, `collapseBudgetCauseLines`, `computeCauseSeedForCategory`), `src/components/admin/ledger/budget-editor.tsx` and the new `budget-cause-editor.tsx`. Full request/response shapes and the unit-test list are in the Phase 3 section of the work-log.

---

## DECISION-045: Cause-tagged budget line items — taxonomy promoted to `src/lib/ledger.ts`, `ledger_budget_lines` child table over a nullable-cause column

**Status:** Resolved
**Date:** 2026-07-27

**Decision:** Two structural calls closing Phase 2 for `docs/work-log/2026-07-27-ledger-cause-budget-lines.md` (B-17 Increment A), left open by Phase 1 (analyst Gap 3, Gap 4):

1. **The cause taxonomy's runtime home is `src/lib/ledger.ts`**, as a new exported const array (the 9-value list minus `"Fundraising event costs"`, i.e. 8 real causes) plus the literal `"Other community support"` re-exported from the same module — not re-typed — so it round-trips exactly with `bucketGivingByCause()`'s existing null-cause label. `ledger.ts` has zero imports today (pure functions, no DB access) and is already the home for every other cross-cutting Ledger pure helper (`validateBudgetLineInput`, `isBudgetLocked`, `deriveSeedLinesForFund`, `bucketGivingByCause`) — it is both server- and client-importable, which a cause picker component and a server-side 400-rejection check both need from the same source. A validator (`isValidBudgetCause` or equivalent) ships alongside it, mirroring `validateBudgetLineInput`'s pattern. `scripts/import-quicken-ledger.ts`'s `deriveCause()` keeps its own matching *rules* (payee/memo/category → cause) but should import the *value* consts from `ledger.ts` in Phase 4 rather than maintaining a second private copy of the same strings — one taxonomy, not two that must be kept in sync by convention. B-18 (structured cause on transactions/reimbursements) reuses this exact same const and validator; no second re-home.
2. **Schema shape: a `ledger_budget_lines` child table, FK'd to `ledger_budgets.id`** (cascade delete), not a nullable `cause` column added to `ledger_budgets` itself. Recommended shape: the existing `ledger_budgets` row stays the rolled-up total for its `(fundId, fiscalYear, categoryId, flow)` tuple — read by every existing consumer (`getFundReport`, `budgetVariance`, guided-budgeting seed) completely unmodified — while `ledger_budget_lines` rows hold the cause-level detail. Any write to a category's cause lines is one transaction that upserts/deletes the child rows *and* recomputes `ledger_budgets.annualAmountCents` as their sum, funneled through the existing `upsertBudgetLine()`/`assertBudgetUnlocked()` core (or a sibling that shares its transaction and lock check) — not a second, independent enforcement point. "Breakdown mode" is not a separate boolean; it is simply "this budget row has 1+ child rows." Emptying a category to zero cause lines deletes the parent `ledger_budgets` row too, mirroring today's existing `annualAmountCents: null` → delete-the-row behavior exactly, so "no target set" only ever has one representation regardless of which mode produced it. Uniqueness: `(budgetId, cause)` on the child table — sufficient to satisfy "one line item per (cause, category, FY, flow)" because `budgetId` already uniquely identifies that tuple via `ledger_budgets_fund_year_cat_flow_key`. `cause` stays free `text`, validated at the app layer against the Item 1 taxonomy — no DB CHECK/enum, consistent with DECISION-041's precedent for this codebase's other app-layer-enforced text fields (`ledger_transactions.status`, `beneficiary_cause` itself).

**Rationale:** The child-table shape structurally prevents the lump-sum/breakdown ambiguity Phase 1 Flow 3 flagged (a single row can never simultaneously mean "the one target" and "one of several targets" for the same tuple), and keeping `ledger_budgets.annualAmountCents` as an always-current rolled-up cache means zero changes are required to any existing report/variance/seed read path in this increment — the blast radius stays contained to the new write path and the new UI, not every consumer of budget totals. The taxonomy's home in `ledger.ts` follows the file's own established convention (every other shared, pure, cross-cutting Ledger helper already lives there) rather than inventing a new module for a single const array.

**Impact:** `src/lib/db/schema.ts` (new `ledgerBudgetLines` table, added before its matching migration), a new idempotent migration under `drizzle/migrations/`, `src/lib/ledger.ts` (taxonomy const + validator), `src/lib/ledger-queries.ts` (new write/read functions alongside `upsertBudgetLine`/`assertBudgetUnlocked`), `scripts/import-quicken-ledger.ts` (Phase 4 refactor to import the shared consts instead of its own private copies). Full DDL, function signatures, and API contract are tech-lead's call in Phase 3 — this decision fixes the shape, not the column list.

---

## DECISION-044: Budget approve/lock API surface — route names, no chained category+amount write, lock state read via query function not a GET route, re-lock requires explicit unlock first

**Status:** Resolved
**Date:** 2026-07-27

**Decision:** Four implementation calls closing the Phase 3 design for `docs/work-log/2026-07-27-ledger-budget-approve.md`, all left open by the architect (Phase 2, Suggestions 1 and 3):

1. **Route names:** `POST /api/admin/ledger/budget-approvals` (approve/lock) and `POST /api/admin/ledger/budget-approvals/unlock` (unlock) — not nested under `/budgets/`, since `ledgerBudgetApprovals` is its own resource keyed by `(entityId, fiscalYear)`, not a budget line.
2. **`POST /api/admin/ledger/categories` does not accept an inline `annualAmountCents`.** Creating a category and setting its first dollar amount stay two separate calls (`POST /categories` then the client's existing `PATCH /budgets` on blur, unchanged) rather than one endpoint doing both. A brand-new category is created with no budget line at all — it appears in `BudgetEditor` as an empty-amount row ready to type into, matching Phase 1 Flow 1's stated outcome exactly. Chaining would mean the categories route re-implements amount validation that already lives in `validateBudgetLineInput`/`upsertBudgetLine`, for a save-two-round-trips optimization on an occasional, low-cardinality action (a few new categories per year, per Phase 1's own cadence estimate).
3. **No new `GET` route for lock state.** `budgeting/page.tsx` is a Server Component that already fetches every other piece of page data (`getFunds`, `getFundReport`, `computeSeedFromPriorYear`) by calling `ledger-queries.ts` functions directly, never through an internal API round-trip. The new `getBudgetApproval(entityId, fiscalYear)` query function follows that existing convention rather than introducing the first internal-fetch GET route on this page.
4. **Re-approving an already-locked `(entityId, fiscalYear)` returns `409`, not a silent overwrite.** Locking a second time without first calling unlock is rejected with `"This budget is already locked. Unlock it to make changes and re-approve."` — this forces the explicit unlock-then-relock sequence Phase 1's Flow 5 describes (reason captured, then re-approve) rather than letting a second `POST /budget-approvals` quietly replace the first approval's trio and erase which board vote is actually on record.

**Rationale:** All four choices favor matching an existing convention already established elsewhere in this file/module over inventing a new one for a feature that fires a handful of times per year. See Impact for the specific files each affects.

**Impact:** `src/app/api/admin/ledger/budget-approvals/route.ts` (approve), `src/app/api/admin/ledger/budget-approvals/unlock/route.ts` (unlock), `src/app/api/admin/ledger/categories/route.ts` (create, no amount param), `src/lib/ledger-queries.ts` (`getBudgetApproval`, no corresponding route), `src/app/(dashboard)/admin/ledger/budgeting/page.tsx` (calls `getBudgetApproval` directly). Full contracts in Phase 3 of the work-log.

---

## DECISION-043: Budget approve/lock modeled as a single status-flip row per (entity, fiscalYear), not an event log

**Status:** Resolved
**Date:** 2026-07-27

**Decision:** The new `ledger_budget_approvals` table (Phase 2 architectural review, `docs/work-log/2026-07-27-ledger-budget-approve.md`) is **one row per `(entityId, fiscalYear)`**, unique-constrained on that pair, carrying a `status` column (`'locked' | 'unlocked'`, default `'unlocked'`) plus current-state approval fields (`approvedByUserId`, `approvedAt`, `boardMinute`) and current-state unlock fields (`unlockedByUserId`, `unlockedAt`, `unlockReason`). Locking updates the approval trio and flips `status`; unlocking updates the unlock trio and flips `status` back — **neither action clears the other's fields**, so the most recent lock and the most recent unlock are both visible at once even after several lock/unlock cycles. This is **not** an append-only event log of every lock/unlock action.

**Rationale:** This mirrors the codebase's existing convention exactly rather than inventing a new one: `ledgerTransactions` (approval) and `ledgerReimbursements` (submit/approve/reject/pay) both model approval state as nullable current-state columns on a single row, never as a separate audit-event table — and there is no generic audit-log table in this schema to reuse (`googleGroupSyncLog` is sync-specific, not a generic audit mechanism). Budget adoption is a once-a-year, low-cardinality board action; an event-log table would add a second table, a list query, and a list UI for an action that fires a handful of times a year at most, with no stated requirement for a full history beyond "the most recent unlock is visible" (Phase 1, analyst). If a future increment needs full multi-cycle audit history, that's a new, separately-scoped feature — not a reason to over-build this one.

**Impact:** `src/lib/db/schema.ts` gets a new `ledgerBudgetApprovals` table; a matching idempotent migration (`drizzle/migrations/0062_ledger_budget_approvals.sql` or next available number) creates it and leaves existing `ledger_budgets` untouched. `assertBudgetUnlocked(entityId, fiscalYear)` (new shared guard) reads this table's `status` column. Follow-up: if the club later wants a full lock/unlock history (e.g., for 990 audit trail), add an event-log table then — don't retrofit this one to serve two shapes.

---

## DECISION-042: Guided budgeting — Activity fund balance tolerance set to ±$100

**Status:** Resolved
**Date:** 2026-07-27

**Decision:** `computeBudgetBalanceStatus()` (`src/lib/ledger.ts`, guided-budgeting increment) treats the Activity fund as balanced (`status: "ok"`) whenever `|budgetedIncomeCents - budgetedExpenseCents| <= 10_000` (±$100), and `warn` outside that band. Administrative uses a strict `income < expense` rule (no tolerance); Charitable/Scholarship are always `info` (planned drawdown is legitimate, never `warn`).

**Rationale:** Locked product decision 4 (Phase 1/2 of `docs/work-log/2026-07-27-ledger-guided-budgeting.md`) specified "Activity warns if net ≠ ~$0 (tolerance TBD — tech-lead specifies)" — the numeric value itself was left to Phase 3. The Activity fund is a pass-through clearing account for publicly-raised charitable money; "balanced" means planned receipts ≈ planned disbursements, not an exact-zero requirement. A treasurer hand-entering roughly a dozen category lines, each realistically rounded to the nearest $25–$50, will rarely land on an exact $0 net by design — a flat-dollar band absorbs that entry-level rounding noise without masking a genuine four-figure planning gap. Chosen as an absolute-dollar threshold (not a percentage of budget size) because the Activity fund's "near zero" target doesn't scale with fund size the way an operating-budget ratio would.

**Impact:** `src/lib/ledger.ts` — `computeBudgetBalanceStatus()`. Unit-tested at the boundary (net = exactly $100 → `ok`; net = $100.01 → `warn`; symmetric on the deficit side) in `src/lib/ledger.test.ts`. This is a starting default, not a number validated against a real budgeting season yet — flagged to the treasurer as adjustable after first use if it proves too tight or too loose. Presentation-only: never blocks a save, never stored.

---

## DECISION-041: Prospective members — no DB-level CHECK constraint for the `isActive`/`membershipStatus` invariant; application-level enforcement only

**Status:** Resolved
**Date:** 2026-07-26

**Decision:**

Adding `members.membershipStatus` (`prospective | active | ended`) per the prospective-members feature (`docs/work-log/2026-07-26-prospective-members.md`), the architect flagged a DB-level `CHECK` constraint enforcing `is_active = (membership_status = 'active')` as an optional hardening suggestion, noting no CHECK-constraint precedent existed in `drizzle/migrations/`. Declining it: this codebase already has an on-the-record decision *against* CHECK constraints on status-like text columns — `src/lib/db/schema.ts` lines 935, 958, and 1018 each carry `"No CHECK constraint on status — consistent with ledger_transactions.status pattern (inc1 precedent)"`. The invariant is enforced entirely in application code: every write path (`POST`/`PATCH /api/admin/members`, both membership-application approval branches, the roster-import scripts) derives `isActive` from `membershipStatus` via a single shared helper (`isActiveForStatus()` in `src/lib/members.ts`), never accepts a client-submitted `isActive`, and the invariant is regression-guarded by unit tests in `src/lib/members.test.ts`.

**Rationale:**

Adding a CHECK constraint here would introduce a new pattern this codebase has explicitly decided against elsewhere, not extend an existing one. It would also create an unrepresented-in-`schema.ts` database object to reason about on every future schema change — this project's Drizzle models have no first-class CHECK-constraint builder in use anywhere, and the invariant "`schema.ts` is the source of truth; anything in the live DB that isn't in `schema.ts` is dropped on the next `pnpm db:push`" makes an object Drizzle doesn't know about a standing risk, for a guarantee the application-level helper already provides. The partial unique index added in migration 0042 (`dues_settings`, similarly unrepresented in `schema.ts`) has run safely in production since — precedent that an unmanaged raw-SQL object is survivable, but that doesn't make adding a *second* undeclared kind of object (a CHECK constraint, a category this codebase has never used) the right default.

**Impact:**

`drizzle/migrations/0061_members_membership_status.sql` adds the column and backfill only, no CHECK constraint. `src/lib/members.ts` centralizes the invariant in `isActiveForStatus()`, `shouldProvisionOnMemberCreate()`, `shouldProvisionOnMemberUpdate()` — every write path must route through these, not reimplement the logic inline. If a future incident shows application-level enforcement was insufficient (e.g., a write path bypasses the helper), revisit this decision then, with that incident as the concrete justification a hypothetical one doesn't provide today.

---

## DECISION-040: Receipt storage moves to Postgres — `DatabaseReceiptStorage` adapter, `NODE_ENV`-gated selection (no new required env var), `@vercel/blob` removed

**Status:** Resolved
**Date:** 2026-07-21

**Decision:**

Add a third `ReceiptStorage` adapter, `DatabaseReceiptStorage`, backed by a new
dedicated table `ledger_receipt_files` (bytes live off the hot ledger/reimbursement/
acknowledgment rows, keyed by the existing opaque `receipts/<uuid>/<name>` key —
DECISION-020's key format is unchanged). `getReceiptStorage()`'s selection rule
changes from "`BLOB_READ_WRITE_TOKEN` present → Blob" to:

```
process.env.NODE_ENV === "production" → DatabaseReceiptStorage
otherwise (development, test)          → LocalReceiptStorage
```

**No new environment variable, in production or anywhere else.** `NODE_ENV` is
platform-set by `next build`/`next start` (true on every Vercel-hosted deployment —
Production *and* Preview, both of which share the same `DATABASE_URL` and neither
of which has a writable persistent filesystem) and by Vitest/Playwright/`pnpm dev`
for the other branch — never a value an operator manually configures per
environment, so it cannot be silently left unset the way `BLOB_READ_WRITE_TOKEN`
was. `LocalReceiptStorage` remains the zero-config dev/test adapter, and the
factory's `.receipt-store/` path never activates in any Vercel-built runtime.

`@vercel/blob` is dropped from `package.json`; `src/lib/receipt-storage/vercel-blob.ts`
is deleted outright, not kept behind a dead branch. The external dependency,
the token requirement, and the Hobby-plan Blob cap are fully eliminated, matching
the user's stated decision.

**Table shape** (`schema.ts` first, then an idempotent migration):

```ts
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() { return "bytea"; },
});

export const ledgerReceiptFiles = pgTable("ledger_receipt_files", {
  key: text("key").primaryKey(),               // receipts/<uuid>/<name> — DECISION-020 format
  contentType: text("content_type").notNull(),
  bytes: bytea("bytes").notNull(),
  byteSize: integer("byte_size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

This is the first use of Drizzle's `customType` in this codebase (no prior binary
column exists); it is not a new dependency — `customType` ships in `drizzle-orm/pg-core`,
already installed. A separate table (not a `bytea` column inline on
`ledger_transactions` / `ledger_reimbursements` / `ledger_acknowledgments`) keeps
those hot, frequently-`SELECT *`'d tables narrow — same reasoning that already
produced `ledgerFilings`, `ledgerReconciliationMatches`, etc. as side tables rather
than columns bolted onto a busy parent. Naming follows the `ledger_*` family since
100% of current consumers (ledger transactions, reimbursements, acknowledgment
letters) are Ledger-domain features. No `CHECK` constraint on `key`'s format,
consistent with this codebase's precedent of validating enum/pattern-shaped
columns at the app layer only (`ledger_transactions.status`, `ledger_reimbursements.status`).
10 MB receipts are trivial for Postgres `bytea`/TOAST and for `postgres.js`'s
message handling — no config changes needed.

`DatabaseReceiptStorage.save()` is `INSERT ... ON CONFLICT (key) DO UPDATE SET
content_type = excluded.content_type, bytes = excluded.bytes, byte_size =
excluded.byte_size` — preserves the interface's upsert semantics (matches Blob's
`allowOverwrite: true`, Local's unconditional `writeFileSync`). `read()` returns
`null` on a missing key (never throws); `delete()` is a no-op on a missing key
(never throws). The `ReceiptStorage` interface itself does not change.

**Two pre-existing defects are folded into this work, not deferred:**

1. **Orphan-bytes on receipt remove/replace** — `src/app/api/admin/ledger/transactions/[id]/route.ts`
   (~line 355) nulls `receiptStorageKey` without calling `getReceiptStorage().delete()`
   on the old key. Harmless under disposable Blob storage; becomes permanent,
   unbounded row growth inside the primary database once bytes live in Postgres.
   The acknowledgment-letter route already deletes-then-saves correctly — this
   fix makes the transaction-receipt path match the codebase's own established
   pattern. In scope for Phase 4, on the exact file this change touches.
2. **Byte-corruption guard adoption gap** — `receiptBytesToBodyInit()` is only
   called by 2 of 4 read routes; `acknowledgments/[id]/letter/route.ts` (line 77)
   and `members/reimbursements/[id]/receipt/route.ts` (line 50) still do the
   unguarded `stored.bytes.buffer` pattern. This project's DB driver is
   `postgres.js` (`drizzle-orm/postgres-js`), not `pg`/node-postgres — `postgres.js`
   decodes `bytea` via `Buffer.from(hexString, "hex")`, which is subject to the
   same small-allocation pooling behavior as `fs.readFileSync` (nonzero
   `byteOffset` into a shared pool ArrayBuffer for buffers under
   `Buffer.poolSize >> 1`). The exact bug class the guard exists for is reachable
   again on the new byte source, not just theoretically. Both remaining call
   sites route through `receiptBytesToBodyInit()` as part of this work, before
   the byte source changes underneath them.

Both are small, sit directly on files this change already modifies, and get
strictly worse (defect 1) or newly live again (defect 2) as a direct result of
the byte-source swap — bundled here rather than spun into separate bug-fix
work-log entries.

**Rationale:**

The user's whole motivation is eliminating a required-env-var-in-production
footgun (`BLOB_READ_WRITE_TOKEN` unset → silent fallback to `LocalReceiptStorage`
→ `fs.writeFileSync` on Vercel's read-only FS → 500 on every receipt upload).
`DATABASE_URL` is present in every environment, so naive "DB present → DB adapter"
logic was considered and rejected — it would force the DB adapter into local dev
and any future test that calls the factory, killing the zero-config `.receipt-store/`
dev experience and risking real network+DB round-trips in unit tests. An explicit
opt-in var (e.g. `RECEIPT_STORAGE=database`) was also rejected — it reintroduces
the exact same footgun class it's meant to replace: a manually-set flag that can
be forgotten, and forgetting it would silently reselect `LocalReceiptStorage` in
production, breaking uploads in exactly the way that triggered this work. Dropping
`LocalReceiptStorage` entirely (DB always) was rejected too — it would require a
reachable `DATABASE_URL` before any local contributor or CI run could exercise
receipts, with no adapter this project has ever built to mock that boundary.
`NODE_ENV === "production"` is the only signal that is both automatic (never a
human's job to set) and precisely correlated with "no persistent writable
filesystem is available" — which is the actual constraint driving adapter choice,
not the vaguer "are we in prod."

**Impact:**
- New: `src/lib/receipt-storage/database.ts` (`DatabaseReceiptStorage`).
- Removed: `src/lib/receipt-storage/vercel-blob.ts`; `@vercel/blob` dropped from `package.json`.
- `src/lib/receipt-storage/index.ts`: factory selection rule changes to the
  `NODE_ENV` check above; the FU-6 "warn in production, falling back to Local"
  log line is removed (Local can no longer be selected in production).
- `schema.ts` gains `bytea` customType export + `ledgerReceiptFiles` table; a new
  idempotent migration adds `CREATE TABLE IF NOT EXISTS ledger_receipt_files (...)`.
- `src/app/api/admin/ledger/transactions/[id]/route.ts`: Flow D gains a
  `getReceiptStorage().delete(oldKey)` call.
- `src/app/api/admin/ledger/acknowledgments/[id]/letter/route.ts` and
  `src/app/api/members/reimbursements/[id]/receipt/route.ts`: route reads through
  `receiptBytesToBodyInit()`.
- No data migration — no existing production receipts to move (user-confirmed;
  uploads have been failing since v1.31 shipped).
- No `FEATURES` change — this is a backend adapter swap, permissions are
  unaffected.
- Refines DECISION-020 (adapter selection rule and adapter roster both change;
  the `ReceiptStorage` interface and opaque-key/proxy-route model are unchanged
  and remain authoritative).

---

## DECISION-039: HEIC WASM decoder swap — `libheif-js` (`wasm-bundle` subpath) replaces `heic2any`, main-thread decode, no `next.config.ts` change

**Status:** Resolved
**Date:** 2026-07-21

**Decision:** Replace `heic2any` with `libheif-js@^1.19.8`, imported
exclusively via its `libheif-js/wasm-bundle` subpath
(`import("libheif-js/wasm-bundle")`), in `src/lib/heic-decode.ts`. Same
trigger condition as DECISION-038 (only after a native
`createImageBitmap()` failure on a HEIC/HEIF file in
`receipt-file-input.tsx`) and the same dynamic-`import()`-only,
own-async-chunk shape — Safari and every successful native-decode path
still never fetch it. `heic2any` is removed outright; no dual-decoder
fallback.

**Rationale:** `heic2any@0.0.4` embeds a `libheif` WASM build too old to
parse modern iPhone HEIC (10-bit `heix` + HDR gain-map `tmap`, 48 MP) —
reproduced against a real user photo (decode failure in 201 ms,
`Could not parse HEIF file`) in
`docs/work-log/2026-07-21-heic-modern-iphone-decode.md`. It's also
unmaintained since ~2021 with no newer release, so there's no "wait for
an update" option. `libheif-js@1.19.8` decodes the same file correctly
(independently re-verified in this review: 787 ms, correct 4284×5712
dimensions, non-blank RGBA output), is actively maintained (last
published 2025-06-12, steady history since 2020, explicit policy of
tracking upstream `libheif`), and carries zero transitive runtime
dependencies (strictly better than the `heic-decode` package DECISION-038
rejected for depending on `libheif-js` transitively — this decision takes
it directly instead).

`libheif-js` ships three entry points; unpacked the real tarball rather
than trusting the README. The default `libheif-js` import (2.1 MB,
"classic pure-JS" build) and the `libheif-js/wasm` split-asset entry
(Node-only `fs.readFileSync` of a separate `.wasm` file — no browser
story, would need real asset-pipeline config this project doesn't carry)
were both rejected. `libheif-js/wasm-bundle` (1.4 MB raw / ~521 KB gzip)
inlines its WASM as base64 in the JS — verified directly, no separate
`.wasm` fetch — the same packaging property that made `heic2any`
viable under DECISION-038's "no asset-pipeline/CSP changes" requirement.
Modest size increase over `heic2any` (~180 KB gzip) accepted as the cost
of a decoder that actually decodes the target files; it's still a single
lazy chunk under the same gate.

`libheif-js` decodes on the calling thread (no internal Worker, unlike
`heic2any`'s Blob-backed Worker). Re-verified 787 ms for the reproduction
file. Ruled acceptable for now without a Worker wrapper: the receipt
upload UI already shows a "Preparing photo…" state and disables the file
input during decode, this is an authenticated-treasurer, occasional-use
admin flow (not public or latency-sensitive), and a Worker wrapper would
add real marshaling complexity for a UX gain not currently needed.
Revisit if decode times grow or main-thread contention becomes an issue —
not filed as a backlog item by this decision, flagged in the work-log for
whoever hits it next.

**License class, addressed explicitly per this decision's own review
criteria:** `libheif-js`'s own `package.json` now declares
`"license": "LGPL-3.0"` directly for the wrapper (one notch stricter than
`heic2any`'s MIT-wrapper-around-LGPL shape — same underlying compiled
`libheif` either way, LGPL-3.0, unchanged from DECISION-038). DECISION-038's
acceptability reasoning applies unchanged: consumed unmodified as an npm
dependency (ordinary LGPL linking/consumption, not the modify-and-
redistribute case LGPL's copyleft targets), used strictly client-side,
decode-only, inside a small nonprofit's internal admin tool by an
authenticated treasurer converting a receipt photo they already possess —
not a commercial product, not redistributed as a standalone artifact. If
this judgment is ever revisited, the removal surface is still a single
dynamic-import call site. Zero transitive runtime dependencies, confirmed
by inspecting the installed package's `package.json` (no `"dependencies"`
key).

**Impact:** `package.json`: `heic2any` removed, `libheif-js@^1.19.8`
added. `src/lib/heic-decode.ts`: decoder call replaced; new RGBA→JPEG
canvas-encode glue added inside this file (libheif-js hands back raw
pixel data via `image.display()`, not a Blob) — lives here rather than in
`image-resize.ts` because that module owns *resizing an already-decoded
image*, a different concern from *encoding a decoder-specific raw pixel
buffer*; folding it in there would leak a decoder-specific data shape
into a module whose callers only ever hand it images/Blobs. Public
contract of `heic-decode.ts` is unchanged
(`decodeHeicFileToJpegBlob(file): Promise<Blob>`, `HeicDecodeStageError`,
stages `"chunk-load"`/`"decode"`, `classifyHeicDecodeFailure`, messages)
— `receipt-file-input.tsx` requires zero changes. No `next.config.ts`
change; no schema, route, or `FEATURES` change. Full reasoning, entry-
point comparison table, and implementation sketch in the Phase 2/3
sections of
`docs/work-log/2026-07-21-heic-modern-iphone-decode.md`.

---

## DECISION-038: HEIC WASM decode fallback — `heic2any` (MIT wrapper, embeds LGPL-3.0 libheif WASM), client-only, no `next.config.ts` change

**Status:** Superseded by DECISION-039 (dependency choice only — the
trigger condition, dynamic-import-only shape, and "own async chunk, never
loaded by Safari" invariant this decision established all still stand)
**Date:** 2026-07-21

**Decision:** Add `heic2any@^0.0.4` as the WASM HEIC decoder for
`docs/work-log/2026-07-21-receipt-heic-wasm-fallback.md`, chosen over
`libheif-js` and `heic-decode`. Dynamically imported (`import("heic2any")`)
from a new `src/lib/heic-decode.ts` module, itself imported only by the
existing client component `src/components/admin/ledger/receipt-file-input.tsx`
— triggered exclusively after a native `createImageBitmap()` failure on a
HEIC/HEIF file, so it never loads for Safari or for any successful
native-decode path. No schema, no server route, no `FEATURES` key, no
`next.config.ts` change.

**Rationale:** All three Phase 1-named candidates wrap the same underlying
decoder (libheif compiled to WASM); the choice came down to packaging and
API fit, verified by unpacking each tarball rather than trusting READMEs.
`heic2any`'s bundle embeds its WASM inline (no separate `.wasm` asset file,
instantiated inside a `Blob`-backed `Worker`), which is what makes the
"no bundler/asset-pipeline config needed" property true — the two
lower-level candidates consume libheif's raw Emscripten output and would
carry asset-loading risk this project's `next.config.ts` isn't currently
configured for. `heic2any` also has the best API fit: File/Blob in, JPEG
Blob out, feeding straight back into the existing `resizeImage()` canvas
pipeline in `image-resize.ts` without new pixel-buffer glue. Zero
transitive npm dependencies (`heic-decode` carries one: `libheif-js`).

**License class, addressed explicitly per this decision's own review
criteria:** `heic2any`'s own code is MIT (verified via its `LICENSE.md` and
`package.json`). It embeds a compiled build of **libheif**, which upstream
is **LGPL-3.0**, and HEIC's HEVC codec carries patent-pool licensing
considerations in principle. Judged acceptable for this project: consumed
unmodified as an npm dependency (ordinary LGPL linking/consumption, not the
modify-and-redistribute case LGPL's copyleft targets), used strictly
client-side and decode-only inside a small nonprofit's internal admin tool
by an authenticated treasurer converting a receipt photo they already
possess — not a commercial product, not redistributed as a standalone
artifact. If this judgment is ever revisited, the removal surface is a
single dynamic-import call site.

**Impact:** New `dependencies` entry in `package.json` (`heic2any`,
installed in Phase 4). New file `src/lib/heic-decode.ts` (pure failure
classifier + message lookup + one thin `import("heic2any")` wrapper,
mirroring the `image-resize.ts` pure-logic/DOM-glue split). No change to
`next.config.ts` — confirmed the existing CSP (`worker-src 'self' blob:`,
`script-src ... 'unsafe-eval' ...`) already permits the `Blob`-Worker/WASM
mechanics `heic2any` uses. Full reasoning and dependency-by-dependency
comparison in the Phase 2 section of
`docs/work-log/2026-07-21-receipt-heic-wasm-fallback.md`.

---

## DECISION-037: Treasury User's Guide — live-value scope limited to 990 determination + current settings recap, no `ensureFilingsForFY` write from the guide

**Status:** Resolved
**Date:** 2026-07-21

**Decision:** Of the whole guide, exactly two of eleven sections read the database — `compliance-calendar-section.tsx` (current FY 990 form determination, per entity) and `settings-section.tsx` (a "current values" recap of the five settings fields). Every other section, including all 14 compliance guardrails, is pure static JSX with thresholds phrased generically ("the amount configured on the Settings page," not a dollar figure). The two live reads happen once in `page.tsx` (`getEntities()`, `getComplianceOverview(entity.id, currentFiscalYear())` per entity, `getSettings()`) and are passed down as props — section components never fetch independently. The guide calls `getComplianceOverview()` directly and deliberately does **not** call `ensureFilingsForFY()` first, unlike `compliance/page.tsx`: `determine990Result` is computed from financial totals (gross receipts/assets) inside `getOverview()`, not from the `ledger_filings` rows `ensureFilingsForFY` seeds, so skipping it doesn't affect the one value the guide displays — and a read-only content page should never trigger a write side effect.

**Rationale:** Phase 1 (Pass 4) identified the drift risk — hardcoded example numbers ("reserves below $1,000") rot the moment a treasurer edits Settings — and named two ways to resolve it: phrase generically, or interpolate live. Phase 2 (Ruling 3) confirmed JSX can support either cleanly but explicitly punted the per-value choice to Phase 3. Blanket-applying live interpolation everywhere would maximize the DB-dependent surface of a page whose entire value proposition (Phase 1, Flow 1) is that static content has no failure path; going generic everywhere would leave the 990 determination — the one number in this guide with real legal-filing consequences if a successor reads a stale example — silently wrong. Splitting the difference by value, not by section-type convention, keeps the failure surface to the two places where being wrong actually costs something.

**Impact:** `page.tsx` needs `export const dynamic = "force-dynamic"` (matches every other Ledger subpage) and an inline try/catch per live read; `compliance-calendar-section.tsx` and `settings-section.tsx` accept an optional/nullable prop and render a one-line fallback ("Unable to load the current 990 determination — see the Compliance page." / "...see the Settings page.") on failure or on an empty `getEntities()` result, rather than the full-page `LoadErrorCard` treatment (that pattern is for a whole page failing to load, not one subsection of a long static page). The other nine sections have zero DB dependency and therefore zero new failure-path surface.

---

## DECISION-036: Bank Reconciliation Sessions (inc2) — three new tables, `reconciledSessionId` provenance pointer (not a parallel status), many-to-one-ready match links, hard immutability lock on cleared rows, overlap-hard/gap-soft period validation, reopen-ordering rule, deposit-slip-vs-check-number split

**Status:** Resolved (item 4 narrowed by DECISION-099 — a strictly-allowlisted `donorId`-only carve-out on the PATCH route; items 1, 2, 3, and 5–10 below are unaffected and still stand) (one upload per session amended by DECISION-135)
**Date:** 2026-07-21

**Decision:**

Phase 3 technical design for Bank Reconciliation inc2 (work-log:
`docs/work-log/2026-07-21-ledger-reconciliation-sessions.md`) locked the
following, building on this feature's Phase 2 rulings (same parent work-log,
`docs/work-log/2026-07-21-bank-reconciliation.md`):

1. **Three new tables, one new column, no second schema module:**
   `ledger_reconciliation_sessions` (bank account + statement period, opening/
   closing balances, `status` open|closed, upload metadata, close/reopen
   audit fields), `ledger_bank_lines` (parsed Chase CSV rows — signed
   `amountCents`, raw `checkOrSlipNumber`, `inStatementPeriod` flag, a
   `(sessionId, dedupeKey)` unique constraint), `ledger_reconciliation_matches`
   (bank line ↔ transaction links), and `ledgerTransactions.reconciledSessionId`
   (nullable FK, `ON DELETE SET NULL`).
2. **`reconciledSessionId` is a provenance pointer, not a parallel reconciled
   state** — modeled directly on DECISION-025's `sync_stale` precedent
   ("add a marker, don't fork state"). Session close still writes the same
   `ledgerTransactions.reconciled`/`reconciledAt` columns the legacy per-row
   toggle already writes; the new column only records *which session, if
   any,* set them. Reopen reverts only rows where `reconciledSessionId`
   points at itself. The legacy toggle route is extended to clear
   `reconciledSessionId` to null on every write (either direction) — an
   out-of-band correction always supersedes session provenance, so the two
   mechanisms can never end up pointing at stale, conflicting state.
3. **Match-link cardinality is many-to-one-ready without a future schema
   change.** `ledger_reconciliation_matches.transactionId` is `UNIQUE`
   forever (a book row clears against exactly one bank line, even after
   inc3). `bankLineId` is deliberately **not** unique at the schema layer —
   inc2's `/match` route enforces a 1:1 rule itself (reject if the bank line
   already has a match), which inc3 can simply remove at the route layer to
   enable Zeffy lump-deposit batch matching, with zero migration required.
4. **Reconciled-row immutability: a full lock, not a `syncStale`-style
   silent-degradation marker.** A transaction with `reconciledSessionId` set
   cannot be edited (any field) or deleted via the standard transaction
   routes until its closing session is reopened — structurally identical to
   the existing `approvedAt` guard. This was a genuine choice (the architect
   flagged reusing `syncStale` as a reasonable alternative); the harder lock
   was chosen because this feature's defining decision is a **hard** tie-out
   with no discrepancy-note escape hatch (User Decision, parent work-log
   Phase 1) — silently degrading a closed session's arithmetic via an
   unflagged edit would contradict that decision's spirit. `syncStale`
   keeps its original, narrower scope (a dues-payment source edit after
   reconcile).
5. **Period validation splits hard-block from soft-warning.** Overlapping
   periods on the same bank account are a hard block (409) at session
   creation, checked against sessions of *any* status, inclusive of shared
   boundary days. Non-contiguous periods (a gap between the prior session's
   close and this session's start) are a **soft, non-blocking** warning only
   — required to keep the User Decision supporting arbitrary historical
   periods (the 24-month T-13 backlog, worked non-sequentially) functional,
   while the one thing that would actually corrupt tie-out math (double-
   claimed bank-statement days) stays hard-blocked.
6. **Reopen ordering rule.** A closed session cannot be reopened if any
   *later-period* closed session exists for the same bank account — standard
   bank-rec discipline preventing an inconsistent audit trail from revisiting
   an earlier period after later periods have already finalized on top of it.
7. **Deposit-slip vs. check-number split, resolving inc1's forwarded Phase 6
   note.** Chase's own "Check or Slip #" CSV column is stored verbatim on
   every bank line regardless of sign (no schema fork). It is copied into a
   newly created transaction's `checkNumber` field only when the bank line
   is a debit (negative `amountCents`); for a credit/deposit line, the value
   is never auto-populated into `checkNumber`, since Chase's column
   conflates "check number" and "deposit slip number" — the exact category
   confusion T-21/DECISION-034 uncovered on the `payment_method` side. This
   keeps inc3's future check-number-first auto-match matching key clean.
8. **Bank lines store signed cents, diverging from `ledgerTransactions`'
   positive-only + `flow` model.** Deliberate: a bank line has no `flow`
   until matched to a book row; forcing a sign-to-flow translation at parse
   time would be a premature, lossy interpretation this staging table
   doesn't need.
9. **Parse-and-discard confirmed at the implementation level:** the CSV
   upload route never persists the uploaded file; only derived
   `ledger_bank_lines` rows are written, per the architect's Phase 2 ruling.
10. **No new `FEATURES` key.** `LEDGER_RECORD` gates create/upload/match/
    unmatch/create-from-bank-line/close; `LEDGER_MANAGE` gates reopen;
    `LEDGER_VIEW` gates reads — all enforced server-side in each route body.

**Rationale:**

Every structural choice here reuses an existing, proven shape in this
codebase (DECISION-025's marker-not-fork precedent, the `approvedAt`
immutability idiom, DECISION-035's last-state-only audit-field trio) rather
than inventing a new convention. The two genuinely new pieces of judgment —
the immutability lock's strictness and the overlap/gap split — both follow
directly from the User's explicit hard-tie-out and historical-backlog
decisions rather than from an assumed default.

**Impact:**

- `src/lib/db/schema.ts` — three new tables (`ledgerReconciliationSessions`,
  `ledgerBankLines`, `ledgerReconciliationMatches`) plus
  `ledgerTransactions.reconciledSessionId`.
- New migration `00NN_ledger_reconciliation_sessions.sql` — number is
  next-free at implementation time (`0057_ledger_receipt_waiver.sql` is
  latest as of this writing, claimed by the concurrent transaction-receipts
  work; expect `0058+`, implementer re-checks).
- `src/app/api/admin/ledger/transactions/[id]/reconcile/route.ts` — clears
  `reconciledSessionId` to null on every toggle write.
- `src/app/api/admin/ledger/transactions/[id]/route.ts` — new immutability
  guard mirroring `approvedAt`'s.
- New `src/lib/reconciliation.ts` (+ `reconciliation.test.ts`, 22 named
  tests) and `src/lib/reconciliation-queries.ts`.
- New API routes under `src/app/api/admin/ledger/reconciliation/sessions/`
  (create, list, detail, upload, match, unmatch, create-from-bank-line,
  close, reopen).
- New admin pages under
  `src/app/(dashboard)/admin/ledger/reconciliation/` and eight new
  components under `src/components/admin/ledger/`; new `admin-sidebar.tsx`
  nav entry.
- Implementer sequence: database-admin → api-developer → ux-developer.

---

## DECISION-035: Transaction Receipt Upload + Waiver — column rename to `receipt_storage_key`, three-column waiver (not a side table), `LEDGER_MANAGE` gating, shared `RECEIPT_KEY_REGEX`, downscale numbers, `all` pseudo-fund-slug for the guardrail link

**Status:** Resolved
**Date:** 2026-07-21

**Decision:**

Phase 3 technical design for Transaction Receipt Upload (work-log:
`docs/work-log/2026-07-21-transaction-receipts.md`) locked the following, building on Phase 2's
architectural rulings:

1. **`ledger_transactions.receipt_url` → `receipt_storage_key`, nullable, data-free rename.**
   Verified 0/147 expense rows have a non-null value (Phase 2 read-only query), so this is a pure
   rename with no backfill branch — copies DECISION-020's opaque-key + proxy-route pattern
   already proven for member reimbursements, except nullable (an expense transaction can
   legitimately lack a receipt; a reimbursement request cannot). Migration
   `0057_ledger_receipt_waiver.sql` guards the rename for both "old column still present" and
   "already renamed" states so it's safe to re-run on every deploy.
2. **Waiver = three nullable columns on `ledger_transactions`, not a side table:**
   `receiptWaivedAt` / `receiptWaivedByUserId` / `receiptWaiverReason`. Same shape as this table's
   existing `approvedAt`/`approvedByUserId`/`rejectionReason` — a 1:1, low-cardinality
   who/when/why annotation, not a 1:many relationship that would justify a table. Un-waiving
   clears all three (reversible, not an append-only audit log — the user asked for a recorded
   reason for the *current* state, not a history of every waive/unwaive cycle).
3. **Waiving is gated `LEDGER_MANAGE`, not `LEDGER_RECORD`.** Waiving suppresses a compliance
   signal — a judgment call over whether a control requirement applies to a row — which is the
   same tier distinction that already separates `LEDGER_APPROVE` from `LEDGER_RECORD` for
   approve/reject. If waiving were gated `LEDGER_RECORD`, anyone who can enter a transaction could
   silently zero out the compliance count. No new `FEATURES` key was needed — `LEDGER_MANAGE`
   already exists for exactly this class of structural/governance authority over the books.
4. **Route shape:** `POST /api/admin/ledger/transactions/upload` (flat, no `[id]` — mirrors the
   reimbursement upload precedent, since a receipt can attach before the transaction record
   exists), `GET /api/admin/ledger/transactions/[id]/receipt` (proxy view), and
   `POST`+`DELETE /api/admin/ledger/transactions/[id]/receipt/waive` (waive / un-waive) as a
   dedicated sibling sub-route — matching this codebase's established precedent
   (`/approve`, `/reject`, `/reconcile`, `/acknowledge`) of a permission-tier step-up living in
   its own route file, never a conditional branch inside the shared PATCH handler.
5. **`RECEIPT_KEY_REGEX` hoisted** from its two duplicated definitions
   (`src/app/api/members/reimbursements/route.ts` and `.../[id]/route.ts`) into a single export
   in `src/lib/receipt-storage/index.ts`, imported at all four call sites (the two existing plus
   the two new transaction routes) rather than pasting a third copy.
6. **Downscale target: 1600px longest edge, JPEG quality 0.82; PNG converts to JPEG; PDF passes
   through untouched; HEIC stays out of scope** (the existing magic-byte/accept-list boundary
   never admitted it). 1600px keeps typical receipt text legible on zoom while shedding a modern
   phone photo's native 3000-4000px dimension; 0.82 is above the quality where JPEG block
   artifacts become visible on small receipt-font text. Pure dimension math lives in a new
   `src/lib/image-resize.ts` (unit-testable, no DOM); canvas/`toBlob()` glue is a thin client
   component, mirroring the `permissions.ts`/`permissions-server.ts` pure/environment split.
7. **Guardrail-to-list link resolves the fund-scoped-vs-entity-scoped mismatch (Phase 2 Ruling 7)
   via a new `all` pseudo-fund-slug**, not a new page. The compliance guardrail count is computed
   per-entity across all of that entity's funds, but the only filterable transaction list is
   fund-scoped. `[fundSlug]/page.tsx` gains a special case for the literal segment `all`: skip the
   single-fund lookup and fund-specific balance/budget chrome, render only the shared header and
   a transaction table built without a `fundId` filter. `GuardrailFlag` gains an optional
   `linkHref`, populated by Check 11 as
   `/admin/ledger/all?entity=<slug>&fy=<fy>&receipt=missing`, and both rendering call sites
   (`ledger-entity-detail.tsx`, `compliance/page.tsx`) render it generically.
8. **Uploading a real receipt onto a waived row clears the waiver** (not the reverse; removing a
   receipt does not waive it). An actual receipt supersedes an administrative excuse; the
   alternative (both fields set simultaneously) is an unresolvable dual state with no clear UI
   story.

**Rationale:** Every one of these mirrors an existing, proven pattern in this codebase
(DECISION-020's storage adapter, the approve/reject sibling-route shape, the
`approvedAt`/`rejectionReason` column shape, the `permissions.ts`/`permissions-server.ts` pure/
impure split) rather than inventing a new convention — the only genuinely new code is the
canvas-based image downscale, which has no repo precedent to copy (confirmed in Phase 1/2: no
`sharp`/`pica`/`browser-image-compression` dependency exists or is needed).

**Impact:** `schema.ts` gains 3 columns and one rename on `ledgerTransactions`; migration
`0057_ledger_receipt_waiver.sql`; 3 new/changed API routes plus payload changes on the existing
`POST`/`PATCH .../transactions[/[id]]`; new `src/lib/image-resize.ts`,
`receipt-file-input.tsx`, `receipt-waiver-control.tsx`; `[fundSlug]/page.tsx`,
`ledger-entity-detail.tsx`, and `compliance/page.tsx` render the new receipt state and the
guardrail's actionable link. No new `FEATURES` keys, no new tables. Implementer sequence:
database-admin → api-developer → ux-developer.

---

## DECISION-034: Ledger Check Numbers (T-18, inc1) — text column, CSV-replay backfill (not memo-parsing, not re-running the destructive importer), uncashed-checks detection unchanged

**Status:** Resolved
**Date:** 2026-07-21

**Decision:**

Phase 3 technical design for Bank Reconciliation inc1 (work-log:
`docs/work-log/2026-07-21-ledger-check-number.md`) locked the backfill
mechanism after the task's stated premise — "check numbers live in
free-text memos," per `docs/treasurer-todo.md` T-18 and the parent
work-log's Intent — turned out to be empirically false on inspection:

1. **`check_number` is `text`, not `integer`**, with a composite, non-unique
   index on `(bank_account_id, check_number)`. Matches this codebase's
   convention for numeric-looking identifier fields (`last4`, `slug`) that
   are only ever exact-matched, never subject to arithmetic or range
   queries — and avoids baking in a leading-zero/format assumption the real
   data doesn't need but a future account's data might.
2. **Backfill source is the original Quicken register CSVs, not memo/party
   text.** Sampling the local DB's 109 `paymentMethod='check'` rows showed
   memo/party text almost never contains a check number — the one row that
   does ("Replacement for check #8045") refers to a *different* check's
   number than its own row. Tracing further: `scripts/import-quicken-ledger.ts`
   already parses a `checkNum` field from the register's "Check #" column at
   import time; it's discarded before insert, used only for cause-derivation
   and console logs. The real numbers are recoverable, near-unambiguously,
   from the source CSVs (still on disk, paths already hardcoded in that
   script).
3. **Backfill mechanism is a new, additive, `UPDATE`-only script
   (`scripts/backfill-check-numbers.ts`), not a re-run of
   `import-quicken-ledger.ts`.** That importer's idempotency model is
   destructive-and-total: it deletes every `[quicken-import]`-marked row and
   reinserts all of them fresh with new UUIDs, computing `reconciled`/
   `reconciledAt` from the CSV's own "Clr" column rather than live DB state.
   Re-running it today would silently discard any reconciliation/edit state
   the treasurer has layered on via the admin UI since the 2026-07-20 seed,
   and cascade-delete any `ledgerAcknowledgments` referencing a
   soon-to-be-replaced transaction ID. The new script instead matches each
   CSV register row to its corresponding existing DB row by
   (`entityId`, `txnDate`, `amountCents`, `paymentMethod='check'`, `flow`,
   `[quicken-import]` marker) and does a targeted `UPDATE ... SET
   check_number = $1 WHERE id = $2` — never touching any other column, never
   changing the row's `id`. Zero or multiple matches are logged to a review
   list rather than guessed at, satisfying Phase 1's low-confidence-review
   requirement at the point where this dataset's actual ambiguity lives
   (CSV-to-row matching), not at a memo-regex step with almost no signal to
   parse. `import-quicken-ledger.ts` itself gets an *additive* enhancement
   (capture `checkNumber` in its row-builder) purely so that production's
   still-pending first seed (production is unseeded per project memory)
   gets the column for free — that enhancement is not re-run against the
   already-seeded local DB.
4. **A memo-parsing pure function (`parseCheckNumberFromMemo` in the new
   `src/lib/check-number.ts`) is kept, but demoted to a low-confidence
   enrichment hint** surfaced only on rows the CSV-match step can't resolve
   — never the primary mechanism. Its test suite is built directly from the
   real ambiguous example found in the data (the "replacement for check
   #8045" row, whose own actual number is 8049).
5. **Uncashed-checks detection is unchanged**, correcting a mischaracterization
   in the parent work-log's framing. `getDashboard()`'s uncashed-checks query
   already detects via `paymentMethod='check'` + `flow='expense'` +
   `reconciled=false` (DECISION-031/032) — memo is only ever displayed, never
   used for detection. `checkNumber` is added as a new displayed column only;
   detection does not switch to requiring a non-null `checkNumber`, since that
   would silently drop legitimate uncashed checks lacking a backfilled/typed
   number.
6. **Surfaced, not fixed: 3 rows mistagged `paymentMethod='check'`** (Walmart,
   OTC Brands, FSP Product Decorator — all register "Check #"="Card") are
   actually debit-card purchases per the register's own data. The backfill
   script reports this plainly and offers a separate, explicit
   `--fix-payment-method` opt-in flag — never bundled into the default
   `--apply` — since it's a real but independently-scoped data-quality fix
   discovered as a byproduct, not this increment's stated column.

**Rationale:**

Every choice here follows from checking the stated premise against real data
before designing around it, rather than building the memo-parser the task
framing assumed was needed. A regex parser built to spec against a premise
that doesn't hold would have produced a "backfill" that silently populated
almost nothing, while a destructive-reinsert "backfill" (the more literal
reading of "re-run the idempotent importer") would have quietly destroyed
weeks of admin-UI reconciliation state the first time someone ran it. The
CSV-replay-plus-safe-UPDATE design gets near-total, low-risk coverage for
the one dataset that actually needs backfilling (local dev; production isn't
seeded yet) while leaving every other column and every row ID untouched.

**Impact:**

- `src/lib/db/schema.ts` — `ledgerTransactions.checkNumber` (text, nullable) +
  composite index.
- `drizzle/migrations/00NN_ledger_check_number.sql` (new; NN = next free slot
  at implementation time, after `0055`).
- `src/lib/check-number.ts` (new) — `parseCheckNumberFromMemo()`,
  `classifyRegisterCheckColumn()`; `src/lib/check-number.test.ts` (new) — ten
  named unit tests.
- `scripts/backfill-check-numbers.ts` (new) — additive, dry-run-default,
  `--apply` to write, `--fix-payment-method` opt-in for the debit-card
  correction.
- `scripts/import-quicken-ledger.ts` — additive `checkNumber` capture in the
  row-builder (for production's still-pending first seed); not re-run
  against local dev as part of this increment.
- `src/components/admin/ledger/transaction-form.tsx`,
  `src/components/admin/ledger/uncashed-checks-panel.tsx`,
  `src/lib/ledger-queries.ts` (`UncashedCheckRow` widen),
  `src/app/api/admin/ledger/transactions/route.ts` and `.../[id]/route.ts`.
- Full design: `docs/work-log/2026-07-21-ledger-check-number.md`, Phase 3 —
  Technical Design.

---

## DECISION-033: Failed Login Visibility — table/enum shape, permission-naming convention, opportunistic-prune pattern, IP/UA deferred

**Status:** Resolved
**Date:** 2026-07-21

**Decision:**

Phase 3 technical design for Failed Login Visibility (work-log:
`docs/work-log/2026-07-21-failed-login-visibility.md`) locked five
implementation-level choices Phase 2 explicitly deferred:

1. **New table `failed_login_attempts`** — `id` (uuid), `attempted_email`
   (`varchar(255)`, length-capped at the recorder call site, not relying on
   the DB constraint to reject-and-throw), `provider` (text: `"credentials"`
   | `"google"`), `reason` (text, six values —
   `missing_credentials`/`unknown_email`/`no_password_set`/`deactivated`/
   `bad_password`/`oauth_deactivated`), nullable `user_id` FK
   `ON DELETE SET NULL` (mirrors `event_occurrence_overrides.cancelled_by_user_id`,
   DECISION-001), `created_at` as `timestamptz` (not naive `timestamp` — this
   project has a documented naive-timestamp-as-UTC bug on unrelated
   `eventRsvps`/occurrence columns). Two indexes: `created_at` (reverse-chron
   list) and `attempted_email` (search + grouped `GROUP BY`). Split across
   two migrations, `0054_failed_login_attempts.sql` (table) and
   `0055_admin_security_permission.sql` (permission), following this repo's
   established convention (`0044_ledger_books.sql` → `0045_ledger_permissions.sql`,
   `0040_dues_tracking.sql` → `0041_dues_permissions.sql`) rather than one
   combined file.
2. **Permission key: `FEATURES.ADMIN_SECURITY_VIEW = "admin.security_view"`.**
   Architect Ruling 5 left the naming convention open (bare-noun `admin.*`
   style vs. action-suffixed `*.view` style, both precedented in the same
   catalog). Chose the action-suffixed style to leave room for a future
   `admin.security_manage` (e.g., a manual "clear old entries" action) without
   a rename, matching the `DUES_VIEW`/`DUES_MANAGE` and
   `LEDGER_VIEW`/`LEDGER_MANAGE` precedent. Bound to `admin` role only (locked
   user decision) — not `treasurer` or `board_member`.
3. **Opportunistic prune, piggybacked on insert, unconditional deletion** —
   no cron/worker infra exists in this project. Cutoff computed by a pure,
   independently-unit-tested function `pruneCutoff(now: Date = new Date())`
   returning `now - 90 days` as a plain JS `Date`, rather than a Postgres
   `now() - interval '90 days'` SQL expression — this makes prune-window
   correctness testable without a DB connection and sidesteps any
   Postgres-interval-syntax edge case.
4. **IP address / user agent capture ruled OUT of v1.** `next/headers`'
   `headers()` would very likely work inside NextAuth's `authorize()`/`signIn`
   callbacks (they execute inside the App Router route handler NextAuth
   registers), but "very likely" isn't good enough to bake an unverified API
   call into a fire-and-forget block that must never throw, for a feature
   Phase 1 explicitly scoped as a nice-to-have. Deferred as a candidate,
   additive (`ADD COLUMN IF NOT EXISTS`), non-blocking fast-follow.
5. **`Credentials.authorize()`'s existing `if (!user || !user.password) return null;` must be split into two branches** (`unknown_email` vs.
   `no_password_set`) to preserve the six-way reason granularity the analyst
   required — this is a real logic change, not just an additive recorder
   call, and was called out explicitly so the implementer doesn't under-scope
   it as "add six calls."

**Rationale:**

Each choice follows existing repo precedent over inventing a new one: the
migration split matches every prior new-table-plus-permission feature; the
`timestamptz`/nullable-FK/index choices directly reuse patterns this codebase
already debugged into correctness (DECISION-001, the naive-timestamp bug);
the `pruneCutoff()` pure-function design keeps a security-relevant retention
rule testable and DB-independent, the same discipline DECISION-031/032
applied to `getDashboard()`'s query-layer seams. Deferring IP/UA capture
trades a nice-to-have for a smaller, better-verified v1 surface, consistent
with the analyst's own framing of it as optional.

**Impact:**

- `src/lib/db/schema.ts` — new `failedLoginAttempts` table + types; `varchar` added to the top-of-file import list.
- `src/lib/permissions.ts` — `FEATURES.ADMIN_SECURITY_VIEW` + `FEATURE_DESCRIPTIONS` entry.
- `src/lib/auth/failed-login.ts` (new) — recorder, `normalizeAttemptedEmail`, `pruneCutoff`, shared enums/labels; `src/lib/auth/failed-login.test.ts` (new) — five named unit tests.
- `src/lib/auth/index.ts` — six `recordFailedLogin()` call sites, including the required branch split.
- `src/app/(dashboard)/admin/security/page.tsx` (new), `src/components/admin/admin-sidebar.tsx` (new nav item).
- `drizzle/migrations/0054_failed_login_attempts.sql`, `drizzle/migrations/0055_admin_security_permission.sql` (new).
- Full design: `docs/work-log/2026-07-21-failed-login-visibility.md`, Phase 3 — Technical Design.

---

## DECISION-032: Ledger Dashboard — implementation-level calls from Phase 3 design (error boundary, mobile table pattern, EntitySwitcher non-reuse, uncashed-checks flow scoping, fund-name guardrail widen)

**Status:** Resolved
**Date:** 2026-07-20

**Decision:**

Phase 3 technical design for the Ledger Dashboard (work-log: `docs/work-log/2026-07-20-ledger-dashboard.md`) resolved five implementation-level questions Phase 2 left open:

1. **Error boundary: inline `try/catch` in `page.tsx`, not `error.tsx`.** This codebase has zero existing `error.tsx` files; introducing one would be a first-of-its-kind Client Component boundary for a single page's static failure card, cutting against the Server-Component-by-default invariant for no interactivity gained (retry is a plain `<Link>` re-navigation). `try/catch` wraps each of the page's three DB-fetching phases individually, rendering a shared `LoadErrorCard()`. Correctness trap documented for the implementer: `redirect()` throws internally and must never sit inside one of these `try` blocks.
2. **Uncashed-checks list reuses the Approvals page's `overflow-x-auto` table pattern, not a stacked card list.** Confirmed by reading `src/app/(dashboard)/admin/ledger/approvals/page.tsx` (L111–113) — this is the established convention for tabular admin-ledger lists, already solving the same mobile-overflow problem Phase 1 Gap #5 raised. Matching it beats inventing a second, inconsistent pattern.
3. **`EntitySwitcher` is not reused for the dashboard's entity-card row.** It's a Client Component implementing a single-select tab toggle (`router.push`, one active entity); the dashboard needs always-show-both stat cards with no active/selected concept. A new Server Component (`dashboard-entity-card.tsx`) is cleaner than gutting `EntitySwitcher`'s interaction model and forcing an unneeded client boundary onto the dashboard. `EntitySwitcher` is unchanged and stays in use on the per-entity detail view.
4. **Uncashed-checks query scoped to `flow='expense'`, not just `paymentMethod='check'`.** "Uncashed checks" is a check-writer's-eye-view concept (checks the club wrote that a payee hasn't cashed); a `flow='income'` check-tagged row (an incoming check payment) is a different concept and would carry the wrong meaning if it ever appeared unreconciled in this list. The dev-DB spot-check found the one existing `check`/`income` row is already reconciled, so this doesn't change today's output — it's forward-looking correctness.
5. **Aged-public-fund guardrail detail text gains fund names via an additive, optional field**, not a breaking change to `AgedPublicFundFact`/`GuardrailsInput`. `fundName` is optional on `AgedPublicFundFact` (the 11 existing `countAgedPublicFunds` test literals don't set it and keep compiling); `agedPublicFundNames?: string[]` is a new optional `GuardrailsInput` field; a private `isAgedPublicFund()` predicate is shared between `countAgedPublicFunds()` and the new `agedPublicFundNames()` so the count and the name list can never disagree — same reuse discipline `fundBalanceCents()` established under DECISION-028/029.

**Rationale:**

Each of these follows the same underlying principle: match this codebase's own established precedent (Approvals table, `fundBalanceCents()` reuse, additive/optional field conventions already used throughout `GuardrailsInput`) rather than introduce a new pattern, even where introducing one wouldn't be wrong in isolation. The error-boundary and `EntitySwitcher` calls both protect the Server-Component-by-default invariant from a plausible but unnecessary client-boundary creep.

**Impact:**

- `src/lib/ledger.ts` — `AgedPublicFundFact.fundName?: string`, private `isAgedPublicFund()`, new `agedPublicFundNames()`, `GuardrailsInput.agedPublicFundNames?: string[]`, `guardrails()` detail-string change, new `daysSinceTxnDate()`.
- `src/lib/ledger-queries.ts` — `EntityOverview` widened (`syncStaleTxns`, `unreconciledPriorMonth`); new `getDashboard()` and its exported types (`DashboardData`, `DashboardEntitySummary`, `EntityTaggedGuardrailFlag`, `UncashedCheckRow`).
- `src/app/(dashboard)/admin/ledger/page.tsx` and four new files under `src/components/admin/ledger/` — see full component plan in the work-log.
- No schema change. No new `FEATURES` key.
- Full design: `docs/work-log/2026-07-20-ledger-dashboard.md`, Phase 3 — Technical Design.

---

## DECISION-031: Ledger Dashboard — same route (searchParams-keyed), new `getDashboard()` query function rather than widening `getOverview()`

**Status:** Resolved
**Date:** 2026-07-20

**Decision:**

Phase 2 architectural review for the Ledger Dashboard feature (work-log: `docs/work-log/2026-07-20-ledger-dashboard.md`). Two rulings:

**Ruling A — Route structure.** `/admin/ledger` stays a single `page.tsx`, keyed by `searchParams`: no `entity` param renders the new two-entity dashboard; `?entity=<slug>&fy=<year>` renders the existing per-entity detail view, unchanged. No new nested route (`/admin/ledger/[entitySlug]`). Every existing internal link in this surface (fund cards, reimbursements, reports, fund-report quick links) already passes `entity=`/`fy=` explicitly and needs zero changes. The admin sidebar's "Ledger" item already points at bare `/admin/ledger` — under this ruling it lands on the dashboard, exactly the desired top-of-nav UX, for free. `[fundSlug]` stays a genuinely nested route because a fund is a distinct sub-resource; dashboard-vs-detail is a view-mode toggle on the same resource, correctly modeled as a query param per Next.js App Router convention.

**Ruling B — Query-layer shape.** A new `getDashboard()` function in `src/lib/ledger-queries.ts`, not an extension of `EntityOverview`/`getOverview()`. `getOverview()` is single-entity and FY-scoped by contract; the dashboard needs a different shape (both entities' summaries, a cross-entity uncashed-checks list, cross-entity audit-item counts) that would break `EntityOverview`'s single-entity contract for every existing consumer if bolted on. `getDashboard()` composes two `getOverview()` calls (current FY per entity, in parallel via `Promise.all`, matching the page's existing batch-fetch style) plus one new cross-entity query for unreconciled check-method transactions. Separately, `EntityOverview` gets a minimal *additive* widen — `syncStaleTxns` and `unreconciledPriorMonth`, both already computed inside `getOverview()` but not returned (Phase 1 Gap #4) — since exposing already-computed per-entity fields is compatible with the existing contract, unlike making the function itself cross-entity.

**Rationale:**

`getOverview()` is already ~300 lines and has been the subject of two correctness bug fixes in the preceding 24 hours (DECISION-028, DECISION-029), both rooted in logic — guardrail inputs, cross-FY rollforward — accreting inline inside one DB-bound function with no unit-test seam. Adding a third responsibility (cross-entity dashboard aggregation) would repeat the exact anti-pattern DECISION-028's rationale named as the root cause. A dedicated `getDashboard()` keeps `getOverview()`'s single-entity contract stable, gives the new cross-entity aggregation its own seam, and follows the batch-fetch discipline established in DECISION-027 Ruling A (one new query, not N+1).

**Impact:**

- `src/lib/ledger-queries.ts` — new `getDashboard()` function; `EntityOverview` type widened with `syncStaleTxns: number` and `unreconciledPriorMonth: number`.
- `src/app/(dashboard)/admin/ledger/page.tsx` — branches on presence/validity of the `entity` searchParam; no new route file.
- No schema change. Structured `checkNumber` column (Phase 1 Gap #1) stays explicitly out of scope for this feature — a `treasurer-todo.md` follow-up item, not a migration riding along with this work.
- Full design: `docs/work-log/2026-07-20-ledger-dashboard.md`, Phase 2 — Architectural Review.

---

## DECISION-030: Philanthropy/impact reporting counts TRUE GIFTS only — fundraising-overhead and operational spend excluded via a new per-category `counts_as_giving` flag, with conservative null-inclusion

**Status:** Resolved
**Date:** 2026-07-20

**Decision:**

`/members/impact` (all-time/current-FY giving totals, giving by cause, giving by fiscal year, recent named gifts) previously counted every posted, non-transfer expense row on an `activity`/`charitable`/`scholarship` fund as philanthropic giving. That predicate over-counted: fundraising event costs, general operations, and insurance & bonding are real expenses against public/charitable funds but are not gifts given to a cause — they are the overhead of running the club/Foundation. A new `ledger_categories.counts_as_giving` boolean (`NOT NULL DEFAULT true`) marks categories whose spend is operational/fundraising overhead; `false` excludes a category's transactions from philanthropy reporting even though the transaction otherwise satisfies the existing giving-eligible fund-kind rule. Three categories were flagged `false` on migration: `Fundraising event costs`, `Operations`, `Insurance & bonding` (all entities, expense flow).

The giving predicate — duplicated by design at two synced sites, `isGiving()` (`src/lib/ledger.ts`) and the SQL `WHERE` clause inside `getPhilanthropy()` (`src/lib/ledger-queries.ts`) — was extended at both sites with the same rule: `categoryCountsAsGiving !== false` (helper) / `counts_as_giving IS NOT FALSE`-equivalent via `LEFT JOIN` + `OR(isNull, = true)` (SQL). A **null or missing flag stays INCLUDED** — a transaction with no `categoryId`, or whose category has never had the flag set explicitly to `false`, is not silently dropped from the report; it keeps appearing under "Other community support." Only an explicit `false` excludes a row.

**Rationale:** The conservative null-inclusion choice was deliberate, not an oversight. `categoryId` is nullable on `ledger_transactions` (`onDelete: 'set null'`), so uncategorized or since-recategorized public-fund expenses exist and will continue to exist. Defaulting an unset/unknown flag to *exclude* would silently shrink the giving total every time a category went uncategorized or a category row was deleted — the opposite failure mode from the one this decision fixes, and harder to notice because it fails quiet rather than loud. Requiring an explicit `false` means every exclusion is a deliberate, auditable act (a migration UPDATE or a future admin toggle), never an accident of missing data.

Only surfaces that need the "true gift" meaning were touched. `determine990()` and `get990Prep()` were audited and left untouched — the 990 needs actual expense totals (operations, insurance, and fundraising costs all belong on the return), which is the opposite of what this refinement excludes; narrowing the predicate there would corrupt compliance math. `getDonor()`'s `givingHistory` (money donors give *to* the club, `flow='income'`) is a different, unrelated concept from `isGiving()` (money the club/Foundation gives *out*, `flow='expense'`) and was not touched.

**Impact:**
- `src/lib/db/schema.ts` — `ledgerCategories.countsAsGiving: boolean("counts_as_giving").notNull().default(true)`.
- `drizzle/migrations/0053_ledger_category_counts_as_giving.sql` — idempotent `ADD COLUMN IF NOT EXISTS` + guarded `UPDATE` flagging the three named categories false across all entities.
- `src/lib/ledger.ts` — `isGiving(row, fundKind, categoryCountsAsGiving?)` gains a 3rd optional parameter; existing call shape (2-arg) unaffected.
- `src/lib/ledger-queries.ts` — `getPhilanthropy()`'s two queries (aggregate fold + recent-named-gifts) both gain a `LEFT JOIN` to `ledger_categories` and the `counts_as_giving` filter.
- `src/lib/ledger-impact.test.ts` — 5 new `isGiving()` cases covering explicit `false`/`true`/`null`/omitted, and `false` stacked with an already-disqualifying fund kind.
- Dev-DB giving total dropped substantially across 43 excluded transactions.
- Full work-log: `docs/work-log/2026-07-20-impact-true-gifts.md`.

---

## DECISION-029: Ledger fund opening/ending balances rolled forward past their static seed for any FY after the fund's first

**Status:** Resolved
**Date:** 2026-07-20

**Decision:**

Bug fix (display-side counterpart to DECISION-028). `getOverview()`, `getFundReport()`, and `getEntityReport()` in `src/lib/ledger-queries.ts` all computed a fund's `openingCents` for the selected FY as the raw `fund.openingBalanceCents` seed — a static value anchored once at the fund's inception (e.g. 6/30/2024) and never itself mutated — and `endingCents` as `openingCents + <selected-FY posted income> − <selected-FY posted expense>`. For any FY after the fund's first, this silently dropped every prior fiscal year's net activity from both figures. Seeded with 276 real transactions spanning FY2024-25 and FY2025-26 (`scripts/import-quicken-ledger.ts`, 2026-07-20), the bug became visible for the first time: `/admin/ledger` showed the club's Administrative Fund at the raw seed balance instead of the true rolled-forward balance, Activity at $0.00 instead of its true small positive balance, and the Foundation's Charitable Fund at its raw seed balance instead of its true rolled-forward balance.

**Fix:** each affected function now runs a companion "pre-FY rollforward" query — `SELECT fund_id, flow, SUM(amount_cents) FROM ledger_transactions WHERE status='posted' AND txn_date < <FY start> GROUP BY fund_id, flow`, unbounded below, posted-only — and feeds the result into a new pure function, `rolledForwardOpeningCents(seedCents, preFyTxns)` in `src/lib/ledger.ts`. That function filters defensively to `status === 'posted'` (belt-and-suspenders with the SQL WHERE clause, same defense-in-depth posture as the DECISION-026 Ruling 3 unique index) and delegates the actual summation to the existing canonical `fundBalanceCents()` — no second, hand-rolled balance formula, matching the reuse discipline DECISION-028 established. `endingCents` is then `rolledForwardOpening + <selected-FY posted income> − <selected-FY posted expense>`, unchanged in shape from before.

**Call sites fixed:** `getOverview()` (one companion query, batched across all of the entity's funds), `getFundReport()` (one companion query, single fund), `getEntityReport()` (one companion query, batched across all of the entity's funds — mirrors `getOverview()`'s shape exactly). **Call sites already correct / unaffected:** `getComplianceOverview()`, `get990Prep()`, and the `entityBalance` sums inside `getEntityReport()`/`getOverview()` all derive their entity-level balance by summing `fundSummaries[].endingCents` or `fundReports[].endingCents` — once the three primary functions were fixed, these derived sums became correct automatically with no code change. The `agedPublicFunds` guardrail path (Query A2 + `countAgedPublicFunds()`, DECISION-028) was already cross-FY-correct by construction and was not touched.

**Behavioral note:** `entityBalanceCents` fed into `guardrails()` (Check 4 — reserves below threshold — and Check 6 — negative fund balance, per-fund) now reflects the TRUE rolled-forward balance rather than a FY-scoped delta-only figure. This is a correctness fix, not a meaning change: both checks' intent was always "is the club's real money low or negative right now," and the FY-scoped figure was silently wrong for any FY after a fund's first.

**Rationale:** Reusing `fundBalanceCents()` rather than hand-rolling a third balance formula keeps every "balance" in the codebase provably identical in arithmetic (same discipline DECISION-028 established for the cross-FY aged-funds figure). Filtering defensively inside `rolledForwardOpeningCents()` even though the SQL query already filters to `status='posted'` follows the project's established defense-in-depth pattern (DECISION-026 Ruling 3) and — unlike the SQL-only alternative — gives this money-figure computation a real Vitest seam, since `ledger-queries.ts` functions have no DB-mocking test infrastructure in this codebase (same gap DECISION-028's rationale names).

**Impact:**
- `src/lib/ledger.ts` — new exported `rolledForwardOpeningCents(seedCents, preFyTxns)`.
- `src/lib/ledger-queries.ts` — new pre-FY rollforward query + `rolledForwardOpeningCents()` call in `getOverview()`, `getFundReport()`, `getEntityReport()`. `FundReport`/`FundSummary` type doc comments updated to describe the rolled-forward `openingCents` contract.
- `src/lib/ledger.test.ts` — new `describe("rolledForwardOpeningCents", ...)` block: first-FY regression, later-FY rollforward with the real repro numbers, pre-FY pending/rejected exclusion, zero-seed fund, multi-row netting.
- No schema change, no new routes.
- Full work-log: `docs/work-log/2026-07-20-ledger-balance-rollforward.md`.

---

## DECISION-028: Lions Fund-Compliance Guardrails — aged-public-fund gate corrected to a true cross-FY balance; gating logic extracted into a testable pure function

**Status:** Resolved (corrects part of DECISION-027)
**Date:** 2026-07-20

**Decision:**

QA's Phase 5 verification (2026-06-27 work-log, Bug 2) found that the aged-public-fund WARN silently fails to fire whenever a public fund's aged, undisbursed income falls entirely in a fiscal year other than the one currently selected in `getOverview()`. Root cause: the balance-positive gate reused `fundSummaries[].endingCents`, which DECISION-027's Ruling B explicitly (and incorrectly) specified as the balance source: *"The balance-positive condition is applied in the TypeScript aggregation, not SQL, using the already-computed `fundSummaries[].endingCents`."* That field is bound to the FY window passed into `getOverview()` — it is not the fund's true balance. This decision corrects that one sentence of DECISION-027. Ruling A (category batch-fetch) and the rest of Ruling B (dedicated query over a denormalized column) are unaffected and stand.

**Corrected design:**

1. **New companion aggregate query in `getOverview()`** (`src/lib/ledger-queries.ts`), alongside the existing (unchanged, already-correct) Query A: a `SELECT fund_id, flow, SUM(amount_cents) FROM ledger_transactions WHERE fund_id IN (<publicFundIds>) AND status='posted' AND flow IN ('income','expense') GROUP BY fund_id, flow` — no FY bound, bounded to public fund IDs only (same bounded-batch discipline as DECISION-027).
2. **Reuse the existing canonical balance function**, `fundBalanceCents(openingCents, postedTxns)` (already defined in `src/lib/ledger.ts`, already unit-tested, already imported into `ledger-queries.ts` but previously unused there) — called once per public fund with two synthetic `FlowRow` entries built from the new query's per-flow sums. This guarantees the cross-FY figure uses **exactly** the same arithmetic as every other balance in the system; no second, hand-rolled definition of "balance" is introduced.
3. **New exported pure function `countAgedPublicFunds()`** in `src/lib/ledger.ts`, alongside `guardrails()`. Takes an array of per-fund cross-FY facts (`fundKind`, `crossFyBalanceCents`, `oldestPostedIncomeDate`), a threshold, and an injectable `now`, and returns the count. `getOverview()` builds this fact array from the fund rows + the new query + the existing (unchanged) Query A, and calls this function instead of inline-filtering `fundSummaries`.
4. **`GuardrailsInput` / `guardrails()` signature is unchanged.** The bug and its fix are entirely upstream of `guardrails()`, which still receives a flat `agedPublicFunds: number` count. No change to the pure gating function or its existing 5 unit tests.

**Rationale:**

The extraction into `countAgedPublicFunds()` is the direct fix for the coverage gap QA flagged: the original aggregation lived inline inside `getOverview()`, a DB-bound function with no unit-test seam in this codebase (confirmed: no test file exercises `getOverview()` today), so the FY-scoping defect had no layer capable of catching it before a live click-through. A pure function taking plain data and returning a count can be — and now is — unit tested directly with fixture data that reproduces QA's exact scenario (a fund whose cross-FY balance is positive but whose FY-scoped view would read $0), closing the gap at the layer where it actually belongs rather than asking QA to invent DB-mocking infrastructure under loop-back pressure.

**Impact:**

- `src/lib/ledger-queries.ts` — new companion query in `getOverview()`; `agedPublicFundsRaw` computation rewritten to call `countAgedPublicFunds()`.
- `src/lib/ledger.ts` — new exported `countAgedPublicFunds()` function and its input type, placed near `guardrails()`.
- `src/lib/ledger.test.ts` — new `describe("countAgedPublicFunds", ...)` block, including a named regression test for the exact FY-scoping failure QA reproduced. No change to the existing `guardrails()` Enhancement-1 tests.
- No schema change. No change to `GuardrailsInput`'s shape or `guardrails()`'s existing tests.
- Full design: `docs/work-log/2026-06-27-lions-fund-compliance.md`, "Phase 3 — Revised Design (loop-back from Phase 5) — 2026-07-20."

---

## DECISION-027: Lions Fund-Compliance Guardrails — cross-FY aging query approach and Enhancement 2 category-fundKind resolution strategy

**Status:** Resolved
**Date:** 2026-06-27

**Decision:**
Two architectural rulings for the Lions Fund-Compliance Guardrails feature (work-log: `docs/work-log/2026-06-27-lions-fund-compliance.md`):

**Ruling A — Enhancement 2 (direct-to-admin public income): resolve category `fundKind` via a single batch fetch before the aggregation pass, not a JOIN on `allTxns`.**

`getOverview()` currently fetches all FY transactions in one query and then aggregates in TypeScript. To compute `adminPublicIncomeCount` (income rows in an administrative fund where the category's `fundKind != 'administrative'`), the aggregation loop needs `fundKind` for each transaction's `categoryId`. The cleanest approach consistent with the file's existing N+1-avoidance pattern:

1. After fetching `allTxns`, collect the distinct `categoryId` values that appear on income rows in administrative funds.
2. Fetch those category rows in a single `inArray` query (at most one extra round-trip; category sets are small — typically < 20 rows per entity).
3. Build a `Map<categoryId, fundKind>` and use it in the existing TypeScript aggregation pass.

This is preferred over joining categories into the `allTxns` query because: (a) `allTxns` is already used for multiple aggregation purposes and adding a LEFT JOIN would widen every row for a check that only applies to a small subset; (b) the precedent in `getFundReport()` and `getEntityReport()` is exactly this pattern — fetch categories separately, merge in TypeScript; (c) the category set for an entity is bounded and small enough that a batch fetch is cheap and idiomatic. The `get990Prep()` SQL approach (inline LEFT JOIN) is a counter-precedent but is appropriate there because the entire function is a single SQL GROUP BY — not a TypeScript aggregation pass.

**Ruling B — Enhancement 1 (aging guardrail): use a dedicated cross-FY aggregate query, not a denormalized column.**

The aging check needs the oldest posted income date for each public fund (kind ∈ activity/charitable/scholarship) across all fiscal years, where the fund's current balance is positive. The two options were:

- Option 1: A small dedicated SQL query added to `getOverview()` — one extra DB round-trip, computes `MIN(txn_date)` per fund over all posted income rows with no FY bound, filtered to public funds.
- Option 2: A denormalized `ledger_funds.oldest_posted_income_date` column maintained on every insert/update/delete of an income transaction.

**Ruling: use Option 1 (dedicated query).** Rationale: a denormalized column (Option 2) introduces a write-time maintenance obligation that spans every income transaction mutation path (record, approve, reject, hard-delete) — four distinct touch points, each requiring the column to be recalculated. A bug in any one of those paths silently corrupts the guardrail. Option 1 is a single read-time query that is always correct by definition. The performance cost is one additional DB query per `getOverview()` call, which is acceptable — `getOverview()` already runs multiple round-trips (entity, funds, settings, transactions) and this query returns O(N-funds) aggregate rows, not O(N-transactions) data.

**Correctness of the "unspent" proxy:** The metric is "oldest posted income date on a fund where the current balance is positive." This is a conservative proxy — a fund with $0 net balance but old income and old offsetting expenses will NOT fire (correct: the money was spent). A fund with any positive balance AND old income will fire. This matches the analyst's G-3 specification. The query is: `SELECT fund_id, MIN(txn_date) as oldest_income_date FROM ledger_transactions WHERE flow='income' AND status='posted' AND fund_id IN (<public-fund-ids>) GROUP BY fund_id`. The balance-positive condition is applied in the TypeScript aggregation, not SQL, using the already-computed `fundSummaries[].endingCents`.

**Rationale:**
The N+1-free discipline in `ledger-queries.ts` is worth preserving — but N+1 means unbounded per-row round-trips, not "more than two queries." A bounded batch fetch (Ruling A) and a single aggregate query (Ruling B) both stay within the spirit of the file's documented strategy. Denormalized columns that mirror computed values across multiple write paths are a consistent source of drift bugs and are the wrong tool when a read-time query is fast and correct.

**Impact:**
- `getOverview()` in `src/lib/ledger-queries.ts` gains one new batch-fetch for category `fundKind` (Ruling A) and one new cross-FY aggregate query for oldest income date (Ruling B).
- `GuardrailsInput` in `src/lib/ledger.ts` gains two new fields: `agedPublicFunds: number` and `adminPublicIncomeCount: number`.
- `ledger_settings` in `src/lib/db/schema.ts` gains `holdingPeriodWarnDays: integer` (default 365). A matching idempotent migration is required.
- No new npm dependencies, routes, or directories. All changes are confined to `src/lib/ledger.ts`, `src/lib/ledger-queries.ts`, `src/lib/db/schema.ts`, and `drizzle/migrations/`.

---

## DECISION-026: `deriveAckType()` — quid-pro-quo type takes precedence over written-ack when both thresholds are met; `amountCents` on `ledgerAcknowledgments` is immutable after creation; DB-level unique index on `donation_txn_id` is defense-in-depth

**Status:** Resolved
**Date:** 2026-06-26

**Decision:**
Three implementation-level rulings for the Ledger inc6a acknowledgment feature:

1. **`deriveAckType` precedence when both thresholds are met.** When a gift is both ≥ $250 (written-ack threshold) AND carries a quid-pro-quo FMV ≥ $75 (disclosure threshold), the derived type is `'quid_pro_quo_75'`, not `'written_ack_250'`. Rationale: the quid-pro-quo disclosure obligation is stricter — it requires itemizing the FMV of goods/services received. A `written_ack_250` letter that omits the quid-pro-quo FMV would be legally insufficient. Using `'quid_pro_quo_75'` when both apply ensures the treasurer records the FMV. Manual override (`typeOverride`) allows the treasurer to change the type when the auto-derived result is wrong.

2. **`amountCents` on `ledgerAcknowledgments` is immutable after creation.** The `PATCH /api/admin/ledger/transactions/[id]/acknowledge` (mark-sent) route does not accept `amountCents` in the request body. The column is copied from the linked transaction at ack-creation time and never updated. If the underlying transaction's amount is corrected after the ack is created, the ack retains the amount that was acknowledged — which is the legally correct amount to state in the letter. A note is surfaced in the UI if the ack amount diverges from the current transaction amount (a simple display-layer comparison; no structural enforcement needed).

3. **Unique index on `ledgerAcknowledgments(donationTxnId)` as defense-in-depth.** The API already enforces one-ack-per-transaction at the application layer, but a DB-level unique index (`CREATE UNIQUE INDEX IF NOT EXISTS ix_ledger_acks_unique_txn ON ledger_acknowledgments(donation_txn_id)`) provides a second line of defense against race conditions (two simultaneous POST requests for the same transaction). The index is included in `0051_ledger_donors.sql`. The application-layer check returns a user-readable 409 before the DB constraint would trigger, so the raw `DatabaseError` from the constraint is a backstop, not the primary error path.

**Rationale:**
Ruling 1 flows from IRS Pub 1771: a quid-pro-quo contribution over $75 requires disclosure of the FMV of goods/services. A written acknowledgment alone is insufficient if goods/services were provided. Erring on the side of the stricter type is the only correct default.

Ruling 2 is the standard approach for legal acknowledgment records: the letter states what was received by the organization at the time the relationship was recorded, not a later-revised figure. Allowing the ack amount to drift with transaction edits would make the record misleading.

Ruling 3 is consistent with the existing unique-constraint pattern on `ledger_transactions(dues_payment_id)` (DECISION-025). Small implementation cost, prevents a hard-to-debug data integrity issue.

**Impact:**
- `src/lib/ledger.ts` — `deriveAckType(amountCents, quidProQuoValueCents)` returns `'quid_pro_quo_75'` when `quidProQuoValueCents >= 7500`, regardless of whether `amountCents >= 25000`.
- `src/app/api/admin/ledger/transactions/[id]/acknowledge/route.ts` (PATCH) — no `amountCents` field accepted.
- `drizzle/migrations/0051_ledger_donors.sql` — includes `CREATE UNIQUE INDEX IF NOT EXISTS ix_ledger_acks_unique_txn ON ledger_acknowledgments(donation_txn_id)`.
- Vitest tests for `deriveAckType` must include the case: $300 gift + $75 quid-pro-quo → `'quid_pro_quo_75'`.

---

## DECISION-025: Dues↔Ledger coupling — same-transaction-atomic via `src/lib/dues-ledger-sync.ts`; `sync_stale` marker for reconciled-conflict

**Status:** Resolved
**Date:** 2026-06-26

**Decision:**
Six structural rulings for the Ledger inc 6a dues↔ledger auto-post feature:

1. **Helper module:** `src/lib/dues-ledger-sync.ts` (new file). Exports `syncDuesCreate(tx, payment)`, `syncDuesUpdate(tx, paymentId, patch)`, `syncDuesDelete(tx, paymentId)`. Accepts a Drizzle transaction client `tx`, never `db` directly — callers must wrap in `db.transaction()`.

2. **Atomicity:** The three dues API routes (`POST`, `PATCH`, `DELETE` on `/api/admin/dues/[memberId]`) wrap their existing DB write + the sync helper call in a single `db.transaction()`. The dues write and the ledger write either both commit or both roll back. Exception: if `getAdministrativeFundId()` returns null (configuration error — Administrative fund not seeded), the sync call throws; the catch block inside the transaction logs the error and sets a `syncFailed: true` flag on the response body without re-throwing, so the dues write still commits. This is the one best-effort carve-out: a dues payment without a ledger row is recoverable; a rolled-back dues payment is data loss.

3. **Idempotency:** `ledger_transactions` gains a `dues_payment_id uuid UNIQUE REFERENCES dues_payments(id) ON DELETE SET NULL` column. The unique constraint enforces one ledger row per dues payment. `ON DELETE SET NULL` (not CASCADE) is required: a hard-deleted dues payment must not cascade-delete a possibly-reconciled ledger row.

4. **Reconciled-conflict marker:** `ledger_transactions` gains a `sync_stale boolean NOT NULL DEFAULT false` column. When a dues payment is edited (PATCH) or deleted (DELETE) and its linked ledger row has `reconciled = true`, the sync helper sets `sync_stale = true` on the ledger row without modifying any other financial fields. The dues change proceeds. The dues API returns `{ syncStale: true }` in the response body. The `sync_stale` flag is surfaced in `guardrails()` (`src/lib/ledger.ts`) as a WARN-severity flag fed by a `syncStaleTxns` count added to `getOverview()` in `ledger-queries.ts`.

5. **Dependency direction:** Dues feature → ledger schema. `src/lib/dues-ledger-sync.ts` imports from `src/lib/db/schema.ts` (ledger tables) and `src/lib/ledger-queries.ts` (fund lookup). The ledger feature does not import from the dues feature. This direction is correct: the ledger is core infrastructure (shipped v1.20.0); dues is a feature that posts income to it.

6. **`donor_id` column on `ledger_transactions`:** A nullable `donor_id uuid REFERENCES ledger_donors(id) ON DELETE SET NULL` column is added to `ledger_transactions` to link Foundation income transactions to a donor record (independent of the acknowledgment). The acknowledgment table (`ledger_acknowledgments`) also carries `donor_id` for direct ack-to-donor linkage.

**Rationale:**
Same-transaction-atomic is the correct default for financial writes. The two alternatives considered were: (a) best-effort fire-and-forget (dues write commits first; ledger insert attempted after) — rejected because a crash between the two writes leaves dues recorded without a ledger entry, a silent discrepancy; (b) ledger-first (insert ledger row first, dues payment second) — rejected because failure-mode semantics are harder to reason about and the dues payment is the authoritative record. Atomic-with-catch satisfies both the data-integrity requirement and the practical requirement that a configuration error not block dues recording.

Placing the helper in `dues-ledger-sync.ts` rather than inside `ledger-queries.ts` isolates the cross-feature concern: the ledger query layer should not know about dues payments, and the dues routes should not know about ledger internals. The sync module is the explicit seam.

`ON DELETE SET NULL` on the `dues_payment_id` FK (rather than CASCADE) is required because a reconciled ledger transaction is part of the club's audited financial record; it must not be silently removed because someone deleted its source dues payment. `sync_stale` provides the signal for the treasurer to resolve the discrepancy manually.

**Impact:**
- New file: `src/lib/dues-ledger-sync.ts`.
- `src/lib/db/schema.ts` — `ledgerTransactions` gains `duesPaymentId` (uuid, unique, nullable, FK → dues_payments ON DELETE SET NULL) and `syncStale` (boolean, NOT NULL DEFAULT false) and `donorId` (uuid, nullable, FK → ledger_donors ON DELETE SET NULL).
- New tables in `schema.ts`: `ledgerDonors`, `ledgerAcknowledgments`.
- New idempotent migration: `drizzle/migrations/0051_ledger_donors_acks_dues_sync.sql` (or next sequential number — database-admin assigns).
- `src/app/api/admin/dues/[memberId]/route.ts` (POST) — wrapped in `db.transaction()`, calls `syncDuesCreate`.
- `src/app/api/admin/dues/[memberId]/[paymentId]/route.ts` (PATCH, DELETE) — wrapped in `db.transaction()`, calls `syncDuesUpdate` / `syncDuesDelete`.
- `src/lib/ledger.ts` — new `syncStaleTxns` input to `guardrails()`; new WARN flag.
- `src/lib/ledger-queries.ts` — `getOverview()` adds `syncStaleTxns` count.
- New API routes: `src/app/api/admin/ledger/donors/route.ts`, `src/app/api/admin/ledger/donors/[id]/route.ts`, `src/app/api/admin/ledger/transactions/[id]/acknowledge/route.ts`.
- New proxy route: `src/app/api/admin/ledger/acknowledgments/[id]/letter/route.ts`.
- New admin pages: `src/app/(dashboard)/admin/ledger/donors/` (list + detail with ack tab or sub-route — tech-lead decides per Suggestion 1).

---

## DECISION-024: `isGiving()` definition — fund-kind+flow+transfer-check only; null-party rows excluded from recent gifts

**Status:** Resolved
**Date:** 2026-06-26

**Decision:**
Two implementation-level rulings for the Ledger inc5 Impact Dashboard:

1. **`isGiving()` uses fund-kind + flow + transfer-check only — no category keyword matching.** The pure helper in `src/lib/ledger.ts` defines "giving" as: `flow === 'expense'` AND `transferGroupId === null` AND `fund.kind IN ('activity', 'charitable', 'scholarship')`. Category keywords (donation/grant/scholarship/vision/relief/screening) mentioned in the feature doc are NOT part of the definition. The SQL giving predicate in `getPhilanthropy()` in `src/lib/ledger-queries.ts` uses the same three-condition rule. Both definitions carry a cross-reference comment requiring sync.

2. **Null-`party` rows are excluded from the "Recent named gifts" section.** The `getPhilanthropy()` recent-gifts query adds `AND party IS NOT NULL` so that giving rows without a named recipient do not produce "Unnamed recipient: $X" entries. These rows are fully captured in all-time, current-FY, by-cause, and by-FY totals — only the named-recipients display excludes them.

**Rationale:**

_Category keywords:_ The feature doc lists category keywords as a secondary gate on `isGiving()`. However, categories are free text entered by the treasurer — any keyword list will silently miss transactions with unexpected category names (e.g., "youth program" vs. "Youth Programs"). The fund-kind gate (`kind IN ('activity','charitable','scholarship')`) is deterministic: it enforces the Administrative fund exclusion at the domain boundary and is identical in the pure helper and the SQL predicate. Adding keyword matching on top would diverge: the pure helper would need to check `categoryName`, which is not on the transaction row itself (it requires a join), making the helper no longer "pure." Keeping the rule to fund-kind+flow+transfer-check makes the helper fully testable without DB access and the SQL predicate fully consistent.

_Null party in recent gifts:_ A "Recent named gifts" section has user value when it names specific recipients ("$2,000 to Westerville Food Pantry"). A null-party entry adds no value and would require a placeholder ("Unnamed recipient") that confuses members. The aggregate sections (by-cause, by-FY, all-time total) capture every giving dollar including those without a named payee. Excluding null-party rows from only the recent-gifts display is the minimal change that keeps the section meaningful.

**Impact:**
- `src/lib/ledger.ts` — `isGiving(row, fundKind)` checks `row.flow`, `row.transferGroupId`, and `fundKind` only. No `categoryName` or keyword matching.
- `src/lib/ledger-queries.ts` — `getPhilanthropy()` SQL predicate: `status='posted' AND transfer_group_id IS NULL AND flow='expense' AND fund.kind IN ('activity','charitable','scholarship')`.
- `getPhilanthropy()` recent-gifts query adds `AND party IS NOT NULL`.
- Vitest tests include a case confirming that `isGiving()` returns true for an `administrative` fund → false (the exclusion is a fund-kind check, not a status or category check).

---

## DECISION-023: `csvCellSafe()` for ledger CSV export — injection guard lives in the export route, not in a shared util; dues `csvCell()` left unchanged

**Status:** Resolved
**Date:** 2026-06-25

**Decision:**
The ledger CSV export route (`src/app/api/admin/ledger/export/route.ts`) defines its own `csvCellSafe()` helper that extends the dues `csvCell()` logic with a leading-character injection guard: if a cell value's first character is `=`, `+`, `-`, or `@`, a tab character (`\t`) is prepended before any quoting step. This guards against spreadsheet formula injection (CVE-class: CSV injection). The existing `csvCell()` in `src/app/api/admin/dues/export/route.ts` is NOT modified. A Vitest unit test for `csvCellSafe()` is required before the export route ships.

The `csvCellSafe()` helper is applied to every free-text column (Category, Party/Payee, Memo in the transaction CSV; Line/Group and any category-derived label in the 990-prep CSV). Controlled-value columns (Date, Fund, Flow, Amount, Status, Reconciled, Payment Method) use a plain `csvCell()` inline (no injection guard needed — values are server-generated enums or formatted numbers).

**Rationale:**
Placing `csvCellSafe()` in the export route rather than extracting it to a shared util avoids pulling ledger-specific security logic into a file shared by unrelated exports. The dues export fields are all admin-controlled (no free-text from untrusted input); the ledger `party` and `memo` fields are free-text entered by treasurers and could contain `=` or `+`. The two helpers have different correctness requirements. Retroactively patching `csvCell()` in the dues export is out of scope for inc4; that surface will be caught in the next security review. The tab-prepend approach is the standard published defense (OWASP CSV Injection); it is invisible in most spreadsheet apps under normal rendering.

**Impact:**
- New local function `csvCellSafe()` in `src/app/api/admin/ledger/export/route.ts`.
- New Vitest unit test file (location: co-located or in `src/lib/__tests__/csv-ledger-export.test.ts`); minimum 8 cases (see Phase 3 design doc).
- `src/app/api/admin/dues/export/route.ts` — no change.
- Security review must audit whether `csvCell()` in the dues export should also be upgraded; flagged for the next 30-day security review.

---

## DECISION-022: `ledger_filings` 5-year cadence stored as `next_due_year integer`; `listFilings` includes a 5-year row only when `nextDueYear === fiscalYear + 1`

**Status:** Resolved
**Date:** 2026-06-25

**Decision:**
The `Statement of Continued Existence` (Ohio SOS, every 5 years) and any future `recurrence='5_year'` filing row is controlled by a `next_due_year integer` column on `ledger_filings`. The value is the **calendar year** in which `due_month/due_day` falls for the next required filing (e.g., `next_due_year=2030` means the filing is due `due_month/due_day` in calendar year 2030, which is inside FY2030 for a Lions Jul–Jun FY).

`listFilings(entityId, fiscalYear)` includes a `recurrence='5_year'` row only when `nextDueYear === fiscalYear + 1`. (The `+1` maps a FY start-year to the second calendar year that falls inside it, where months 1–6 land — Nov 15 of FY2029 = Nov 15 2029. Wait — Nov is month 11 ≥ 7, so it lands in the *first* calendar year of the FY. Nov of FY2029 = Nov 2029 = `fiscalYear + 0`. So the correct test for "does this row's due date fall inside `fiscalYear`?" is `nextDueYear === fiscalYear` for months ≥ 7 and `nextDueYear === fiscalYear + 1` for months < 7. Because the Statement of Continued Existence is due Nov 15 (month 11 ≥ 7), the correct test is `nextDueYear === fiscalYear`. `listFilings(2029)` includes the row when `next_due_year = 2029`.)

**Correction on filter predicate:** After applying `computeDueDate` logic (month ≥ 7 → same calendar year as FY start; month < 7 → FY start + 1), the test is:
- Month ≥ 7 (like Nov): `next_due_year === fiscalYear`
- Month < 7: `next_due_year === fiscalYear + 1`

Simplest implementation: `listFilings` computes the expected calendar year for the row's due month (`dueMonth >= 7 ? fiscalYear : fiscalYear + 1`) and compares to `nextDueYear`. Rows that do not match are excluded from the returned set.

On rollover, `ensureFilingsForFY` sets `next_due_year = prior.nextDueYear + 5`. The new row is a copy in the DB for every FY, but surfaces only in the FY where the computed calendar year matches.

**Rationale:**
Two simpler alternatives were considered:
- (a) Store a boolean `isDueThisFY` — requires updating the column every year, which adds write complexity to the rollover and is fragile if a year is skipped.
- (b) Compute the due year entirely from the seed year: `(fiscalYear - seedFY) % 5 === 0` — requires storing the `seedFY` on the row or hardcoding it in the query helper. It also makes the query helper dependent on knowing the original seed year, which would break if the entity's filings are ever re-seeded.

Storing `next_due_year` as an explicit column is the smallest, most self-contained approach: the value is always correct for the row at hand, rollover is a `+5` arithmetic operation, and the filter in `listFilings` is a single equality check. No external seed-year constant needed.

**Impact:**
- `ledger_filings` has a `next_due_year integer` column (nullable for `recurrence='annual'` rows; non-null for `recurrence='5_year'`).
- `listFilings` filters 5-year rows: `row.nextDueYear === (row.dueMonth >= 7 ? fiscalYear : fiscalYear + 1)`.
- `ensureFilingsForFY` sets `next_due_year = CASE WHEN recurrence = '5_year' THEN next_due_year + 5 ELSE NULL END` in the rollover INSERT.
- Migration seed for the Statement of Continued Existence seeds `next_due_year = 2030` (placeholder — the actual next Ohio SOS renewal year should be confirmed with the treasurer before the migration goes to production).

---

## DECISION-021: `ledger_filings` due-date storage — `dueMonth` + `dueDay` integers; rollover is an explicit idempotent `ensureFilingsForFY()` step, not write-on-read

**Status:** Resolved
**Date:** 2026-06-25

**Decision:**
Two data-shape rulings for the `ledger_filings` table in Ledger inc3 (Compliance):

1. **Due-date column shape:** Store `due_month integer NOT NULL` (1–12) and `due_day integer NOT NULL` (1–31) on `ledger_filings` in place of an absolute `due_date date` column. The absolute due date for display and overdue-check purposes is computed at query time as `make_date(fiscal_year_start_year + 1 if due_month < fy_start_month else fiscal_year_start_year, due_month, due_day)` — for the Lions Jul–Jun FY, months 1–6 land in the fiscal-year's second calendar year and months 7–12 land in the first. `listFilings(entityId, fiscalYear)` materializes each row's `dueDate` from these two columns. The seed data records real month/day pairs (e.g., IRS 990-N: `due_month=11, due_day=15`; Ohio Unclaimed Funds: `due_month=11, due_day=1`). The 5-year `Statement of Continued Existence` carries `recurrence='5_year'`; `listFilings` computes its next due-year at query time by finding the nearest multiple-of-5 boundary from the entity's first filing year.

2. **Auto-rollover mechanism:** The FY materialization is NOT a write-on-read side-effect inside `listFilings`. Instead, a dedicated `ensureFilingsForFY(entityId, fiscalYear)` server-action/helper inserts the next FY's rows (by copying the prior year's `agency`, `title`, `due_month`, `due_day`, `recurrence` and assigning `status = 'not_started'`) if none exist for that FY. This function is idempotent (`INSERT … ON CONFLICT DO NOTHING` keyed on `(entity_id, fiscal_year, agency, title)`). It is called: (a) once as an idempotent seed step in the migration for the current FY; (b) explicitly on first navigation to the compliance page when no rows exist for the requested FY (a server component calls it before rendering). `listFilings` is a pure read; it never inserts.

**Rationale:**

_Due-date shape:_ Storing an absolute `date` per row (e.g., `2026-11-15`) is correct for the seed FY but drifts on rollover — a copy that bumps the year field by 1 works for most rows but silently produces wrong dates for any filing that crosses the calendar-year boundary inside a Jul–Jun FY (e.g., a March filing in FY2026 is March 2027, not March 2026). The month/day column pair + FY-aware computation is deterministic, rollover-safe, and makes the seed data readable without requiring date arithmetic in the migration.

_Rollover mechanism:_ A write-on-read `listFilings` is architecturally problematic: (a) it violates the convention that `GET` requests on this codebase are side-effect-free — a `SELECT` that may do an `INSERT` is invisible to callers, difficult to test, and can produce duplicate-insert races under concurrent requests; (b) the existing codebase has no precedent for write-on-read query helpers, and introducing one would require special-casing in the API route middleware (no read-lock, no idempotency guard). An explicit `ensureFilingsForFY()` call in the server component is consistent with the `getSettings()` + singleton-upsert pattern already in `ledger-queries.ts`, is trivially testable, and its idempotency is provable from the `ON CONFLICT DO NOTHING` clause.

**Impact:**
- `ledger_filings` schema: `due_date date` column replaced by `due_month integer NOT NULL` + `due_day integer NOT NULL`. No `due_date` column in `schema.ts` or the migration.
- New computed-field helper in `src/lib/ledger-queries.ts`: `computeDueDate(fiscalYear, dueMonth, dueDay): Date` (exported; pure).
- `listFilings(entityId, fiscalYear)` returns rows enriched with a computed `dueDate: Date` property — it never inserts.
- New `ensureFilingsForFY(entityId, fiscalYear)` in `src/lib/ledger-queries.ts` (or a co-located `actions.ts`): idempotent INSERT … ON CONFLICT DO NOTHING.
- The compliance page server component calls `ensureFilingsForFY` before `listFilings`.
- Migration seed rows use `due_month` / `due_day` integer pairs.
- Tech-lead must specify the `computeDueDate` boundary rule (month < 7 → FY start year + 1, month ≥ 7 → FY start year) in the Phase 3 design doc. The 5-year cadence for `Statement of Continued Existence` is handled by a separate `nextDueYear` computation, also in tech-lead's design.

---

## DECISION-020: Receipt storage is pluggable via a `ReceiptStorage` interface; proxy routes stream content; store an opaque key, not a provider URL

**Status:** Resolved
**Date:** 2026-06-25

**Decision:**
Receipt file storage is exposed through a **`ReceiptStorage` interface** (three methods: `save`, `read`, `delete`) with two concrete adapters selected at runtime by environment:

- **`VercelBlobStorage`** (default in production): wraps `@vercel/blob`. Blobs are written under `receipts/<uuid>/<sanitized-name>` with `access: 'public'` but UUID-namespaced. The adapter is lazy-imported (`import()`) inside its module file so that local dev never loads the `@vercel/blob` package.
- **`LocalReceiptStorage`** (default when `BLOB_READ_WRITE_TOKEN` is absent): writes files under a `.receipt-store/` directory in the repo root (added to `.gitignore`). Reads and streams from disk. Requires zero configuration — no env var, no Vercel account.

Selection rule: `getReceiptStorage()` checks `process.env.BLOB_READ_WRITE_TOKEN`; if set, returns a `VercelBlobStorage` instance; otherwise returns a `LocalReceiptStorage` instance.

**Column rename:** `ledger_reimbursements.receipt_url` is renamed to `receipt_storage_key` (`text NOT NULL`). The column stores an opaque, provider-neutral key (e.g., `receipts/<uuid>/<filename>`) — not a full Vercel Blob URL. This is provider-agnostic and works identically for both adapters.

**Proxy routes stream bytes, not redirect.** `GET /api/members/reimbursements/[id]/receipt` and `GET /api/admin/ledger/reimbursements/[id]/receipt` call `getReceiptStorage().read(key)`, then return the raw bytes with `Content-Type: <contentType>` and `Content-Disposition: inline`. They do NOT redirect to any storage URL. The storage URL/path is never sent to the browser. This works identically for Vercel Blob and local-filesystem, and is strictly more private than a redirect.

**Upload route** returns `{ key: string }` (not `{ url: string }`). The key is stored in `receipt_storage_key`. The browser never learns the underlying blob URL or local path.

**`isBlobUrl()` is removed.** Because the upload route returns an opaque key (not a URL) and the column stores that key, there is no external-URL injection surface to validate. The Blob URL allow-list check on PATCH is replaced by a format check: the key must match the pattern `receipts/<uuid>/<filename>` and must exist in the storage (the read call returns null if not).

**`BLOB_READ_WRITE_TOKEN`** is required only in production. It is absent locally, and local dev needs no storage config at all.

**Rationale:**
DECISION-018 mandated Vercel Blob as the production storage provider — this decision does not change that. It adds a pluggability layer that fixes two problems DECISION-018 left open: (1) the original design required `BLOB_READ_WRITE_TOKEN` in local dev even though Vercel Blob cannot be used locally without network access and a real Blob store; (2) the redirect-based proxy model exposed the Vercel Blob CDN URL to the browser for the duration of the browser fetch, creating a window where the URL could be intercepted and reused without auth. Streaming the bytes from the server through the proxy closes that window and makes the two adapters behaviorally identical. The local adapter costs zero production-runtime overhead (never loaded) and zero configuration.

The `ReceiptStorage` interface also future-proofs the design: swapping to Cloudflare R2 or S3 in a future increment is a new adapter module, not a rewrite of upload/proxy routes.

**Impact:**
- New module: `src/lib/receipt-storage/index.ts` (interface + `getReceiptStorage()` factory + re-exports).
- New module: `src/lib/receipt-storage/vercel-blob.ts` (VercelBlobStorage adapter).
- New module: `src/lib/receipt-storage/local.ts` (LocalReceiptStorage adapter).
- `.receipt-store/` added to `.gitignore`.
- `src/lib/blob.ts` is **not created** (superseded by the receipt-storage module).
- `ledger_reimbursements.receipt_url` is **renamed** to `receipt_storage_key text NOT NULL` in migration `0046_ledger_controls.sql` and in `schema.ts`.
- Upload route returns `{ key }` instead of `{ url }`.
- Proxy routes (`GET .../receipt`) stream bytes via `getReceiptStorage().read(key)` instead of redirecting.
- `isBlobUrl()` helper is not needed and is not created.
- Refines DECISION-018.

---

## DECISION-019: Receipt file-type validation — hand-rolled magic-byte check, no `file-type` npm package

**Status:** Resolved
**Date:** 2026-06-25

**Decision:**
The receipt upload handler in `src/app/api/members/reimbursements/upload/route.ts` validates file type via a **hand-rolled magic-byte inspection** of the first 8 bytes of the uploaded buffer. No additional npm package (`file-type` or otherwise) is added. Supported formats and their byte signatures:

| Format | Bytes checked |
|--------|--------------|
| PDF | `25 50 44 46` (first 4: `%PDF`) |
| JPEG | `FF D8 FF` (first 3) |
| PNG | `89 50 4E 47 0D 0A 1A 0A` (all 8) |

If the buffer does not match any of these signatures, the handler returns 400. Content-Type from the request header is used as a hint for the error message only — the magic bytes are the authoritative check.

**Rationale:**
The `file-type` npm package (~50 KB, MIT, ESM-only) would work correctly for this use case. However, this project must validate exactly three MIME types (PDF, JPEG, PNG). The magic bytes for all three fit in a trivial 10-line helper function. Adding a dependency for three byte comparisons introduces: (1) a package to audit at every `pnpm audit` run; (2) ESM-only compatibility surface to manage in a Next.js App Router project; (3) ongoing maintenance cost if the package releases breaking changes. The hand-rolled check is simpler, has zero maintenance surface, is fully transparent to the reader, and is correct for the use case. The dependency evaluation criteria prefer the option already available — in this case, Node.js `Buffer` comparison — when it solves the problem adequately.

**Impact:**
- No new npm package.
- The magic-byte logic lives in `src/lib/blob.ts` (the `uploadReceipt` helper). It is unit-testable with a three-case Vitest test (valid PDF, valid JPEG, invalid content).
- If a future increment requires a broader set of supported file types (e.g., Word docs, spreadsheets), this decision should be revisited and `file-type` evaluated at that time.

---

## DECISION-018: Receipt file storage for ledger reimbursements — Vercel Blob with server-minted signed URLs

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
Receipt files for `ledger_reimbursements` are stored in **Vercel Blob** (`@vercel/blob` npm package, new dependency). Blobs are uploaded server-side from the receipt-upload route handler (never from the browser directly to Blob), minted with `put(path, stream, { access: 'public' })` but placed under a UUID path that is not guessable. All receipt reads from the member portal or admin UI go through a **server-side proxy route** (`GET /api/members/reimbursements/[id]/receipt` for the member, `GET /api/admin/ledger/reimbursements/[id]/receipt` for officers) that verifies session + ownership/permission before redirecting to the blob URL. The blob URL itself is never embedded in HTML or returned in JSON to the client; every access is mediated by a server check.

Required new env var: `BLOB_READ_WRITE_TOKEN` (Vercel Blob store token).

The `receiptUrl` column on `ledger_reimbursements` stores the full Vercel Blob URL (e.g., `https://<store>.public.blob.vercel-storage.com/<uuid>/<filename>`). File-type validation (PDF, JPEG, PNG; max 10 MB) is enforced server-side in the upload handler before writing to Blob.

The existing `receiptUrl` text field on `ledger_transactions` (ordinary transactions, FU-3) remains a paste-URL text field for now — no file-upload UX for ordinary transactions in inc2. The file-storage decision applies only to `ledger_reimbursements` in this increment.

The `public/uploads`-based upload handler at `src/app/api/admin/upload/route.ts` (used for campaign images) is left untouched; that surface is not financial and ephemeral loss there is acceptable. Receipt files are financial documents with a 7-year retention requirement — they require durable object storage.

**Rationale:**
- `public/uploads` + `writeFile` is already used for campaign images and is the only file-upload precedent in the codebase. That handler was confirmed unacceptable for receipts: Vercel's serverless runtime provides no persistent local disk, so any file written to the local filesystem is lost between invocations and certainly lost on redeployment. Financial documents with a 7-year retention requirement cannot use ephemeral storage.
- **Vercel Blob** is the correct fit: the project is deployed on Vercel, Blob is native to the platform (no cross-provider credentials, no separate CDN), it is actively maintained, and the `@vercel/blob` package adds negligible bundle weight to a server-only upload route. License: Apache-2.0.
- **Cloudflare R2 / S3** would work but introduce additional cross-provider credentials (`AWS_ACCESS_KEY_ID`, etc.) and a heavier SDK for a single use-case in a small club app. The dependency evaluation criteria prefer the option that is already available in the deploy environment.
- **Storing blobs in Postgres** (bytea) is rejected: blob columns at multi-MB scale degrade query performance across all tables sharing the DB connection pool and violate the principle of keeping the DB for structured data only.
- The access-control model (server proxy, never raw blob URL to the client) provides defense-in-depth: even if a blob URL were somehow leaked, the server route is the only entry point that links the UUID path back to a member identity or a permission check.

**Impact:**
- New npm dependency: `@vercel/blob`. Add to `package.json` (production dependency).
- New env var: `BLOB_READ_WRITE_TOKEN` — deployment-engineer must document in Vercel environment variables.
- New upload route: `src/app/api/members/reimbursements/upload/route.ts` — accepts a multipart file, validates type + size, calls `put()`, returns the blob URL to the server action (not to the browser). This is a server action or route handler intermediary, not a direct browser-to-Blob upload.
- New receipt-proxy routes: `GET /api/members/reimbursements/[id]/receipt` (auth + memberId ownership check → redirect) and `GET /api/admin/ledger/reimbursements/[id]/receipt` (auth + `LEDGER_VIEW` → redirect).
- `ledger_reimbursements.receiptUrl` column: `text NOT NULL` (required — every reimbursement must have a receipt).
- `ledger_transactions.receiptUrl` remains text (paste-URL) for ordinary transactions — no file upload in inc2 for that surface.
- Security review must audit: upload file-type sniffing (MIME type from Content-Type header is spoofable — server must also inspect the first bytes), size limit enforcement, that the blob path is UUID-namespaced (not predictable), and that the proxy routes return 404 (not 403) for IDs that exist but belong to another member.

---

## DECISION-017: Ledger `flow` column stores `'income' | 'expense'` only; `transferGroupId` is the transfer discriminator

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
The `flow` column on `ledger_transactions` takes only two values: `'income'` and `'expense'`. It does NOT store a third value `'transfer'`. For a transfer pair (two linked rows per DECISION-016), the debit row stores `flow = 'expense'` and the credit row stores `flow = 'income'`. The `transferGroupId` UUID column (non-null on both rows of a pair) is the sole discriminator used to: (a) label rows as "Transfer" in the UI, (b) enforce two-row atomic delete/edit, and (c) join transfer pairs in the inc2 firewall guardrail. No check constraint on `flow` may include `'transfer'` as a valid value.

**Rationale:**
DECISION-016 established two linked rows so that `fundBalanceCents()` can be a single-pass sum with no special cases. That property only holds if `flow` encodes the sign direction (`'income'` = positive, `'expense'` = negative) on each row independently. If `flow = 'transfer'` were stored, the balance helper would need to know whether the queried fund is the source (debit) or destination (credit) of each transfer row — reintroducing exactly the asymmetry DECISION-016 was designed to eliminate. The spec and DECISION-016 text reference `flow = 'transfer'` as the *conceptual* category, not a literal column value; this decision binds the implementation to the reading that preserves the single-pass property.

**Impact:**
- `ledger_transactions.flow` check constraint (if any): `flow IN ('income', 'expense')` — no `'transfer'`.
- `fundBalanceCents()` in `src/lib/ledger.ts`: income rows add, expense rows subtract, no other branch needed.
- UI code that renders "Transfer" derives the label from `transferGroupId IS NOT NULL`, not from `flow = 'transfer'`.
- The inc2 firewall guardrail joins on `transferGroupId` and checks `sourceFund.kind` vs `destFund.kind` — it does not filter on a `flow` value.

---

## DECISION-016: Ledger transfer representation — two linked rows via `transferGroupId`

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
Ledger transfers between funds are stored as **two linked rows** in `ledger_transactions`, not a single row with a `transferFromFundId` annotation. The debit row has `flow = 'expense'`, `fundId = sourceFundId`, and a UUID `transferGroupId`. The credit row has `flow = 'income'`, `fundId = destFundId`, and the same `transferGroupId`. Both rows share the same `entityId`, `txnDate`, `amountCents`, and `memo`. The server action that records a transfer inserts both rows atomically (a single DB transaction). Cross-entity transfers are not defined and must be rejected server-side.

The `flow = 'transfer'` discriminator is retained on both rows (alongside `transferGroupId`) so the UI can render them with a "Transfer" label, suppress the `party` required-field validation on the debit row, and so the inc2 firewall guardrail can detect Activity→Admin flows by joining on `transferGroupId` to find pairs where source `fund.kind = 'activity'` and destination `fund.kind = 'administrative'`.

**Rationale:**
The single-row design (one row, `transferFromFundId` nullable) makes `fundBalanceCents()` asymmetric: the helper cannot be a simple sum over `(fundId, flow)` tuples because transfer rows serve double duty — income for the destination fund, expense for the source fund in the same row. Every balance query and the inc2 guardrail would need to special-case this. The two-row design keeps `fundBalanceCents()` a single-pass sum with no special cases: each fund sums only its own rows. The firewall guardrail becomes a straightforward join on `transferGroupId`. Both the debit and credit appear in their respective fund ledgers as first-class rows, satisfying the audit-trail requirement symmetrically.

**Impact:**
- `ledger_transactions` gains a nullable `transferGroupId uuid` column (no FK — it is a self-join key within the same table).
- `src/lib/ledger.ts` — `fundBalanceCents()` sums all rows for a fund by sign (income positive, expense negative) with no transfer special-case.
- The server action for recording a transfer inserts two rows in a single DB transaction. The form UI collects source fund, destination fund, amount, date, memo — one submission.
- `flow = 'transfer'` is still a valid discriminator value and appears on both rows of a transfer pair.
- `transferFromFundId` column from the spec prototype is dropped — that was a demo-prototype artifact, not a schema commitment.

---

## DECISION-015: Fiscal-year convention is start-year, shared via `src/lib/fiscal-year.ts`

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
The Lions fiscal year (Jul 1 – Jun 30) is labeled by its **starting** calendar year everywhere in the app: `FY2026 = Jul 1 2026 – Jun 30 2027`. The helpers `getFiscalYear` / `currentFiscalYear` / `fiscalYearLabel` are extracted from `src/lib/dues.ts` into a single shared module `src/lib/fiscal-year.ts` (re-exported from `dues.ts` for back-compat). The forthcoming Ledger accounting feature imports from `@/lib/fiscal-year` rather than redefining it.

**Rationale:**
The Ledger prototype (`Westerville_Lions_Ledger.html`) labeled the same 12 months by their **ending** year (`FY2026 = Jul 2025 – Jun 2026`) — off by one from the shipped dues feature. Two features disagreeing on what "FY2026" means would cause treasurers to record dues and accounting against different windows and mis-file. The transparency doc's per-capita cycle (Jul 2026 → Jun 2027 as one Lions year) matches the start-year labeling already shipped in dues, so we standardize on it and give it one home.

**Impact:**
New file `src/lib/fiscal-year.ts`; `dues.ts` now re-exports the three helpers (no behavior change — dues was already start-year, so no data migration). The Ledger spec (`docs/features/the-ledger-accounting.md`, §2) and all future ledger fiscal-year math depend on this module. The prototype's end-year labeling is explicitly dropped.

---

## DECISION-014: Dues Tracking scope expansion — treasurer role, two-amount dues_settings, dues_category on members, new permission keys

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
Five implementation-level decisions added in the Phase 3 loop-back revision after scope expansion (work-log: `docs/work-log/2026-06-24-dues-tracking.md`):

1. **New `treasurer` role seeded at sort_order 3.** The existing role order (admin=1, board_member=2, member=3, volunteer=4) gains `treasurer` at position 3; `member` shifts to 4, `volunteer` to 5. The migration uses conditional UPDATEs (`WHERE name = 'member' AND sort_order = 3`) to make the bump idempotent. `ROLES.TREASURER = "treasurer"` added to `src/lib/permissions.ts`.

2. **Two permission keys replace the old single `dues.view` / `membership.manage` design.**
   - `FEATURES.DUES_VIEW = "dues.view"` — read gate. Bound to `admin` + `board_member` + `treasurer`.
   - `FEATURES.DUES_MANAGE = "dues.manage"` — write gate. Bound to `admin` + `treasurer` ONLY. `membership.manage` is NOT the dues write gate. Membership managers who are not admins or treasurers have no dues write access.
   - All read surfaces gate on `hasAnyFeature([DUES_VIEW, DUES_MANAGE])`. All write surfaces gate on `hasFeature(DUES_MANAGE)`. CSV export gates on `hasAnyFeature([DUES_MANAGE, REPORTS_EXPORT])`.

3. **`dues_settings` holds two amounts per fiscal year.** The single `expected_amount_cents` column from DECISION-013 does not exist. The table has `individual_amount_cents` and `family_amount_cents` instead. The status query resolves the applicable amount with a CASE expression keyed on `m.dues_category`. FY2026 seed: the club's approved individual and family rates.

4. **New `members.dues_category` column (`text NOT NULL DEFAULT 'individual'`).** Values: `individual | family`. Set by treasurer/admin on the per-member dues detail page via `PATCH /api/admin/dues/[memberId]/category`. Existing members default to `individual` via the column default. Changing the category retroactively recomputes status for all fiscal years (acceptable at club scale; documented in UI).

5. **Named treasurer role assignments in migration.** Chris Henson and James Shively receive the `treasurer` role via idempotent email-keyed `user_roles` INSERTs in `0040_dues_tracking.sql`. Email keys (not UUID) ensure the migration works in production without hardcoding environment-specific IDs. (Later revised in DECISION-089 to key off the `SEED_ADMIN_EMAIL` environment variable rather than hard-coded addresses.)

**Rationale:** A separate `treasurer` role with its own permission key keeps financial write access narrowly scoped without requiring new UI for role management. The two-amount design is the minimal extension for a family discount: one row per year, two columns, resolved at query time. Putting `dues_category` on the member (not per payment or per fiscal year) reflects the reality that membership type is a stable attribute of the person, not a per-year decision. Email-keyed user assignments are idempotent across environments.

**Impact:**
- `src/lib/db/schema.ts` — `duesCategory` column on `members`; `individualAmountCents` + `familyAmountCents` on `duesSettings` (no `expectedAmountCents`).
- `src/lib/permissions.ts` — `DUES_VIEW`, `DUES_MANAGE` in `FEATURES`; `TREASURER` in `ROLES`.
- `drizzle/migrations/0040_dues_tracking.sql` — DDL + treasurer role seed + sort_order bumps + FY2026 seed + user_roles bindings.
- `drizzle/migrations/0041_dues_permissions.sql` — both feature rows + role bindings.
- `src/lib/dues.ts` — `deriveStatus()` takes `(totalPaidCents, expectedCents | null)`.
- New API endpoint: `PATCH /api/admin/dues/[memberId]/category`.
- New admin component: `DuesCategoryControl` on per-member detail page.
- New admin component: `DuesConfigureModal` (two-input) on dues list page.

**Amends:** DECISION-013 — the Impact bullet for `dues_settings.expected_amount_cents` is superseded. The fiscal-year integer convention and integer-cents storage decisions in DECISION-013 remain valid and unchanged.

---

## DECISION-013: Dues Tracking — fiscal year as starting integer, amounts as integer cents, status derived on read

**Status:** Resolved (Impact amended by DECISION-014 — `dues_settings` has two amount columns, not one)
**Date:** 2026-06-24

**Decision:**
Three implementation-level data choices for the `dues_payments` and `dues_settings` tables:

1. **Fiscal year stored as a single integer (the starting calendar year).** FY2026 = Jul 1 2026 – Jun 30 2027 is stored as `fiscal_year = 2026`. The helper `getFiscalYear(date)` in `src/lib/dues.ts` maps any payment date to this integer: if the month is January–June (0–5), return `year - 1`; if July–December (6–11), return `year`. This avoids storing a date range per year and avoids any ambiguity about which year a row belongs to. Display label is `FY2026 (Jul 2026 – Jun 2027)`.

2. **Amounts stored as integer cents.** `amount_cents: integer` avoids floating-point rounding on financial values. The UI divides by 100 for display and multiplies by 100 on input. Negative values represent refunds/reversals. Zero is disallowed at the application layer (validated before insert).

3. **Dues status (Paid / Partial / Unpaid) computed on read, never stored.** Status = `COALESCE(SUM(amount_cents), 0)` for a `(member_id, fiscal_year)` pair, compared to the applicable `dues_settings` amount for that year (individual or family, per DECISION-014). No denormalized status column on `members` or `dues_payments`. This eliminates the risk of stale cached status and keeps the data model minimal; the club's scale (~100 members) makes the GROUP BY query negligible.

**Rationale:** Integer fiscal year is unambiguous and queryable with a simple equality filter. Integer cents is standard practice for financial storage at any scale. Derived status avoids the class of bugs where a stored flag diverges from the actual payment sum after an edit or delete.

**Impact:**
- `dues_payments.fiscal_year`: `integer NOT NULL`
- `dues_payments.amount_cents`: `integer NOT NULL` (non-zero enforced at app layer)
- `dues_settings`: two amount columns — `individual_amount_cents` and `family_amount_cents` (see DECISION-014; the single `expected_amount_cents` column is superseded)
- `src/lib/dues.ts` — new file: `getFiscalYear()`, `currentFiscalYear()`, `fiscalYearLabel()`, `deriveStatus()`
- No stored status column anywhere.

---

## DECISION-012: Dues Tracking — separate `/admin/dues` route, `DUES_VIEW` permission key, CSV via Response + manual encoding, member-portal path reserved

**Status:** Resolved
**Date:** 2026-06-24

**Decision:**
Four structural rulings for the Annual Membership Dues Tracking feature (work-log: `docs/work-log/2026-06-24-dues-tracking.md`):

1. **Separate `/admin/dues` route, not a tab under `/admin/membership`.** The existing `/admin/membership` route is scoped to membership *applications* (the `membership_applications` table). Dues tracking is a financially distinct domain (a `dues_payments` table linked to `members`). Merging the two would conflate a one-time intake workflow with a recurring per-year ledger, creating a surface with two unrelated data models and two unrelated permission audiences. The new route lives at `src/app/(dashboard)/admin/dues/` with its own top-level sidebar entry, gated on the new `DUES_VIEW` key. A sub-route at `src/app/(dashboard)/admin/dues/[memberId]/` holds per-member detail. The admin API handlers live under `src/app/api/admin/dues/`.

2. **New `DUES_VIEW` feature key added to the `FEATURES` catalog.** The analyst's Option A (new `dues.view` key, bound to `board_member` and `admin`) is the architecturally correct choice. Option B (grant `membership.manage` to `board_member`) would give board members write-API access even when the UI hides controls — a quiet invariant violation. `DUES_VIEW` becomes the read gate; `MEMBERSHIP_MANAGE` remains the write gate. Page-level and API-level checks use `hasFeature()` with these two keys; no second gating mechanism is introduced.

3. **Export uses `Response` with hand-rolled CSV, not `exceljs`.** The existing `exceljs` export produces an `.xlsx` file targeted at Zeffy's import format. The dues export is a plain auditor CSV (name, email, year, amount, status). Adding a 1 MB+ Excel workbook for six columns of plain text is not justified. A hand-rolled `text/csv` response — already a supported output of the native `Response` API in Node — keeps the bundle clean. `exceljs` is not introduced as a new dependency for this surface.

4. **Member self-view path reserved at `/members/dues` but not built in this increment.** If member self-view is added later, it lives in the existing `src/app/members/` route group (already authenticated), not in `/(dashboard)/admin`. No code is written for this path now; the reservation is noted so the data model (Phase 3) does not foreclose it.

**Rationale:** Separating dues from membership applications keeps each admin surface coherent. A new permission key is the only correct enforcement model for the read-vs-write split. Hand-rolled CSV avoids a new dependency. Reserving the member self-view path prevents a schema decision from accidentally locking out the future increment.

**Impact:**
- `src/app/(dashboard)/admin/dues/` — new route directory (Phase 4).
- `src/app/(dashboard)/admin/dues/[memberId]/` — new sub-route for per-member detail (Phase 4).
- `src/app/api/admin/dues/` — new API route directory (Phase 4).
- `src/components/admin/admin-sidebar.tsx` — new "Dues" entry gated on `DUES_VIEW` (Phase 4).
- `src/lib/permissions.ts` — `DUES_VIEW: "dues.view"` added to `FEATURES` (Phase 4, via add-permission skill).
- `drizzle/migrations/` — idempotent migration binding `dues.view` to `admin` and `board_member` roles (Phase 4, via add-permission skill).
- No new npm dependencies introduced.

---

## DECISION-011: Write-in Signups implementation details — `kind` discriminator, shared `AdminRsvpRow` type, no `force` flag, no server capacity check

**Status:** Resolved
**Date:** 2026-05-20

**Decision:**
Four implementation-level rulings for the Write-in Signups feature, downstream of DECISION-010:

1. **Explicit `kind` discriminator in POST body.** `POST /api/admin/events/[id]/signup` uses `{ kind: "member" | "guest", ... }` as the discriminator rather than inferring intent from the presence/absence of `userId`. If `kind` is absent but `userId` is present, the server treats it as `kind: "member"` for backward compatibility during the transition (existing call sites in `occurrence-rsvp-section.tsx` and `admin-event-rsvp-table.tsx` do not yet send `kind`; they are updated in step 8 of the implementation order).

2. **`AdminRsvpRow` hoisted to `src/types/admin-rsvp.ts`.** The local `RsvpRowData` interface in `occurrence-rsvp-section.tsx` and the local `RsvpRow` interface in `admin-event-rsvp-table.tsx` are equivalent types with different names. `WriteInForm`'s `onAdded` callback would require a mapped adapter at each call site if the types stayed local and diverged. Hoisting to `src/types/admin-rsvp.ts` resolves the naming conflict, removes the adapter risk, and gives TypeScript a single source of truth for the admin attendee row shape. The raw DB query result type (`RsvpRow` in `page.tsx` lines 12–20) stays local — it represents the pre-consolidation Drizzle query shape and is not the same thing.

3. **No `force: true` flag in the POST body.** The server never enforces a capacity cap on the admin signup path (existing behavior). The inline client warning (yellow advisory above the submit button) is the only capacity signal. The `created_by_user_id` audit column implicitly records admin-initiated override inserts. Adding a `force` flag would introduce a code path with no observable server-side effect.

4. **No server-side capacity check on admin POST.** Consistent with existing behavior — the admin path bypasses capacity enforcement. The client advisory warning satisfies the soft-warn policy from Phase 1.

**Rationale:** Explicit discriminators eliminate a class of client bugs (sending both `userId` and `guestName`). Hoisting the shared type captures the real duplication between the two components at the type level without merging their structurally different parents. Omitting `force` and the server cap check keeps the admin path consistent with its pre-existing behavior and avoids dead code.

**Impact:**
- `src/types/admin-rsvp.ts` — new file.
- `src/components/admin/occurrence-rsvp-section.tsx` — local `RsvpRowData` removed; imports `AdminRsvpRow`.
- `src/components/admin/admin-event-rsvp-table.tsx` — local `RsvpRow` removed; imports `AdminRsvpRow`.
- `src/app/(dashboard)/admin/events/[id]/page.tsx` — row-mapping output typed as `AdminRsvpRow`; `isGuest: !r.userId` added to non-recurring rows.
- `src/app/api/admin/events/[id]/signup/route.ts` — POST branches on `kind`; backward-compat fallback for absent `kind`.

---

## DECISION-010: API shape, lookup endpoint, component placement, and schema addition for Write-in Signups

**Status:** Resolved
**Date:** 2026-05-20

**Decision:**
Four structural rulings for the Write-in Signups feature (work-log: `docs/work-log/2026-05-20-write-in-signups.md`):

1. **Extend the existing admin signup route; no separate `/guest-signup` route.** `POST /api/admin/events/[id]/signup` accepts a discriminated body: either `{ userId, occurrenceDate? }` (existing member path) or `{ guestName, guestEmail?, occurrenceDate?, force? }` (new guest path). `DELETE` accepts either `{ userId, occurrenceDate? }` or `{ rsvpId }` (new guest path; requires eventId ownership check). A new `PATCH /api/admin/events/[id]/signup/[rsvpId]` route handles in-place guest edits at `src/app/api/admin/events/[id]/signup/[rsvpId]/route.ts`.

2. **Email-match lookup lives at `GET /api/admin/members/lookup?email=...`** (`src/app/api/admin/members/lookup/route.ts`). Gated by `FEATURES.EVENTS_EDIT` (not `MEMBERS_VIEW`). Returns only `{ id, name, email }` to limit PII exposure. No existing endpoint does a point-lookup by email; the full-list `GET /api/admin/members` over-fetches for this purpose.

3. **One shared `WriteInForm` component in `src/components/admin/write-in-form.tsx`.** Reused by both `occurrence-rsvp-section.tsx` (recurring path) and `admin-event-rsvp-table.tsx` (non-recurring path). The two call sites differ only in whether `occurrenceDate` is passed. No unification of the parent components is required.

4. **`created_by_user_id` added to `event_rsvps`.** Nullable `uuid` referencing `users.id` with `ON DELETE SET NULL`. Member self-signups leave it null; admin write-ins populate it with the session user's id. Idempotent migration: `ALTER TABLE event_rsvps ADD COLUMN IF NOT EXISTS created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL;`. No index needed.

**Rationale:** Extending the existing route avoids duplicating auth preamble and response shape. The narrow lookup endpoint limits data exposure to exactly what the email-match CTA requires. A single shared `WriteInForm` captures the real duplication between the two admin RSVP components without merging their structurally different parent state. The audit column is low-risk (nullable, idempotent migration) and provides an accountable record for capacity-override inserts.

**Impact:**
- `src/app/api/admin/events/[id]/signup/route.ts` — extended (POST + DELETE branches).
- `src/app/api/admin/events/[id]/signup/[rsvpId]/route.ts` — new file (PATCH).
- `src/app/api/admin/members/lookup/route.ts` — new file (GET).
- `src/components/admin/write-in-form.tsx` — new file.
- `src/lib/db/schema.ts` — `createdByUserId` column added to `eventRsvps`.
- `drizzle/migrations/` — new idempotent migration for `created_by_user_id` column.
- Three latent bug fixes in `occurrence-rsvp-section.tsx`, `admin-event-rsvp-table.tsx`, and `admin/events/[id]/page.tsx` are included in the same implementation pass.

---

## DECISION-009: Component rename strategy and shadcn scaffold classification for Add-to-Calendar dropdown

**Status:** Resolved
**Date:** 2026-05-20

**Decision:**
Two structural rulings for the "Add to Calendar — Provider Dropdown" feature (work-log: `docs/work-log/2026-05-20-add-to-calendar-dropdown.md`):

1. **Rename in place, not alongside.** `src/components/events/add-to-calendar-button.tsx` is renamed to `add-to-calendar-dropdown.tsx` and its body is replaced entirely. A parallel file is not created. The old component (`AddToCalendarButton`) will have no callers after this feature ships; keeping both files creates an ambiguity that must be managed forever. Four call sites are updated as part of the same change. The new export is `AddToCalendarDropdown`.

2. **`npx shadcn@latest add dropdown-menu` is not a new npm dependency.** `@radix-ui/react-dropdown-menu` is already in `package.json`. The scaffold command generates `src/components/ui/dropdown-menu.tsx` — a TypeScript/TSX wrapper file — and adds no new entry to `pnpm-lock.yaml`. This is the same structural pattern as `src/components/ui/confirm-dialog.tsx` (a hand-written Radix wrapper). DECISION-008's "no new npm dep" ruling is preserved.

**Rationale:** Rename-in-place eliminates dead artifacts in a single commit. The shadcn scaffold ruling keeps the wrapper consistent with the rest of `src/components/ui/` without widening the dependency graph.

**Impact:**
- `src/components/events/add-to-calendar-button.tsx` → `src/components/events/add-to-calendar-dropdown.tsx` (renamed, body replaced).
- `src/components/ui/dropdown-menu.tsx` created via shadcn scaffold.
- Four call sites updated to import `AddToCalendarDropdown` from the new path.
- Dead `eventTitle` prop removed from the component and all call sites (v1.15.0 follow-up, closed here).

---

## DECISION-008: ICS generator, route, and button placement for Add-to-Calendar feature

**Status:** Resolved
**Date:** 2026-05-20

**Decision:**
Three structural rulings for the Add-to-Calendar feature (work-log: `docs/work-log/2026-05-20-add-to-calendar.md`):

1. **ICS generator lives in `src/lib/events.ts`.** The generator functions (`generateIcsEvent`, `generateIcsSeries`, `buildVcalendar`) are added as new exports to the existing file rather than a new `src/lib/ics.ts` or `src/lib/events/ics.ts`. `events.ts` already owns `generateOccurrences`, `parseWallClock`, and `easternOffsetFor` — all three are required by the ICS generator. Keeping them co-located avoids a cross-file import of a module that owns every piece of data the generator needs. File will reach ~500 lines; that is still well within a single-concern boundary.

2. **Route lives at `src/app/api/events/[id]/ics/route.ts`, not under a new `/api/ics/` namespace.** The existing public event API lives at `src/app/api/events/[id]/rsvp` and `src/app/api/events/[id]/signup`. An ICS download is another operation on the same event resource and belongs in the same resource tree. A top-level `/api/ics/` namespace adds a second resource tree that mirrors `/api/events/` without justification. A single handler at this path uses an internal branch (see ruling 3) to enforce `isPublic` vs. `FEATURES.MEMBERS_VIEW`.

3. **Single handler with an internal auth branch.** One `GET` handler checks: if the event is public (`isPublic === true`), serve the ICS to any caller; if private, require a session and `hasFeature(session.user.features, FEATURES.MEMBERS_VIEW)`. Two separate handlers (one public, one member) would share identical ICS generation logic and differ only in the five-line auth preamble — not enough divergence to justify duplication.

4. **No new npm dependency.** A hand-rolled ICS generator (~200 lines) is correct. The `ics` and `ical-generator` npm packages are actively maintained but neither is already in `package.json`. The ICS format needed here is a small, well-specified subset of RFC 5545 (VCALENDAR + VEVENT + optional VTIMEZONE). The project dependency evaluation criteria require that an existing dependency solve the problem before a new one is added. None does. Adding a new dep for ~200 lines of string building (where correctness is fully verifiable against the RFC) is not warranted. No bundle-size impact on the server-only route.

5. **`<AddToCalendarButton>` lives in `src/components/events/`.** It is an event-surface-specific component, not a general UI primitive, so `src/components/ui/` is wrong. Its only peer event components are `occurrence-signup-list.tsx` and `single-event-signup.tsx`, both already in `src/components/events/`.

**Rationale:** Nesting under the existing events resource tree and co-locating the generator with its dependencies are the two choices that minimize new indirection. The single-handler-with-branch pattern matches the existing RSVP handler, which also branches on session state internally.

**Impact:**
- `src/lib/events.ts` gains ICS generator exports (~200 lines).
- New route: `src/app/api/events/[id]/ics/route.ts`.
- New component: `src/components/events/add-to-calendar-button.tsx`.
- No new npm dependency. No new migration. No new FEATURES key.

---

## DECISION-007: `OccurrenceGroupData.date` stays typed as `Date`; `rsvpByDate` key uses `format(d, "yyyy-MM-dd HH:mm:ss")`

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
`OccurrenceGroupData.date` remains typed as `Date` (not changed to `string`). After `eventRsvps.occurrenceDate` switches to `mode: "string"`, the `rsvpByDate` map key in `src/app/(dashboard)/admin/events/[id]/page.tsx` changes from `row.occurrenceDate?.toISOString() ?? "null"` to `row.occurrenceDate ?? "null"` (plain string from DB). The lookup key at line 119 changes from `d.toISOString()` to `format(d, "yyyy-MM-dd HH:mm:ss")` (date-fns, local components) so both sides of the map use the same string format that Postgres returns.

**Rationale:** `generateOccurrences` returns `Date[]`; changing `OccurrenceGroupData.date` to `string` would cascade type changes through the entire admin page, the orphan-detection loop, and the sort comparator — more churn than benefit. The Date type is correct and coherent as long as dates are locally parsed on the way in (via `parseWallClock`). The map key format change is a surgical two-line edit that makes both sides consistent without touching the type.

**Impact:** Two lines in `src/app/(dashboard)/admin/events/[id]/page.tsx` — lines 99 and 119. No type change to `OccurrenceGroupData`.

---

## DECISION-006: Helper placement and `formatEventWhen` centralization for wall-clock refactor

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
New time helpers (`parseWallClock`, `formatEasternOffset`, `formatEventWhen`) live in the existing `src/lib/events.ts`, not in a new file or subdirectory. A single `formatEventWhen(event): string` helper is required and must be the only place that branches on `event.isAllDay` for display purposes — callers must not re-implement the branch inline.

**Rationale:** `events.ts` is 245 lines and handles a single domain. Adding three small helpers (~30 lines each) reaches ~330 lines — still cohesive. A new `src/lib/event-times.ts` file would require updating ~12 import sites and adds indirection without justification at this size. The centralized `formatEventWhen` helper is required because 10+ display sites need the all-day branch; a missing branch at any one site produces a silent wrong display (time shown when it should be omitted, or vice versa). Making the branch optional-inline creates an untestable invariant.

**Impact:** `src/lib/events.ts` gains three new exported functions. All display sites import and call `formatEventWhen` rather than branching directly on `isAllDay`.

---

## DECISION-005: Migration shape and `mode: "string"` annotation for wall-clock columns

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
One migration file (`drizzle/migrations/0037_events_wall_clock_and_all_day.sql`) adds the single new DDL change: `ALTER TABLE events ADD COLUMN IF NOT EXISTS is_all_day boolean NOT NULL DEFAULT false`. The `mode: "string"` annotation on `events.startDate`, `events.endDate`, `events.recurrenceEndDate`, and `eventRsvps.occurrenceDate` is a Drizzle TypeScript-only annotation — it instructs Drizzle to return the raw Postgres string rather than constructing a `Date` object. It emits no DDL and will not alter or drop the column on `db:push`. No second migration file is needed for the mode changes.

**Rationale:** Splitting into two migrations (one for `is_all_day`, one as a documentation note) adds file noise with no operational benefit — the mode annotation requires zero SQL. A single migration with only the `ADD COLUMN IF NOT EXISTS` statement satisfies the idempotency invariant (CLAUDE.md: "Every statement must be idempotent"). Confirming mode is DDL-safe is critical: Drizzle's `mode` option on `timestamp()` affects only the JS return type, not the Postgres column definition. The column remains `timestamp without time zone` in the database regardless of the `mode` value in `schema.ts`.

**Impact:** New file `drizzle/migrations/0037_events_wall_clock_and_all_day.sql` with one statement. `src/lib/db/schema.ts` updated to add `mode: "string"` to four columns and a new `isAllDay` boolean column on the `events` table.

---

## DECISION-004: RSVP count display on cancelled occurrence rows

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
On public and member-portal cancelled occurrence rows (`OccurrenceSignupList`), suppress the "X attendees" count and the action button entirely — render only the "Cancelled" badge and optional reason text. In the admin accordion, always show the count; admins need to know how many people were signed up before the cancellation.

**Rationale:** Showing a signup count on a row where signups are impossible is confusing to members. Admins have a legitimate need for the number (historical data; they may want to notify those members manually in v2). The difference in behavior is appropriate to the audience.

**Impact:** `OccurrenceSignupList` checks `row.isCancelled` before rendering the count `<p>` and the action button. Admin accordion header always renders its count span regardless of `isCancelled`.

---

## DECISION-003: Orphaned cancellation records surfaced in admin accordion as extra rows

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
When an admin edits the recurrence rule so that a previously cancelled date falls outside the new generated window, the cancellation record is NOT silently hidden and NOT accompanied by a warning at edit time. Instead, the admin detail page (`src/app/(dashboard)/admin/events/[id]/page.tsx`) detects orphans by comparing the `eventOccurrenceOverrides` set against the generated occurrence list and appends them to `occurrenceGroups` with a display label that includes "outside current recurrence rule." The admin can Restore (delete the record) to clean up. Sort order is chronological across generated and orphaned rows.

**Rationale:** Option (b) — warn at recurrence-rule edit time — requires changes to the event-edit form and introduces a two-step flow (edit, then decide what to do about orphans). Option (c) — leave invisible — is a data integrity risk. Option (a) is purely additive (no form changes) and keeps orphan management explicit in the same accordion where cancellations live.

**Impact:** `src/app/(dashboard)/admin/events/[id]/page.tsx` gains post-generation orphan detection logic. No new API surface required.

---

## DECISION-002: `generateOccurrences` signature unchanged; only `getNextOccurrence` gains cancellation exclusion

**Status:** Resolved
**Date:** 2026-05-18

**Decision:**
The architect's suggestion specified `generateOccurrences` should gain a `cancelledDates: Set<string>` parameter to skip cancelled dates. After reading all call-sites, this is the correct place for the exclusion on the `/events` list (next-occurrence computation) but the WRONG place for the detail-page occurrence list, where cancelled dates must APPEAR (with a badge) rather than be skipped. To avoid a confusing dual-mode parameter ("sometimes skip, sometimes don't"), the exclusion is placed only on `getNextOccurrence`, which is responsible for "what is the next bookable date." `generateOccurrences` remains a pure date generator. Callers that need the `isCancelled` flag annotate their `OccurrenceRow[]` after generation using the cancellation map fetched separately.

**Rationale:** Filtering inside `generateOccurrences` would produce inconsistent behavior depending on caller intent. The function's contract is "give me all dates in the window" — callers decide what to do with each date. `getNextOccurrence`'s contract is "give me the next actionable date" — skipping cancelled dates is correct there.

**Impact:** `src/lib/events.ts` — `getNextOccurrence` and its `findNextDayOfWeek` helper gain `cancelledDates: Set<string> = new Set()`. `generateOccurrences` is unchanged. Five `getNextOccurrence` call-sites each gain a batch cancellation fetch.

---

## DECISION-001: Cancel-occurrence table name, occurrence_date column type, and cancel API shape

**Status:** Resolved (Impact bullet about `generateOccurrences` partially superseded by [DECISION-002](#decision-002-generateoccurrences-signature-unchanged-only-getnextoccurrence-gains-cancellation-exclusion))
**Date:** 2026-05-18

**Decision:**
Three rulings for the "Cancel a Single Event Occurrence" feature (work-log: `docs/work-log/2026-05-18-cancel-event-occurrence.md`):

1. **Table name:** `event_occurrence_overrides`. This is the right name: it is additive (does not touch `events` or `eventRsvps`), is self-describing, and leaves room for future override types (e.g., time-change overrides) without a rename. Columns: `id uuid PK`, `event_id uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE`, `occurrence_date date NOT NULL`, `cancelled_at timestamp WITH TIME ZONE NOT NULL`, `cancelled_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL`, `cancellation_reason text`. Composite unique on `(event_id, occurrence_date)`.

2. **`occurrence_date` is a `date` column (no time component).** The existing `eventRsvps.occurrenceDate` is a `timestamp` (naive, no timezone — the known project bug). We do NOT use that column type for the new table. Occurrence cancellation is keyed on the calendar date of the occurrence (`YYYY-MM-DD`), not its wall-clock time. A `date` column avoids timezone ambiguity entirely: the API route segment carries `YYYY-MM-DD`, the DB stores `YYYY-MM-DD`, and the UI badge lookup is a string equality check. This is safe because every occurrence of a given event on a given calendar date is the same occurrence — there is no scenario where two occurrences of the same event share the same calendar date.

3. **Single toggle endpoint:** `POST /api/admin/events/[id]/occurrences/[date]/cancel` with body `{ cancelled: boolean, reason?: string }`. Rationale: a single endpoint is easier to guard (one auth check, one hasFeature check, one rate-limit surface), easier to test (one contract), and the body makes the intent explicit. Two separate endpoints (cancel + restore) would duplicate boilerplate and create an ambiguous "which one do I call?" question for the client. The `[date]` segment carries a `YYYY-MM-DD` string. When `cancelled: true`, the handler upserts a row into `event_occurrence_overrides`; when `cancelled: false`, it deletes it. The handler returns the updated occurrence state.

**Rationale:** All three choices minimize ambiguity at the data-model and API boundaries. The `date` column type is the most load-bearing decision: using `timestamp` here (matching the existing `eventRsvps.occurrenceDate`) would re-introduce the naive-timestamp bug and create a join surface where two `timestamp` values with different TZ assumptions must be compared for equality — a known failure mode in this codebase. The `date` column sidesteps that entirely.

**Impact:**
- New file: `drizzle/migrations/0036_event_occurrence_overrides.sql` (idempotent: `CREATE TABLE IF NOT EXISTS`, unique constraint guarded with `IF NOT EXISTS`).
- New table in `src/lib/db/schema.ts`: `eventOccurrenceOverrides`.
- New route: `src/app/api/admin/events/[id]/occurrences/[date]/cancel/route.ts`.
- ~~`src/lib/events.ts` — `generateOccurrences()` gains an optional `cancelledDates: Set<string>` parameter.~~ **Superseded by DECISION-002:** the parameter was placed on `getNextOccurrence` (and its `findNextDayOfWeek` helper) instead. `generateOccurrences` is unchanged.
- `src/types/events.ts` — `OccurrenceRow` gains `isCancelled: boolean` and `cancellationReason: string | null`.
- No new npm dependency. No new `FEATURES` key. No new role binding.

---

<!-- Decisions are appended above this line, newest first. -->
