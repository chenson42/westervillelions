# Multiple receipts per reimbursement request — Work Log

> **Slug:** `2026-12-21-reimbursement-multiple-receipts`
> **Surface:** mixed (member portal + admin ledger)
> **Permission(s):** existing (any linked member submits; ledger.record pays)
> **Estimated complexity:** medium
> **Pipeline mode:** Full

> **Reserved IDs:** migration 0118, DECISION-132, B-228

## Request (user, 2026-12-21)

> for reimbursements submission i think we should be able to attach multiple receipts.  i got 10 submissions for the holiday party because they were indepenent receipts

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-12-21 |
| 2 — Architectural review | architect | Complete | Approved with suggestions | 2026-12-21 |
| 3 — Technical design | tech-lead | Complete | Design complete; implementers named (database-admin, api-developer, ux-developer) | 2026-12-21 |
| 4 — Implementation | database-admin, then api-developer, then ux-developer | 4a schema complete; 4b API complete; 4c UI complete | — | 2026-12-21 |
| 5 — Verification | qa | Complete | PASS | 2026-12-21 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES | 2026-12-21 |

---

# Phase 1 — Functional Refinement (analyst)

**Owner:** analyst
**Status:** complete
**Date:** 2026-12-21

## VERDICT

**READY WITH NOTES.** No BLOCKING FACT. One preference question for the treasurer (partial payment, below) has a recommended default that matches today's behaviour; the Verify-First block is informational and does not gate Phase 2.

## ONE-LINE TAKE

> A member attaches up to 20 receipts to one reimbursement request with one total amount, the treasurer opens them from a list and pays once, and the ledger expense stays linked to the request, which keeps owning the receipts (nothing is copied onto the transaction).

## Summary

Today a request carries exactly one receipt (`ledger_reimbursements.receipt_storage_key`, NOT NULL), so a member with ten independent receipts files ten requests and the treasurer pays ten times. Recommended shape: a child table of receipts per request, one total amount and one description per request, member-side add/remove before submit, and a "Receipts (N)" list on the treasurer and register surfaces. The single most important finding is that **the paid ledger transaction does not hold the reimbursement's receipt today**: the pay route never writes `ledger_transactions.receipt_storage_key`, and the register, the missing-receipt check (`isReceiptMissing`) and the SQL filter all reach the receipt through `ledger_reimbursements.ledger_transaction_id`. So "how receipts reach the ledger expense" is answered by *not* copying them, and the one-key limitation on the transaction never becomes a problem.

## What I did

- Read CLAUDE.md (Expense Reimbursements; Paid reimbursements are reconcilable and correctable), the member form, member submit/upload/[id]/receipt routes, admin reimbursement [id] and receipt routes, the transaction receipt route, the register page's receipt cell, `ledger-reimbursement-link.ts`, `isReceiptMissing`, the receipt storage module, the admin `ReceiptFileInput` (resize and HEIC fallback), and the e2e specs that seed reimbursements.
- Ran the five passes (verbs, flows, permissions, gaps, adversarial).
- Confirmed two things the request did not mention: the member form has no client-side photo downscale or HEIC path (the admin form does), and the member PATCH route exists but no screen calls it.

## Recommendations (one per question asked)

| # | Question | Recommendation |
|---|----------|----------------|
| 1 | One total or an amount per receipt? | **One total per request, one description, one optional cause.** Per-receipt amounts add a line table, a sum-must-equal-total rule, per-line editing and a decision about partial pay, none of which is needed to stop the ten submissions. The ledger expense is one row with one category either way (a treasurer who wants the party split across categories already has the split route). Cost accepted: nobody checks total vs. the sum of receipts except the treasurer by eye, exactly as today. Deferred as the proposed B-228 text below. |
| 2 | How do receipts reach the ledger expense, the transaction receipt view, reconciliation and the correction route? | **They do not move.** The transaction keeps `receipt_storage_key = NULL`; the link stays the derived one (`ledger_reimbursements.ledger_transaction_id`, "reimbursement-derived" in `ledger-reimbursement-link.ts`). Do NOT copy a key onto the transaction: the transaction edit route deletes the old receipt bytes when its key is replaced or removed (DECISION-040 fix a), so a copied key would let a later edit destroy the request's receipt. Register: a paid-reimbursement row shows "View receipt" when the request has one receipt (unchanged link) and "Receipts (N)" opening the same list the treasurer page uses when it has several. Missing-receipt check/filter: unchanged, because paid-reimbursement rows are already excluded from both the predicate and the SQL; the rule "a request always has at least one receipt" keeps that exclusion honest. Reconciliation and the `/correct` route never read receipts and do not change; only test fixtures typed against the reimbursement row need updating. |
| 3 | Max receipts and size | **1 to 20 receipts per request** (observed need 10; 20 leaves headroom and bounds Postgres bytea growth). Receipt stays required (at least 1). **Per-file limit unchanged at 10 MB in the server and form copy, but the real ceiling is Vercel's 4.5 MB body cap.** Photos are fine once the member form uses the shared resize pipeline (longest edge 1600 px, JPEG, HEIC fallback). A PDF over about 4.5 MB cannot upload today and the platform answers with a non-JSON 413; the form must map that to plain words ("That file is too large to upload. Photos are shrunk automatically; for a PDF, use a smaller scan."). Each receipt is its own upload request (the existing two-step design), so N receipts never sum into one body. No aggregate byte cap in v1. |
| 4 | Add/remove while the request is editable | **Before submit (in the form): add many at once (`multiple` file input) plus "Add another receipt", remove any, uploads happen on selection with per-file status, submit disabled while any upload is in flight or failed.** After submit: no new editing screen in v1 (there is none for any field today; the member's options remain Withdraw and resubmit). But the member PATCH must be moved to the new model (it currently writes the single key and would silently diverge): `receiptStorageKeys: string[]` replaces the whole set (1 to 20, same validation as POST), status-conditioned, same transaction, bumps `updated_at`. That keeps the API honest and lets a later "Add a receipt" button ship without a new contract. |
| 5 | What the treasurer sees | `/admin/ledger/reimbursements` Receipt column: one receipt keeps today's direct "View" link; several show "Receipts (N)" opening a dialog (shadcn Dialog, `rounded-2xl` card) listing "Receipt 1 of N, filename" with each opening in a new tab through the existing receipt proxy pattern. Order = order the member attached them. The Mark Paid dialog should state the count ("10 receipts attached") so the treasurer knows what they are paying against. The list query must return a count (one aggregate, no N+1). |
| 6 | Submit email | Treasurer email and the board notice each gain one line: "Receipts: N attached" (omit the line or say "1 attached" for one; recommend always showing it). **No attachments and no direct file links in the email** (queued bodies are persisted and rendered, attachments are a 4.5 MB problem, and the existing mail deliberately links only to the review page). Amount stays the single total in the subject. Member pay/reject emails need no change (optional: "N receipts" in the paid email, not required). Still `sendBulkMemberEmail()` / `sendEmail()`, still not a durable-claim path (no `sentAt`, no unique success row), still never fails the 201. |
| 7 | Existing rows | Migration 0118: create the receipts table, backfill one row (sort order 0) per existing request from its current key, **including paid and rejected rows**. Idempotency trap: migrations replay on every deploy, so the backfill guard must be "this request has no receipt rows at all", never "this key is not present", or a replay would resurrect a receipt the member later removed. Because a request can never legitimately have zero receipts, that guard is safe. The legacy column becomes nullable (`DROP NOT NULL`, edit `schema.ts` first so `drizzle-kit push --force` agrees), is no longer read by app code, and is dropped in a later release (proposed backlog). One reader helper owns "the receipts of a request"; routes never read the legacy column. Direct-SQL e2e fixtures that insert a reimbursement with only the legacy key (`ledger-reimbursement-correct.spec.ts`, `ledger-large-payment-notice.spec.ts`) must also insert a receipt row, or the new reader returns nothing. |
| 8 | Must NOT change | See "Invariants that stay" below. |

## User Verbs

| Surface | Verb | Cadence |
|---------|------|---------|
| Signed-in member (linked `memberId`) | Picks one or several receipt files in one go, or one at a time | Per request |
| Signed-in member | Sees each file's name, size and upload status; removes one; retries a failed one | Per request |
| Signed-in member | Enters one total, a description, an optional cause; submits | Per request |
| Signed-in member | Opens any of their own receipts from My Requests (single link, or a list when several) | On demand |
| Signed-in member | Withdraws a request still awaiting the treasurer (receipts go with it) | On demand |
| Admin (`ledger.view`) | Opens a request's receipts one by one from the reimbursements page or the register | On demand |
| Admin (`ledger.record`) | Reviews all receipts against the total, then Marks Paid or rejects | Per request |
| Anonymous visitor / authenticated member without a linked member | None; unchanged (`/members/reimbursements` shows "Account Not Linked") | n/a |

## Flows

**Flow 1, submit with several receipts.** `/members/reimbursements` form, choose files (multi-select or one at a time) → each is prepared (photo shrunk, HEIC converted) and uploaded to `POST /api/members/reimbursements/upload` as it is chosen, row shows name, size, "Uploading", then "Ready" → member removes any wrong one → enters total, description, cause → Submit sends the array of opaque keys with the amount → 201, form resets, request appears in My Requests with "N receipts", treasurer and board emails queued.
- Failure: a file fails (too large, wrong type, platform 413, network) → that row shows an inline error with Retry and Remove, other receipts are kept, Submit stays disabled until every row is Ready or removed. Submit POST fails (409 duplicate, 400, 500) → every uploaded key is kept in the form so a retry does not re-upload; message is the server's plain-language error. Zero receipts → "Attach at least one receipt." More than 20 → "You can attach up to 20 receipts per request. Submit these, then start another request."

**Flow 2, treasurer reviews and pays.** `/admin/ledger/reimbursements` → opens "Receipts (N)" → checks each file against the total and description → Mark Paid (dialog shows the receipt count) → one posted expense for the total, request flips to Paid, member emailed, board emailed if over the notice threshold.
- Failure: one receipt file missing from storage → that list entry says "File not found" (the proxy already 404s with that text), the rest still open; a member edit between open and pay → existing 409 "edited after you opened it" (must now also cover a change to the receipt set, see Gaps). One receipt is not reimbursable → default is reject the whole request with a reason and the member resubmits (see Open Questions).

**Flow 3, register view of a paid request.** `/admin/ledger/[fundSlug]` expense row → "View receipt" (one) or "Receipts (N)" (several) → same list, same proxy, gated by `ledger.view`.
- Failure: link failure degrades to today's "No receipt" text; the missing-receipt filter never lists a paid-reimbursement row.

**Flow 4, member reopens their own receipts.** My Requests row → "View receipt" or "Receipts (N)" → list → file in new tab through the member proxy (ownership 404).
- Failure: another member's request id or receipt id is the same 404 as a nonexistent one.

**Flow 5, withdraw.** Existing ConfirmDialog → hard delete of the request; receipt rows cascade. Receipt bytes remain in `ledger_receipt_files` (existing accepted orphan behaviour, now up to N per request).

**Flow 6, existing request after deploy.** Anything submitted before the deploy shows exactly one receipt and behaves as before; a stale browser tab still posting the old single `receiptStorageKey` field is accepted for one release as a one-element list.

## Permissions

- **Permission(s):** no new `FEATURES` key. Member routes gate on a linked `memberId` (not on features, so the access-pending case never reaches them). Admin receipt routes stay `ledger.view`; pay and reject stay `ledger.record`.
- **Default roles:** unchanged (`ledger.view` and `ledger.record` as bound today). No role-binding migration. Never bind anything new to `treasurer`.

## Gaps the Request Didn't Address

1. **Pay-time stale guard pins the single receipt key.** The pay route's atomic UPDATE pins amount, description, receipt key and cause so a member edit between the handler's read and write cannot post unseen values. With receipts in a child table that pin vanishes silently. Requirement for Phase 3: a change to the receipt set (add, remove, replace) between the treasurer's read and the pay write must roll the pay back with the existing 409, and any receipt-set write must bump the request's `updated_at` in the same transaction so the `expectedUpdatedAt` check catches it earlier. Needs a named unit test. Mechanism is the tech-lead's (row lock, count/fingerprint pin, or both).
2. **Receipt routes are keyed by request today.** `/receipt` returns the single file. Recommend keeping `/receipt` as "the first receipt" (old links, bookmarks and e2e keep working) and adding a per-receipt route keyed by receipt id, under both the member and admin proxies. The receipt id must be checked to belong to the request id in the URL (404 otherwise) so a valid receipt id cannot be read through someone else's request path.
3. **The member form lacks the photo pipeline.** It accepts raw files and shows "max 10 MB", but the platform stops at 4.5 MB, so a large phone photo already fails with a generic message; ten receipts multiplies the exposure. Recommend extending the existing admin `ReceiptFileInput` (resize, HEIC WASM fallback, status states) with an upload-URL prop rather than copying it (two consumers of one decision). Upload sequentially (concurrency 1 to 2) so ten HEIC conversions do not exhaust phone memory. The admin input sets `capture="environment"`; the member form should not (members choose from their library).
4. **Submitted keys are never checked for existence.** POST validates only the key's shape. A typo or a key that never uploaded surfaces later as a treasurer-side 404. With N keys per request the odds rise. Recommend the submit route verify every key is present in receipt storage (needs an `exists()` on the storage interface or an equivalent cheap lookup; architect's call) and reject duplicates within the array. Low priority adversarial note: keys are not bound to the uploader; an unguessable UUID is the only protection, unchanged from today.
5. **Orphan bytes grow.** Removing a file in the form, abandoning the form, withdrawing, and a failed submit after uploading all leave bytes in Postgres with no owner. Existing accepted behaviour; recommend one backlog item for an orphan sweep (keys in `ledger_receipt_files` referenced by no reimbursement, transaction or acknowledgment) rather than solving it here. Do not delete bytes on in-form removal: the client holds a key, not a right to delete.
6. **Receipt order and labels.** No stored label. Use the attach order (`sort_order`) and show the sanitized file name from the key's last segment plus "Receipt k of N". Members cannot reorder.
7. **Duplicate-submit guard.** The 60-second same member/amount/description guard is unchanged; note it never could have caught the ten holiday submissions (different amounts), so it is not a substitute for this feature.
8. **Tests and fixtures.** Anything typed against the reimbursement row's `receiptStorageKey` (`ledger-reimbursement-correction*.test.ts`, the members and admin route tests, the two e2e specs above) changes when the column becomes nullable and unread. Phase 4 delivers the updated tests; qa does not backfill them.
9. **Brand and mobile.** File rows and the Receipts dialog follow the card and button rules (`rounded-2xl` cards, `rounded-lg` buttons, `lions-blue` focus rings, 44 px tap targets for Remove/Retry at 360 px). Removing a not-yet-submitted file needs no confirm (client-only); no native dialogs anywhere. Empty state of the file list: the existing "No file selected" line becomes "No receipts attached yet."

## Adversarial Pass

- **Redirects:** none; no `callbackUrl`-style parameter is added.
- **State-machine shortcuts:** PATCH with a receipt array on a paid or rejected request must keep returning the existing 409 (status-conditioned write); a PATCH that would leave zero receipts is 400, so a request can never be emptied after submit.
- **Enumeration:** member receipt and receipt-id routes return the same 404 for "not yours", "does not exist" and "receipt id belongs to another request"; admin routes keep the existing order (401, then 403 before any row read, then 404).
- **Input boundaries:** array length 0 or over 20, non-string entries, repeated keys, keys failing `RECEIPT_KEY_REGEX`, an array on the legacy single-key field, an enormous array body: all 400 before any database write.
- **Self-targeting:** unchanged; `isOwnReimbursementRequest` still blocks paying or rejecting your own request, and the treasurer needs a second `ledger.record` holder for their own expenses.

## Invariants that stay

- No board approval; the treasurer pays or rejects, the board reviews after the fact (DECISION-106). Large-payment notice reads the single total with the existing strictly-greater rule (DECISION-130).
- Self-action rule on pay and reject, checked before body validation, unchanged.
- Paid-reimbursement-derived rows remain locked by the unconditional `approvedAt` stamp; the `/correct` route and its tiers are untouched; the transaction does not gain a receipt.
- Receipts are served only through server-side proxies that stream bytes; no storage key, blob URL or file id reaches the browser (DECISION-020); responses stay `no-store`.
- Emails: `escapeHtml()` on every member-supplied field, deny-by-default outside production, `board@` queued as `blocked_non_production` in dev. Not a durable-claim path; adding the receipt count adds no `sentAt` and no success row, so DECISION-102/103 do not apply. If anyone proposes recording "notified" on the request, that flips it to a durable claim and must route to `sendEmailForDurableClaim()` and a Phase 2 review.
- Amount ceiling of $10,000 per request stays on the single total.

## Out of Scope (confirm with user)

- Merging the ten existing holiday-party requests into one (they stay ten requests, each with one receipt).
- Per-receipt amounts, per-receipt categories, partial payment of a request (proposed B-228 below).
- Post-submit "Add a receipt" screen for members (API supports it; no UI in v1).
- Merging a request's receipts into one downloadable PDF or ZIP.
- Orphan-blob cleanup, dropping the legacy column, receipts on non-reimbursement transactions (unchanged, still one key and the waiver flow).
- Emailing receipt files or links.

## Open Questions

1. **Preference, not blocking (treasurer).** When one receipt out of several is not reimbursable, do you reject the whole request with a reason and have the member resubmit? That is today's behaviour for any wrong amount and is the recommended default (no partial pay in v1). If you want to pay a reduced amount instead, that needs per-receipt amounts and is the deferred B-228.
2. Preference with recommended default: cap of 20 receipts per request. Say so if you want it higher or lower.
3. For tech-lead and architect (not the user): legacy column handling (recommended: nullable, unread, dropped later), pay-time pin mechanism (Gap 1), storage `exists()` (Gap 4), per-receipt route shape (Gap 2), and whether the pre-submit uploader is the existing `ReceiptFileInput` with a URL prop (recommended) or a shared helper extracted from it.

## Verify-First block (orchestrator runs; counts only; informational)

Run read-only against the production branch with `branchId` passed explicitly, and paste the four counts into the work-log under **"Production facts (orchestrator, 2026-12-21)"** directly below this section.

```sql
SELECT
  count(*) AS total_requests,
  count(*) FILTER (WHERE r.receipt_storage_key !~ '^receipts/[0-9a-f-]{36}/[a-zA-Z0-9._-]{1,150}$') AS key_bad_format,
  count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM ledger_receipt_files f WHERE f.key = r.receipt_storage_key)) AS key_without_bytes,
  (SELECT count(*) FROM (SELECT receipt_storage_key FROM ledger_reimbursements GROUP BY 1 HAVING count(*) > 1) d) AS keys_shared_by_several_requests
FROM ledger_reimbursements r;
```

Why it matters: it sizes the backfill and decides whether the receipt list needs a "file not found" state for old rows.
- All three problem counts zero: straight backfill, no special handling.
- `key_bad_format` above zero: the receipts table must not enforce the key regex in the database (the app validates on write only), and the backfill copies the value as is.
- `key_without_bytes` above zero: still backfill (never drop a row); the list shows that entry as "File not found" instead of failing the page.
- `keys_shared_by_several_requests` above zero: harmless to the design (uniqueness is per request and key); noted so nobody adds a global unique index on the key.

**Verify-first result (orchestrator, production read, 2026-12-21):** total_requests 10, key_bad_format 0, key_without_bytes 0, keys_shared_by_several_requests 0. Straight backfill, no special handling.

**Open preferences, proceeding on the analyst's defaults (user's standing instruction to adopt recommendations):** reject-and-resubmit when one receipt is not reimbursable (no partial pay); cap of 20 receipts.

## Proposed DECISION-132 text (for tech-lead to file)

Reimbursement receipts live in a per-request child table; a request carries one total amount and 1 to 20 receipts; the paid ledger transaction does not copy or reference receipt keys and stays linked through `ledger_reimbursements.ledger_transaction_id`, because the transaction edit route deletes replaced or removed receipt bytes and a copied key would make that destructive to the request. The legacy single-key column is nullable, unread, and dropped later; the backfill is guarded by "request has no receipt rows" because migrations replay every deploy.

## Proposed backlog text (tech-lead or orchestrator files)

- **B-228 (reserved):** Per-receipt amounts and partial payment of a reimbursement request (pay a reduced amount when one receipt is not reimbursable), plus a post-submit "Add a receipt" screen for members.
- **New ID needed:** Orphan receipt-bytes sweep (keys in `ledger_receipt_files` with no owner).
- **New ID needed:** Drop `ledger_reimbursements.receipt_storage_key` after one release with no reads.

## Outputs

- This section of `/Users/cshenso/git/westervillelions/docs/work-log/2026-12-21-reimbursement-multiple-receipts.md`.
- No code, schema, decisions or backlog files edited (proposals are text above).

## Open questions / handoff notes

- Phase 2 (architect): approve the child-table placement and the one-reader rule; rule on storage `exists()`; confirm `ReceiptFileInput` gains an upload-URL prop rather than being forked; confirm no durable-claim path appears.
- Phase 3 (tech-lead): author the receipts migration as 0118 (table, unique per request and key, index, guarded backfill, `DROP NOT NULL`), update `schema.ts` first; list unit tests for Gap 1 (receipt-set change between read and pay rolls back), PATCH set replacement and 409-on-processed, receipt-id-belongs-to-request 404 on both proxies, array validation (0, 21, duplicates, bad regex), stale-tab single-key acceptance, backfill replay does not resurrect a removed receipt, and a source-scan that no route reads the legacy column.
- Phase 6: I will check that a request with 10 receipts submits, shows 10 in the treasurer list and the register, pays to exactly one expense, and that an old single-receipt request still opens, at 360 px and with one failing file mid-upload.

---

# Phase 2 — Architectural Review (architect)

**Owner:** architect
**Status:** complete
**Date:** 2026-12-21

## Verdict

**Approved with suggestions.** The child-table shape, the "do not copy keys onto the transaction" ruling and the one-reader rule are sound and fit the existing layout. Eleven rulings below bind Phase 3; three of them (R6 fallback/dual-write, R7 lock-then-fingerprint, R9 shared upload pipeline) refine or depart from Phase 1's recommendations and are marked as such. No new dependency, no new `FEATURES` key, no route-group change.

## Placement

- **Schema:** `ledger_reimbursement_receipts` in `src/lib/db/schema.ts` beside `ledgerReimbursements`; migration `0118_*.sql` (**number is a placeholder**: database-admin re-derives the next free number at Phase 4 start with `ls drizzle/migrations/*.sql | sort | tail -3`).
- **Server code:** one reader module, `src/lib/ledger-reimbursement-receipts.ts` (DB-importing, server-only: list for a request, list for many requests in one query, resolve-one-owned, replace-set, fingerprint). Pure parts (key-array validation, display-name-from-key, the 20 cap) go in a client-safe sibling or into `ledger.ts` so the form and routes share one validator.
- **Routes:** per-receipt routes under the existing trees: `src/app/api/members/reimbursements/[id]/receipts/[receiptId]/route.ts` and `src/app/api/admin/ledger/reimbursements/[id]/receipts/[receiptId]/route.ts`. Existing `/receipt` routes stay.
- **Client:** shared upload pipeline in `src/lib/receipt-upload-client.ts` (client-only, no DB); new member attach list in `src/components/members/`; a Receipts dialog in `src/components/admin/ledger/` (the register and the treasurer page are both admin surfaces) and a small member-side list in `src/components/members/`.
- **Server vs client:** pages stay Server Components; `'use client'` only for the form, the receipt dialogs and the upload input (interactivity, file APIs, canvas, WASM).
- **Dependencies:** none. Shadcn `Dialog` is already present.

## Rulings

**R1. Child table.** Name `ledger_reimbursement_receipts` (prefix matches the parent). Columns: `id uuid pk default random`, `reimbursement_id uuid NOT NULL REFERENCES ledger_reimbursements(id) ON DELETE CASCADE`, `storage_key text NOT NULL`, `sort_order integer NOT NULL`, `created_at timestamp NOT NULL default now()`. **Unique index on `(reimbursement_id, storage_key)`**; it also serves the "receipts of a request" lookup because it leads with the request id, so no second index is needed. **No unique index on `storage_key` alone** (a global key unique would collide with the shared-key case the analyst flagged; production has zero shared keys today, but the rule is about not adding the constraint, not about today's data). **No FK from `storage_key` to `ledger_receipt_files`** (the local adapter in development has no such table rows, and the transaction and acknowledgment tables do not FK it either). **No key-format CHECK** in the database; `RECEIPT_KEY_REGEX` is validated at write in the app only. `sort_order` is a plain integer, ordering is `ORDER BY sort_order, id`; **no unique on `(reimbursement_id, sort_order)`** (a delete-then-insert replace under a parent lock does not need it and a deferred constraint is more machinery than it is worth). No filename column: display name is derived from the key's last segment.

**R2. Migration 0118 (idempotent).** Statements, in order: `CREATE TABLE IF NOT EXISTS`; `CREATE UNIQUE INDEX IF NOT EXISTS`; then, inside **one `DO $$ ... END $$` block guarded on `information_schema.columns` showing `ledger_reimbursements.receipt_storage_key` exists**, (a) `ALTER TABLE ... ALTER COLUMN receipt_storage_key DROP NOT NULL` and (b) the backfill `INSERT ... SELECT r.id, r.receipt_storage_key, 0 FROM ledger_reimbursements r WHERE r.receipt_storage_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ledger_reimbursement_receipts x WHERE x.reimbursement_id = r.id)`. The guard is "request has no receipt rows", never "key not present" (a replay must not resurrect a removed receipt); it is safe because a request can never legitimately hold zero receipts. The column-exists guard is **required**: the later "drop the legacy column" release would otherwise leave 0118 referencing a missing column and fail every subsequent deploy replay (CLAUDE.md migration rule 2). The follow-up backlog item must say it keeps this guard. The backfill includes paid and rejected rows. Production facts (10 rows, 0 bad keys, 0 missing bytes, 0 shared) mean no special handling; the missing-bytes "File not found" state is still required in the list UI because storage can lose a file after the fact.

**R3. Legacy column and `schema.ts`.** Edit `schema.ts` first: `receiptStorageKey: text("receipt_storage_key")` (drop `.notNull()`), with a `@deprecated` comment pointing at DECISION-132 and the drop item. `drizzle-kit push --force` runs after the migration and will agree (nullable on both sides). `$inferSelect` now types it `string | null`, so tsc will flag every reader, which is the intended inventory. Add a source-scan test (precedent: `fund-name-literal-scan.test.ts`) that fails if any file outside the one reader module and the migration mentions `receipt_storage_key`/`receiptStorageKey` on a reimbursement query; the tests and fixtures typed against it are updated in Phase 4.

**R4. Storage interface: add a batch existence check, not a per-key `exists()`, and never use `read()` for it.** `read()` on the database adapter loads the whole bytea (up to 10 MB each, up to 20 keys), so using it as an existence probe is wrong. Add `existingKeys(keys: string[]): Promise<Set<string>>` to `ReceiptStorage`; database adapter is one `SELECT key FROM ledger_receipt_files WHERE key = ANY(...)` (key column only, never bytes), local adapter `fs` existence per key. Only two adapters exist (`database.ts`, `local.ts`), plus whatever test doubles implement the interface (`receipt-storage.test.ts`), so the blast radius is small. The submit and PATCH routes call it once and answer 400 naming "one of the receipts did not finish uploading, remove it and attach it again". Be explicit that this is a typo/never-uploaded guard, not a security boundary: keys are still not bound to the uploader and an unguessable UUID remains the only protection, unchanged from today. Reject in-array duplicates (400) before the DB; the unique index is the backstop.

**R5. Per-receipt byte routes and the ownership 404.** Add `.../reimbursements/[id]/receipts/[receiptId]` under both trees; keep `/receipt` as "the first receipt" through the same reader (old links, e2e). **Ownership and belonging are one query, not two checks**: member side resolves `receipt JOIN reimbursement WHERE receipt.id = $receiptId AND receipt.reimbursement_id = $id AND reimbursement.submitted_by_member_id = $memberId`; no row means one identical 404 for "not yours", "nonexistent request", "nonexistent receipt", "receipt of another request" and "malformed id". Validate both ids as UUIDs before querying (a non-UUID reaching a uuid column is a 500, which would distinguish the cases). Order stays 401, 403 (member link / `ledger.view`) before any row read, then 404. File missing from storage stays the distinct 404 text "Receipt file not found" only after ownership passed. List DTOs carry `{ id, displayName, sortOrder }` per receipt, **never the key** (DECISION-020); counts come from one aggregate or one `inArray` fetch for all rows on the page, no N+1. Duplication rule: the stream-the-bytes `Response` with `no-store` is already pasted in four routes (admin reimbursement receipt, member receipt, transaction receipt, acknowledgment letter); adding two more makes six. Phase 4 adds one `receiptResponse(stored)` helper in `src/lib/receipt-storage/index.ts` and the two new routes use it; migrating the four existing copies is in scope for Phase 4 only for the two reimbursement routes, the other two go on the proposed backlog line below.

**R6. One reader, one-release compatibility.** All reads of "the receipts of a request" go through the reader module. For one release the reader **falls back to the legacy key as a synthetic single receipt (id null, order 0) when a request has zero receipt rows**, and the member POST/PATCH **dual-write the first key into the legacy column**. Reasons: the migration runs at build time while the previous code still serves traffic, so an old-code insert between the migration and cutover has a legacy key and no receipt rows (the replay-backfill only catches it at the next deploy); and a code rollback must still find a receipt on the old column. Synthetic entries are served only by the `/receipt` (first receipt) route; the per-receipt route 404s for them. Both the fallback and the dual-write live in the reader/writer module so deleting them with the column drop is one file. This departs from Phase 1's "no longer read by app code" (read-only through the single helper, so the scan test in R3 still holds) and is the cheapest honest answer to a window that exists. The old single `receiptStorageKey` request field is accepted by POST and PATCH for one release as a one-element array; if both fields are present, the array wins; an array on the legacy field name is 400. Responses already strip keys, so the compatibility is request-side only. Log the removal in the proposed drop item.

**R7. Pay-time concurrency pin (replaces the receipt-key pin).** The current pin is inside a single UPDATE `WHERE`; a child-table set cannot be pinned reliably by a sub-select in that statement (re-evaluation after a blocked row lock is not something to depend on) and the existing header forbids timestamp pins (microsecond precision trap). Ruling, inside the existing pay transaction: (1) `SELECT ... FROM ledger_reimbursements WHERE id = $id FOR UPDATE` first; (2) then, as a **separate later statement** (fresh READ COMMITTED snapshot, so it sees any committed writer), read the receipt-set fingerprint, an ordered list of receipt ids (and the count); (3) compare to the fingerprint the handler took at its original read, and throw `ReimbursementConflictError` on difference; (4) the existing UPDATE keeps its amount, description, cause and status pins and loses only the key pin. Every receipt-set writer (member PATCH replace, any future add) **locks the parent row first (`FOR UPDATE`), then changes children, then bumps `updated_at`, all in one transaction**, so lock order is always parent then children and there is no deadlock; this also makes the `expectedUpdatedAt` check (which uses the earlier read) catch most races before the transaction. Member POST creates parent and children in one transaction, and the emails stay outside it. Phase 3 names the unit tests (set changed between read and pay rolls back with 409; replace bumps `updated_at`; replace on a paid request is 409 and writes nothing).

**R8. No receipt on the ledger transaction (confirmed).** The paid transaction keeps `receipt_storage_key = NULL`; links stay derived through `ledger_reimbursements.ledger_transaction_id`. The register cell and the missing-receipt exclusion keep working unchanged. This is the point of DECISION-132 and is why the transaction edit route's delete-on-replace cannot destroy a request's receipt. The register cell needs the receipt count/list for paid-reimbursement rows through the same reader (batch form, per page).

**R9. Member upload UI: extract the pipeline, do not just add a URL prop (departs from Phase 1's recommendation).** `ReceiptFileInput` is single-file with its own status and takes `e.target.files?.[0]`. The member form needs a multi-file queue with a row per file (name, size, status, Retry, Remove), sequential upload, no `capture`. A URL prop alone does not give that, and forking the component would copy the HEIC/resize/magic decisions (two consumers of one decision). Ruling: extract the prepare-and-upload steps (isImage/isHeic detection, native decode fallback to WASM via `heic-decode`, resize via `image-resize`, the `fetch` of the multipart upload and the 413/non-JSON error mapping) into `src/lib/receipt-upload-client.ts`, a client-only module with `prepareReceiptFile(file)` and `uploadReceipt(uploadUrl, file)`. `ReceiptFileInput` becomes a thin consumer that gains a **required** `uploadUrl` prop (no default, so a consumer cannot silently post to the admin route) and an explicit `capture` prop; its one current consumer (`transaction-form.tsx`) passes the admin URL and `environment`. The member form gets a new `'use client'` component in `src/components/members/` (the file queue) that uses the same module. Do not import anything from `components/admin/` into `components/members/`. The server/client boundary stays: server page renders the form; the member routes remain the only upload target for members.

**R10. Email.** Add "Receipts: N attached" lines to the treasurer and board emails as the analyst proposed; no attachments, no direct links. **Confirmed not a durable-claim path**: no `sentAt`, no partial-unique success row, no history row recording a send; the emails remain best-effort inside their own try blocks after the commit and never fail the 201. DECISION-102/103 do not apply, and the Phase 2 durable-claim exception does not trigger. If Phase 3 ever adds a "notified" marker on the request, that flips it and returns here.

**R11. Invariants honoured.** No board approval (DECISION-106), self-action rule unchanged, large-payment notice reads the single total (DECISION-130), `approvedAt` guards untouched, `/correct` untouched, responses `no-store`, no keys to the browser, `escapeHtml` on member text, no native dialogs (the Receipts dialog is shadcn `Dialog`; in-form removal needs no confirm), cards `rounded-2xl`, buttons `rounded-lg`. No new `FEATURES` key and no role-binding migration. The proxy's derived admin protection is unaffected (no new admin page, only API routes under the existing prefix, each with its own `auth()` + `hasFeature(LEDGER_VIEW)`).

## Invariants Touched

- Migrations replay on every deploy: R2 guard and column-exists wrapper.
- Schema is the source of truth: R3, `schema.ts` edited first.
- Receipt serving proxies, no key to the browser (DECISION-020): R5.
- Outbound email deny-by-default and durable-claim rules: R10, not triggered.
- Duplication rule: R5 (bytes-response helper) and R9 (upload pipeline).
- Pay-route atomic guard (DECISION-106 era): R7 changes the mechanism for one pinned field only.
- No CLAUDE.md edit needed beyond the "Expense Reimbursements" bullet, which Phase 6 or release time should update (multiple receipts, child table, no transaction copy).

## Notes for Phase 3

- Name the unit tests listed in R7 and the Phase 1 hand-off list, plus: backfill replay does not resurrect a removed receipt (parse the migration text and assert the guard clause, since there is no DB in unit tests), the scan test in R3, `existingKeys` on both adapters (key-only select), UUID-validation-before-query on both new routes, and compat acceptance of the legacy single field.
- E2E fixtures that insert a reimbursement by SQL (`ledger-reimbursement-correct.spec.ts`, `ledger-large-payment-notice.spec.ts`) insert a receipt row too (the R6 fallback hides the omission, so the scan/test must not rely on it).
- Phase 4 split is specialist: database-admin (schema, 0118), api-developer (reader, routes, storage `existingKeys`), ux-developer (upload module, member queue, Receipts dialog, register cell). Not a full-stack job.
- Reserved IDs stand: DECISION-132, B-228, migration 0118 (tentative).

## Proposed DECISION-132 additions (tech-lead files; I did not edit decisions.md)

Append to the Phase 1 proposed text: (a) table shape, unique per `(request, key)`, no global key uniqueness, no FK to the byte store, no key CHECK, `sort_order` plus id ordering; (b) legacy column nullable, read only through the single reader with a one-release zero-rows fallback and first-key dual-write, dropped later, with 0118 wrapped in a column-exists guard so the drop does not break replays; (c) pay-time concurrency is parent lock then fingerprint compare in a later statement, all receipt-set writers lock the parent first; (d) storage interface gains `existingKeys()` (key-only, batch), never `read()` as a probe; (e) `receipt-upload-client.ts` is the single home of the client prepare/upload decision.

## Proposed backlog text (orchestrator or tech-lead files)

- **New ID:** Drop `ledger_reimbursements.receipt_storage_key` plus the reader's zero-rows fallback and the dual-write after one release with no reads; keep 0118's column-exists guard.
- **New ID:** Migrate the transaction-receipt and acknowledgment-letter routes to the shared `receiptResponse()` helper (duplication finding, two remaining copies).
- Phase 1's orphan-bytes sweep item stands (keys in `ledger_receipt_files` referenced by no reimbursement, receipt row, transaction or acknowledgment; now must also read the new table).

## Outputs

- This section of `/Users/cshenso/git/westervillelions/docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` and its status row.
- No code, schema, `docs/decisions.md` or `docs/backlog.md` edits.

---

# Phase 3 — Technical Design (tech-lead)

**Owner:** tech-lead
**Status:** complete
**Date:** 2026-12-21
**Migration number:** `ls drizzle/migrations | sort | tail -3` on 2026-12-21 shows `0115`, `0116`, `0117`; `0118` is free and reserved. The implementer re-derives it at Phase 4 start (item 4 of Concurrent Pipelines) and names the file `NNNN_ledger_reimbursement_receipts.sql`; no test below depends on the number.

## Rulings that differ from Phase 1/2 (read first)

None changes a Phase 1 or Phase 2 verdict. These are the places where this design refines, tightens or departs from what the earlier phases wrote, so an implementer who reads only those phases is not surprised.

- **D1. The fingerprint is read BEFORE the row, not after (refines R7).** R7 says the handler takes the fingerprint "at its original read" and the transaction re-reads it after the lock. If the handler reads the row first and the fingerprint second, a writer that commits between the two reads is invisible to both checks: the row read still shows the old `updated_at` (matching what the treasurer saw) while the fingerprint read already shows the new set, so the pay would post against receipts the treasurer never saw. Order fixed: **fingerprint first, then the row.** Then any writer whose change the fingerprint already contains is also in the later row read (its `updated_at` bump commits atomically with the set), and the existing `expectedUpdatedAt` check 409s; a writer that commits after both reads is caught by the lock-then-fingerprint compare in the transaction. A unit test pins the call order.
- **D2. The list DTO carries `available: boolean` (implements R4's note and Phase 1 Flow 2).** R4 says the "File not found" state is still required in the list UI; Phase 1 said "that list entry says File not found". A list cannot know that without asking storage. The reader's list functions make **one** `existingKeys()` call per list call over all keys just read, and mark a ref `available: false` when its key is absent. **Fail-open:** if the check throws, every ref is `available: true` (a storage hiccup must never hide a receipt; the proxy still 404s with its own text). The member list and the admin list/dialog/register cell all branch on it through the carrier.
- **D3. The foreign key gets an explicit short name (not in Phase 2).** Drizzle derives `{table}_{column}_{reftable}_{refcolumn}_fk`, which for this table is 74 characters; Postgres truncates at 63 and `drizzle-kit push` then re-proposes the constraint on every run (this is B-165's class of noise). `schema.ts` declares `foreignKey({ ..., name: "ledger_reimb_receipts_reimbursement_fk" })` (precedent: `ledger_categories_mirror_fk`, `ledger_txn_swept_from_fk`) and the migration creates the constraint with exactly that name in a `pg_constraint`-guarded block.
- **D4. The reimbursement row TYPE loses the legacy key (tightens R3).** R3's scan test catches the property-access form; tsc catches every other reader only if the type no longer carries the field. `ledger-queries.ts` exports `ReimbursementRow = Omit<LedgerReimbursement, "receiptStorageKey">` and builds its three whole-row queries (`getReimbursement`, `listReimbursementsForMember`, plus the two explicit select lists) from one `reimbursementColumns` constant that omits the column. `ReimbursementWithMember` and `ReimbursementAdminRow` build on `ReimbursementRow`. A key never reaches a Server Component prop, a route handler or a JSON response by accident, and removing it later (the drop item) is a no-op for the type.
- **D5. The dual-write and the parent insert live in the writer module, not in the routes (tightens R6).** R6 says the compatibility lives "in the reader/writer module so deleting it is one file". If the POST route inserted the parent with `receiptStorageKey: keys[0]` itself, deleting the compat would mean editing two routes. So `createReimbursementWithReceipts()` (parent + children + legacy first key, one transaction) and `replaceReimbursementReceipts()` own every write of the legacy column, and the single-field request compat lives in one pure parser, `reimbursement-receipt-input.ts`. The routes name neither the column nor the compat except to read the request's legacy field through that parser.
- **D6. The member-side list is a native `<details>` in the Server Component page, not a dialog (narrows Phase 1's "list").** One receipt renders today's "View receipt" link; several render a `<details>` "Receipts (N)" whose body is the list. It needs no client component, no focus trap and no new file. The admin side (a table cell and the register) uses a Radix dialog (`@radix-ui/react-dialog`, as `pay-reimbursement-dialog.tsx` does; there is no `ui/dialog.tsx`, Phase 2's "shadcn Dialog" means that primitive).
- **D7. A member PATCH that does not touch receipts stays the plain status-conditioned UPDATE.** Only a PATCH carrying `receiptStorageKeys` (or the legacy field) uses the lock transaction, and then it carries the amount/description/cause changes in the same transaction so the write is all-or-nothing.
- **D8. Three modules, not one, for the receipt helpers (bundler boundary).** `RECEIPT_KEY_REGEX` lives in `receipt-storage/index.ts`, which lazily `require`s the database adapter; importing it from a module a Client Component also imports would risk pulling `@/lib/db` into the browser bundle. So: a client-safe carrier with no storage import (`reimbursement-receipts.ts`), a server-only pure parser that may import the regex (`reimbursement-receipt-input.ts`), and the DB reader/writer (`ledger-reimbursement-receipts.ts`).
- **D9. Honest size copy, absorbed (not in Phase 1).** The platform stops a request body at about 4.5 MB while the server and the old copy say 10 MB. The member hint reads "PDF, JPEG, PNG or HEIC. Photos are shrunk automatically; a PDF must be under 4 MB." and `receipt-upload-client.ts` maps the platform's non-JSON 413 to plain words. The server limit stays 10 MB (unchanged). The admin `ReceiptFileInput` hint gets the same sentence in the same edit (a one-line copy change inside a file this work already edits, under the 30-line absorb rule).
- **D10. `created_at` on the child table is `timestamptz`** (R1 wrote `timestamp`): newer tables use it (`ledger_receipt_files`), and nothing compares it.
- **D11. The paid and rejected member emails are unchanged** (Phase 1 made the paid-email count optional; not built).
- **D12. Gap 8's test list is partly a false positive.** `ledger-reimbursement-correction-queries.test.ts:472` and `ledger-reimbursement-correction.test.ts:106` mention `receiptStorageKey`, but as a field of `ledger_transactions` (a dangerous key the correct route refuses), not of the reimbursement row. They do not change. The tests that DO change are `src/app/api/members/reimbursements/route.test.ts` (its `db` mock has no `transaction`), `src/app/api/members/reimbursements/[id]/route.test.ts`, `src/app/api/admin/ledger/reimbursements/[id]/route.test.ts` (the `reimbRow` fixture and the transaction mock), and the two e2e specs below.
- **D13. User's standing defaults adopted:** no partial payment (reject and resubmit); cap **20** receipts per request.

## Summary

A reimbursement request now carries one total, one description, one optional cause and **1 to 20 receipts** held in a child table, `ledger_reimbursement_receipts` (DECISION-132). The member form becomes a multi-file queue (choose many at once or add one at a time; each is shrunk or converted in the browser, uploaded on selection, one at a time, with its own status, Retry and Remove) that submits an array of opaque keys; the server verifies every key exists in receipt storage before writing the request and its receipts in one transaction. The treasurer sees "Receipts (N)" (or today's single link), pays once, and the pay is guarded against a receipt-set change by locking the request row and comparing a receipt fingerprint. The paid ledger expense still carries **no** receipt key: it stays linked to the request, which keeps owning its receipts. For one release the legacy single-key column is kept in step (first key) and read as a one-receipt fallback so a rolling deploy and a rollback both work. Pre-existing requests are backfilled to one receipt each (production: 10 rows, all clean).

## Permissions

- **No new `FEATURES` key, no role-binding migration.** Member routes gate on a linked `session.user.memberId` (as today); admin read routes `ledger.view`; pay and reject `ledger.record`; nothing is bound to `treasurer`.
- Every new route calls `auth()` and its gate in its own body (the proxy is only the outer gate).

## Data Model

New table in `src/lib/db/schema.ts` beside `ledgerReimbursements` (edit `schema.ts` first):

| Column | Type | Notes |
|--------|------|-------|
| `id` | uuid PK default random | |
| `reimbursement_id` | uuid NOT NULL | FK to `ledger_reimbursements(id)` ON DELETE CASCADE, constraint name `ledger_reimb_receipts_reimbursement_fk` (D3) |
| `storage_key` | text NOT NULL | opaque `receipts/<uuid>/<name>`; **no** CHECK, **no** FK to `ledger_receipt_files`, **no** global unique (R1) |
| `sort_order` | integer NOT NULL | attach order; read `ORDER BY sort_order, id`; no unique on it |
| `created_at` | timestamptz NOT NULL default now() | D10 |

Indexes: `uniqueIndex("ux_ledger_reimb_receipts_reimb_key").on(reimbursementId, storageKey)` (also serves the by-request lookup). Exports: `ledgerReimbursementReceipts`, `LedgerReimbursementReceipt`.

`ledgerReimbursements.receiptStorageKey` becomes `text("receipt_storage_key")` (no `.notNull()`), with a `@deprecated` comment citing DECISION-132 and the drop item (B-229).

### Migration `NNNN_ledger_reimbursement_receipts.sql` (0118 unless the number is taken; idempotent, replays on every deploy)

1. `CREATE TABLE IF NOT EXISTS ledger_reimbursement_receipts (...)` (columns above, no inline FK).
2. A `DO $$` block adds the FK `ledger_reimb_receipts_reimbursement_fk` only `IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '...')` (the 0117 pattern).
3. `CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_reimb_receipts_reimb_key ON ledger_reimbursement_receipts (reimbursement_id, storage_key);`
4. **One `DO $$ ... END $$` block guarded by `IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'ledger_reimbursements' AND column_name = 'receipt_storage_key')`** containing (a) `ALTER TABLE ledger_reimbursements ALTER COLUMN receipt_storage_key DROP NOT NULL;` and (b) the backfill:
   `INSERT INTO ledger_reimbursement_receipts (reimbursement_id, storage_key, sort_order) SELECT r.id, r.receipt_storage_key, 0 FROM ledger_reimbursements r WHERE r.receipt_storage_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ledger_reimbursement_receipts x WHERE x.reimbursement_id = r.id) ON CONFLICT DO NOTHING;`
   The `NOT EXISTS` filters **only on `reimbursement_id`** ("this request has no receipt rows at all"), never on the key, so a replay cannot resurrect a receipt the member later removed. The column-exists guard is mandatory so the later drop release (B-229) does not leave this file referencing a missing column on every deploy replay (plpgsql plans lazily, so a skipped branch is never parsed against the missing column). Includes paid and rejected rows.
5. A header comment names the work-log, DECISION-132, and says the backfill guard and column guard must not be loosened.

**Rolling-deploy note.** The migration runs in the build while the previous code still serves traffic; an old-code insert between the migration and the cutover has a legacy key and no receipt rows. The reader's zero-rows fallback (below) shows it; the next deploy's replay backfills it.

## Carrier and module layout

| Module | Imports | Exports |
|--------|---------|---------|
| `src/lib/reimbursement-receipts.ts` (**carrier**, client-safe, no db or storage import) | nothing but types | `MAX_RECEIPTS_PER_REQUEST = 20`; `ReceiptRef = { id: string \| null; displayName: string; sortOrder: number; available: boolean }` (`id` is `null` only for the synthetic legacy fallback, which only ever appears alone); `ReceiptCellKind = "none" \| "single" \| "multiple"` and `receiptCellKind(refs)`; `receiptDisplayName(key)`; `receiptLabel(index, total, ref)` ("Receipt 2 of 10, lunch.jpg"); `receiptCountLabel(n)` ("1 receipt attached" / "10 receipts attached"); `receiptsEmailLine(n)` ("Receipts: 3 attached"); `receiptHref(base, refs, index)`; request/response types below |
| `src/lib/reimbursement-receipt-input.ts` (pure, server-side) | `RECEIPT_KEY_REGEX`, carrier | `parseReceiptKeysInput(body, { required })` |
| `src/lib/ledger-reimbursement-receipts.ts` (DB, server-only, the only module that touches the child table or the legacy column) | db, schema, `getReceiptStorage` | the reader/writer functions below |

Request/response types exported by the carrier (the UI imports them, so a widened or removed member breaks `tsc`):

- `SubmitReimbursementRequest = { amountCents: number; description: string; receiptStorageKeys: string[]; beneficiaryCause?: string }`
- `SubmitReimbursementResponse = { id: string; receiptCount: number }`
- `PatchReimbursementRequest = { amountCents?: number; description?: string; beneficiaryCause?: string | null; receiptStorageKeys?: string[] }`
- `WithReceipts<T> = T & { receipts: ReceiptRef[]; receiptCount: number }`

`receiptHref(base, refs, index)`: one ref returns `${base}/receipt` (works for the synthetic fallback); several return `${base}/receipts/${refs[index].id}`. `base` is `/api/members/reimbursements/<id>` or `/api/admin/ledger/reimbursements/<id>`. The browser never receives a key.

### `parseReceiptKeysInput(body, { required })` rules, in order

1. `receiptStorageKeys !== undefined`: must be an array (else 400 "receiptStorageKeys must be a list"). **Length first** (an enormous array is rejected before any element is looked at): 0 gives "Attach at least one receipt."; more than 20 gives "You can attach up to 20 receipts per request. Submit these, then start another request." Each element must be a string matching `RECEIPT_KEY_REGEX` (else "A receipt reference is invalid. Remove it and attach the file again."). Duplicates give "The same receipt was attached twice. Remove one." If valid, the array wins and a legacy field alongside it is ignored (even if malformed).
2. else `receiptStorageKey !== undefined` (**compat, one release**): must be a string matching the regex; an array or any other type is 400 "receiptStorageKey must be a single key; use receiptStorageKeys for several"; result is a one-element list.
3. else `required` gives "Attach at least one receipt." (400); not required returns `{ ok: true, keys: null }` (PATCH leaves receipts alone).

## Reader/writer module `ledger-reimbursement-receipts.ts`

Types: `Reader = Pick<typeof db, "select">` (db or tx); `Tx` is the transaction handle type.

- `listReceiptsForRequest(exec, id): Promise<ReceiptRef[]>` and `listReceiptsForRequests(exec, ids): Promise<Map<string, ReceiptRef[]>>`. One select over `ledger_reimbursement_receipts WHERE reimbursement_id IN (...) ORDER BY sort_order, id` (no N+1); requests with zero rows get the **synthetic fallback** from one more select of the legacy column over only those ids (`{ id: null, displayName: receiptDisplayName(legacyKey), sortOrder: 0 }`; omitted when the legacy value is null). Then one `getReceiptStorage().existingKeys()` over every key read (D2, fail-open). Keys are stripped before return.
- `resolveReceiptForMember(exec, { reimbursementId, receiptId, memberId }): Promise<{ key: string } | null>`: returns `null` without querying unless both ids pass `isUuid`; then **one** query: receipt JOIN reimbursement `WHERE receipt.id = $receiptId AND receipt.reimbursement_id = $reimbursementId AND reimbursement.submitted_by_member_id = $memberId` (R5). No row is the single 404 for not yours, nonexistent request, nonexistent receipt, receipt of another request and malformed id.
- `resolveReceiptForAdmin(exec, { reimbursementId, receiptId })`: the same without the member predicate (belonging to the request is still in the query).
- `resolveFirstReceipt(exec, { reimbursementId, memberId? }): Promise<{ key: string } | null>`: first by `sort_order, id`; falls back to the legacy column when the request has no rows; the member predicate applies when `memberId` is given; UUID-checked. Serves both `/receipt` routes.
- `getReceiptFingerprint(exec, id): Promise<string>`: the ordered receipt ids joined with `,` (so a replace, add, remove or reorder all change it); for a request with zero rows and a legacy key, `legacy:<key>`; never reads bytes.
- `lockReimbursementRow(tx, id)`: `select({ id, status }).from(ledgerReimbursements).where(eq(id)).for("update")` (precedent `ledger-fund-move-ack.ts`); returns the row or `null`. The one home of the **lock order: request row first, then children** for every receipt-set writer and for pay.
- `createReimbursementWithReceipts(database, values, keys): Promise<{ id: string }>`: one `db.transaction`: insert the parent (values from the route, `status: "submitted"`, **`receiptStorageKey: keys[0]`** dual-write), insert children `sortOrder = index`. Emails stay outside.
- `replaceReimbursementReceipts(database, { id, keys, parentSet }): Promise<{ ok: true } | { ok: false; reason: "not_found" | "not_submitted" }>`: one transaction: `lockReimbursementRow`; none gives `not_found`; status other than `submitted` gives `not_submitted` and **writes nothing**; delete children; insert children; update the parent with `{ ...parentSet, receiptStorageKey: keys[0], updatedAt: new Date() }` (bumps `updated_at` in the same transaction so `expectedUpdatedAt` catches the change early).

Removal of the compat (B-229) deletes the synthetic fallback, the `receiptStorageKey: keys[0]` lines, the legacy branch of the parser and `legacy:` in the fingerprint; nothing else.

## API contract

All JSON, all `Cache-Control: no-store` where they stream bytes. Error order for every route keeps today's order (401, then 403, then body or id validation, then 404/409), except the admin PATCH, which keeps its documented order.

### Member routes (gate: linked `memberId`)

- **`POST /api/members/reimbursements/upload`**: unchanged (one `file` per request, magic bytes, 10 MB, returns `{ key }`). The extraction below does not touch it.
- **`POST /api/members/reimbursements`**: body `SubmitReimbursementRequest` (the legacy single `receiptStorageKey` is accepted for one release as a one-element list). Order: 401, 403, amount (unchanged), description (unchanged), `parseReceiptKeysInput(body, { required: true })` (400), **`existingKeys()` over the submitted keys, any missing gives 400 "One of your receipts did not finish uploading. Remove it and attach the file again."** (this is a typo and never-uploaded guard, not a security boundary: keys are not bound to the uploader, an unguessable UUID stays the only protection), optional cause, the 60-second duplicate guard (unchanged, 409), then `createReimbursementWithReceipts`. Emails after the commit (below). Response **201 `SubmitReimbursementResponse`**. Nothing is written when any validation fails.
- **`GET /api/members/reimbursements`**: `{ reimbursements: WithReceipts<ReimbursementRow>[] }` newest first; `receipts` from one `listReceiptsForRequests` over the page's ids. No key anywhere.
- **`GET /api/members/reimbursements/[id]`**: `{ reimbursement: WithReceipts<ReimbursementRow> }`; same ownership 404.
- **`PATCH /api/members/reimbursements/[id]`**: body `PatchReimbursementRequest` (legacy single field accepted for one release). Order unchanged (401, 403, owned 404, status 409), then body validation including `parseReceiptKeysInput(body, { required: false })` and, when keys are present, `existingKeys()`. **With keys**: `replaceReimbursementReceipts` with the other validated fields as `parentSet` (D7); `not_submitted` and `not_found` map to the existing 409 and 404. **Without keys**: today's status-conditioned UPDATE. A PATCH that would leave zero receipts is 400 (the parser). Response 200 `{ id }`. No screen calls this yet; the contract is what a later "Add a receipt" button uses (B-228).
- **`DELETE /api/members/reimbursements/[id]`**: unchanged; children cascade; bytes stay (accepted orphans, B-230). Update the comment, not the code.
- **`GET /api/members/reimbursements/[id]/receipt`** (kept, "the first receipt"): `resolveFirstReceipt` with the member predicate; no row gives 404 `Not found`; file missing from storage gives 404 `Receipt file not found`; else `receiptResponse(stored)`.
- **`GET /api/members/reimbursements/[id]/receipts/[receiptId]`** (new): `resolveReceiptForMember`; same two 404s; the synthetic fallback has no id so it is only reachable through `/receipt`.

### Admin routes

- **`GET /api/admin/ledger/reimbursements`** (`ledger.view`): rows gain `receipts` and `receiptCount` (`ReimbursementAdminRow` becomes `WithReceipts<...>`), attached by `listReimbursementsForAdmin` with one batch read per page.
- **`GET /api/admin/ledger/reimbursements/[id]`** (`ledger.view`): `{ reimbursement: WithReceipts<ReimbursementWithMember> }`.
- **`GET /api/admin/ledger/reimbursements/[id]/receipt`** (kept): 401, 403, `resolveFirstReceipt` (404 `Reimbursement not found` when no row, as today; `Receipt file not found` when storage lacks it), `receiptResponse`.
- **`GET /api/admin/ledger/reimbursements/[id]/receipts/[receiptId]`** (new, `ledger.view`): 401, 403 **before any row read**, then `resolveReceiptForAdmin` (one 404 for malformed id, unknown id, or a receipt that belongs to another request), file-missing 404, `receiptResponse`.
- **`PATCH /api/admin/ledger/reimbursements/[id]`**: `reject` unchanged. `pay` body unchanged; new internal sequence below. Response unchanged `{ id, ledgerTransactionId, boardNotice }`. Same 409 message `STALE_MESSAGE` for a receipt-set change.
- **Register page** (`/admin/ledger/[fundSlug]`): after `mapPaidReimbursementIdsByTransaction`, one `listReceiptsForRequests(db, [...ids])`; failure degrades to "No receipt" as today.

### `receiptResponse(stored)` (R5)

`export function receiptResponse(stored: { bytes: Buffer; contentType: string }): Response` in `src/lib/receipt-storage/index.ts`: `new Response(receiptBytesToBodyInit(stored.bytes), { status: 200, headers })` with exactly the four headers all four existing copies already send (`Content-Type`, `Content-Disposition: inline`, `Content-Length`, `Cache-Control: no-store, no-cache, must-revalidate`; verified identical in the admin and member reimbursement routes, the transaction receipt route and the acknowledgment letter route). Phase 4 migrates the two reimbursement `/receipt` routes and the two new routes. The transaction and acknowledgment copies stay and go on the backlog (B-231); a scan test holds an allowlist of exactly those two so the count cannot grow.

### `existingKeys()` (R4)

Add `existingKeys(keys: readonly string[]): Promise<Set<string>>` to the `ReceiptStorage` interface. `DatabaseReceiptStorage`: empty input returns an empty set without a query; otherwise `select({ key: ledgerReceiptFiles.key }).from(...).where(inArray(ledgerReceiptFiles.key, keys))` (key column only, **never bytes**, never `read()`). `LocalReceiptStorage`: `fs.existsSync(this.resolve(key))` per key (reusing the traversal-safe `resolve`). Test doubles that implement the interface get the method (compile errors will list them).

## Pay-time concurrency (R7, as refined by D1)

Inside `PATCH ... action: "pay"`, after the `LEDGER_RECORD` gate and before the row read:

1. `const fingerprintAtRead = await getReceiptFingerprint(db, id)` (only for `pay`; reject does not need it).
2. `const reimb = await getReimbursementWithMember(id)` and every existing check, unchanged (status, self-action, stale `expectedAmountCents`/`expectedUpdatedAt`).
3. Inside `db.transaction`: **(a)** `lockReimbursementRow(tx, id)`; `null` throws `ReimbursementConflictError`. **(b)** a **separate later statement** `getReceiptFingerprint(tx, id)` (a fresh read-committed snapshot sees any committed writer); different from `fingerprintAtRead` throws `ReimbursementConflictError` (409, nothing inserted). **(c)** insert the `ledger_transactions` row (unchanged; still no receipt key). **(d)** the existing pinned `UPDATE ... WHERE id AND status IN (...) AND amount AND description AND cause` **minus the receipt-key pin** (zero rows throws the same error and rolls the insert back).
4. Every receipt-set writer takes the parent lock first (`lockReimbursementRow` inside `replaceReimbursementReceipts`; POST creates a brand-new row nobody can race). Lock order is always request row, then children; pay's insert of the transaction row happens after both, so there is no cycle. A concurrent Withdraw (`DELETE ... WHERE status = 'submitted'`) blocks on the same row lock and then matches zero rows (409); a concurrent reject likewise.

## Emails (R10)

- Treasurer email (`sendBulkMemberEmail`) and board notice (`sendEmail`) each gain `<li><strong>Receipts:</strong> N attached</li>` after the amount line, `N` = `keys.length`, always shown (one receipt reads "1 attached"). **No attachments, no file links.** `escapeHtml` is unaffected (N is a number from our own array length). Subjects unchanged.
- Still best-effort in their own `try` blocks after the commit, still never fail the 201, still **not a durable-claim path** (no `sentAt`, no unique success row, no history row; DECISION-102/103 do not apply, no Phase 2 exception triggered). If anyone adds a "notified" marker, that flips it and returns to Phase 2.
- Paid and rejected member emails: unchanged (D11).

## Client modules

### `src/lib/receipt-upload-client.ts` (client-only; extraction, R9)

Moves the prepare-and-upload decisions out of `ReceiptFileInput`: `isImageFile(file)`, `isHeicFile(file)`, `RECEIPT_MAX_FILE_BYTES` (10 MB), `prepareReceiptFile(file, deps?)` returning `{ blob, displayName }` or throwing `ReceiptPrepareError` with the plain message (native `createImageBitmap` resize via `image-resize.ts`; a HEIC native failure retries via the WASM `heic-decode.ts`; any other decode failure falls back to the original file; HEIC never falls back to raw bytes; `deps = { resize, decodeHeic }` is injectable so tests need no canvas), and `uploadReceipt(uploadUrl, blob, displayName, signal?)` returning `{ key }`, mapping: HTTP 413 (non-JSON from the platform) to "That file is too large to upload. Photos are shrunk automatically; for a PDF, use a smaller scan."; a JSON `{ error }` to that text; any other non-OK to "Failed to upload receipt."; a thrown network error to "Could not reach the server. Check your connection and try again."; an aborted signal to a distinguishable `AbortError` (callers ignore it).

### `ReceiptFileInput` (admin, thin consumer)

Gains a **required** `uploadUrl: string` prop (no default, so a consumer cannot silently post to the admin route) and an optional `capture?: "environment" | "user"` prop (unset by default). Its one consumer, `transaction-form.tsx`, passes `uploadUrl="/api/admin/ledger/transactions/upload"` and `capture="environment"` (today's behaviour). Behaviour is otherwise identical; the hint sentence is the D9 copy. **Nothing under `components/members/` imports from `components/admin/`.**

### Member queue

- `src/components/members/reimbursement-receipt-queue-logic.ts` (pure, tested): the entry shape `{ localId, name, size, status: "queued" | "preparing" | "uploading" | "ready" | "error", key?: string, error?: string, retryable: boolean }` and a reducer with actions `add(files)`, `start(localId)`, `uploading(localId)`, `uploaded(localId, key, displayName)`, `failed(localId, message, retryable)`, `retry(localId)`, `remove(localId)`, `reset()`; selectors `nextToUpload(state)` (the first `queued` entry, and only when no entry is `preparing`/`uploading`: **concurrency 1**), `readyKeysInOrder(state)` (attach order, ready entries only), `submitState(state)` (`{ canSubmit, reason }`: false while any entry is not `ready`, false at zero ready), and the cap rule (adding past 20 adds only up to 20 and reports `overflow: n` so the form can show "You can attach up to 20 receipts per request. Submit these, then start another request."). An entry over 10 MB is born `error` with `retryable: false` (Remove only).
- `src/components/members/reimbursement-receipts-field.tsx` (`'use client'`): a labelled `<input type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.heic,.heif">` with **no `capture`**, a visible "Add receipts" / "Add another receipt" button style (`rounded-lg`, `lions-blue`), one row per entry (name, size, status text "Preparing photo", "Uploading", "Ready", error text, Retry and Remove as `min-h-[44px] min-w-[44px]` buttons, `role="alert"` on errors, `aria-live="polite"` on the list), the empty line "No receipts attached yet.", and the count "N of 20". Sequential upload is an effect that takes `nextToUpload` and calls `prepareReceiptFile` then `uploadReceipt("/api/members/reimbursements/upload", ...)` with an `AbortController` per entry (Remove aborts an in-flight entry and discards its result). Props: `{ disabled?: boolean; onChange(state: { keys: string[]; canSubmit: boolean; blockingMessage: string | null; count: number }): void; resetSignal: number }`. Removing an unsubmitted file needs no confirm (client-only; no bytes are deleted: orphans are accepted, B-230); no native dialogs anywhere.
- `src/components/members/reimbursement-form.tsx`: `ReimbursementSubmitForm` renders the field in place of the single input and keeps the two-step shape (uploads happen in the field; submit is one JSON POST). `handleSubmit`: amount and description checks unchanged; zero ready keys gives the toast "Attach at least one receipt."; Submit is disabled while `!canSubmit`, with the existing busy label; the body is `{ amountCents, description, beneficiaryCause, receiptStorageKeys }` (typed `SubmitReimbursementRequest`) and **never** the legacy field. A failed POST (409, 400, 500) keeps every uploaded key in the field (no re-upload) and toasts the server's message; success resets the field through `resetSignal`, toasts "Submitted. The treasurer will review it and you'll get an email when it's paid.", and `router.refresh()`. `WithdrawButton` is unchanged.

### Member page and admin surfaces

- `src/app/members/reimbursements/page.tsx` (Server Component): My Requests row shows "N receipts" next to the status chips when N > 1; the link area renders by `receiptCellKind(r.receipts)`: `none` shows "No receipt" (cannot occur; defensive), `single` shows "View receipt" (or muted "File not found" when `available` is false), `multiple` shows `<details><summary>Receipts (N)</summary>` listing `receiptLabel` entries, each an `<a target="_blank" rel="noopener noreferrer">` to `receiptHref`, or muted "File not found". Focus rings per the link rules.
- `src/components/admin/ledger/receipts-dialog.tsx` (`'use client'`, Radix dialog): props `{ title: string; base: string; receipts: ReceiptRef[]; children: ReactNode /* trigger */ }`; `rounded-2xl` panel, the same list as above, a Close button. Used by the admin reimbursements table and the register.
- `/admin/ledger/reimbursements` Receipt column: `single` keeps today's "View" link (target to `/receipt`), `multiple` renders a `Receipts (N)` button opening the dialog, an unavailable ref shows "File not found". `PayReimbursementDialog` gains `receiptCount: number` and shows `receiptCountLabel(receiptCount)` above the amount line.
- Register (`[fundSlug]/page.tsx`): the paid-reimbursement receipt cell uses the same three cases with `base = /api/admin/ledger/reimbursements/<reimbursementId>`.

## Compatibility window (one release, R6)

- **Request side:** POST and PATCH accept the single `receiptStorageKey` field as a one-element list (stale browser tab during deploy); if both fields are present the array wins; an array on the legacy field is 400. Responses never carried keys, so nothing is needed there.
- **Read side:** a request with zero receipt rows shows the legacy key as one synthetic receipt (`id: null`), served only by `/receipt`.
- **Write side:** every create and replace sets the legacy column to the first key, so a code rollback still finds a receipt.
- **Removal:** B-229, after one release with no reads, keeping the migration's column-exists guard.

## Existing tests and fixtures that change

- `src/app/api/members/reimbursements/route.test.ts`: the `db` mock gets `transaction`; add mocks for the reader module and `@/lib/receipt-storage`; the request body moves to `receiptStorageKeys`; existing email assertions stay and gain the receipts line.
- `src/app/api/members/reimbursements/[id]/route.test.ts`: reader mock; PATCH cases below.
- `src/lib/ledger-queries.reimbursements-admin.test.ts`: its `db` mock gets a mocked reader module (`listReceiptsForRequests`), because the list functions now attach receipts.
- `src/app/api/admin/ledger/reimbursements/[id]/route.test.ts`: `reimbRow` drops `receiptStorageKey`; the transaction mock gains the lock select and the fingerprint reads; the pay cases below.
- **e2e fixtures that insert a reimbursement by SQL** (`e2e/ledger-reimbursement-correct.spec.ts` near line 178, `e2e/ledger-large-payment-notice.spec.ts` near line 280): drop the legacy `receiptStorageKey` field from the `ledgerReimbursements` insert, `.returning({ id })`, and insert one `ledgerReimbursementReceipts` row (`storageKey` as today's placeholder, `sortOrder: 0`) so they do not depend on the fallback. Their cleanup already deletes the reimbursement rows; children cascade. The api-developer delivers these edits (qa does not backfill them).
- `src/lib/ledger-reimbursement-correction*.test.ts`: **no change** (D12).

## Unit tests (every one is delivered by the implementer; names are the `describe`/`it` text)

**`src/lib/reimbursement-receipts.test.ts` (carrier)**
- `receiptDisplayName` takes the last key segment and falls back to "receipt" for an empty one
- `receiptLabel` reads "Receipt 2 of 10, name.jpg"
- `receiptCountLabel` is singular for 1 and plural otherwise
- `receiptsEmailLine` reads "Receipts: 3 attached" for 3 and "Receipts: 1 attached" for 1
- `receiptCellKind` is none/single/multiple for 0/1/many
- `receiptHref` uses `/receipt` for a single ref (including the synthetic id-null ref) and `/receipts/<id>` for several
- `MAX_RECEIPTS_PER_REQUEST` is 20

**`src/lib/reimbursement-receipt-input.test.ts`**
- accepts 1 and 20 valid keys in order
- rejects an empty array with "Attach at least one receipt."
- rejects 21 keys with the 20-receipt message, and rejects a 10,000-element array on length alone (no element is inspected)
- rejects a non-array `receiptStorageKeys`
- rejects a non-string element and a key failing `RECEIPT_KEY_REGEX`
- rejects an in-array duplicate
- accepts the legacy single `receiptStorageKey` string as a one-element list (stale-tab compat)
- rejects an array on the legacy field name
- when both fields are present the array wins even if the legacy value is malformed
- `required: true` rejects a body with neither field; `required: false` returns `keys: null`

**`src/lib/ledger-reimbursement-receipts.test.ts` (fake exec precedent: `ledger-reimbursement-link.test.ts`)**
- `listReceiptsForRequests` issues one rows query for many ids and orders by sort_order then id (no per-request query)
- `listReceiptsForRequests` returns a synthetic id-null ref from the legacy column for a request with zero rows and issues the legacy select only for those ids
- `listReceiptsForRequests` omits the legacy ref when the legacy value is null
- returned refs never contain a key (checked with `Object.keys` on every ref)
- `available` is false for a key `existingKeys` omits, and `existingKeys` is called once per list call
- a throwing `existingKeys` leaves every ref available (fail-open)
- `resolveReceiptForMember` returns null and issues no query for a malformed receipt id or a malformed reimbursement id
- `resolveReceiptForMember` uses one query whose WHERE contains the receipt id, the reimbursement id and the member id
- `resolveReceiptForAdmin` uses one query containing both ids and no member predicate
- `resolveFirstReceipt` returns the lowest sort_order receipt, falls back to the legacy key with no rows, and applies the member predicate only when given
- `getReceiptFingerprint` changes when a receipt is added, removed, replaced or reordered and is stable otherwise
- `getReceiptFingerprint` for a zero-row request with a legacy key includes the legacy marker and never reads bytes
- `lockReimbursementRow` issues a select ending in `FOR UPDATE`
- `createReimbursementWithReceipts` runs in one transaction, inserts the parent with the first key in the legacy column and the children with sortOrder 0..n-1
- `replaceReimbursementReceipts` locks first, then deletes, then inserts, then updates the parent (call order)
- `replaceReimbursementReceipts` sets `updatedAt` to a new Date and the legacy column to the first key in the parent update
- `replaceReimbursementReceipts` on a non-`submitted` request returns `not_submitted` and issues no delete, insert or update
- `replaceReimbursementReceipts` returns `not_found` when the lock finds no row
- a request-set change between the handler read and the in-transaction read changes the fingerprint (the pay-guard building block)

**`src/lib/ledger-reimbursement-receipts-migration.test.ts`** (locates the file by the `ledger_reimbursement_receipts` name and `.sql` suffix, not by number)
- creates the table, the unique index and the foreign key with `IF NOT EXISTS` or a `pg_constraint` guard, and the FK name is the short one
- the backfill sits inside a block guarded by `information_schema.columns` for `receipt_storage_key` (column-exists guard)
- the backfill `NOT EXISTS` subquery filters on `reimbursement_id` only and never compares `storage_key` (replay cannot resurrect a removed receipt)
- the migration drops NOT NULL on the legacy column and contains no `DROP COLUMN`
- no statement in the file is non-idempotent (every `CREATE`/`ALTER ... ADD` is guarded)

**`src/lib/ledger-reimbursement-legacy-key-scan.test.ts`** (precedent `fund-name-literal-scan.test.ts`; `stripComments` reused)
- no file under `src` except the reader module and `db/schema.ts` contains `ledgerReimbursements.receiptStorageKey`, and none contains `ledger_reimbursements` followed within the same template literal by `receipt_storage_key`
- only the reader module and `db/schema.ts` import `ledgerReimbursementReceipts` (routes and pages never query the child table)
- the allowlist entries are still dirty (stale-entry guard)

**`src/lib/receipt-response-scan.test.ts`**
- no file under `src/app/api` contains `receiptBytesToBodyInit(` except the allowlisted two (`transactions/[id]/receipt/route.ts`, `acknowledgments/[id]/letter/route.ts`), with the stale-entry guard (B-231 empties it)
- the four reimbursement receipt routes import `receiptResponse`

**`src/lib/receipt-storage/receipt-storage.test.ts` (extended) and `database.test.ts` (extended)**
- `LocalReceiptStorage.existingKeys` returns exactly the keys that exist, an empty set for empty input, and treats a traversal-looking key as nonexistent
- `DatabaseReceiptStorage.existingKeys` selects only the `key` column with one query and returns an empty set with no query for empty input
- `receiptResponse` sets exactly the four headers and a body equal to the stored bytes, including a pooled Buffer with a nonzero `byteOffset` (the 2026-07-21 regression)

**`src/lib/ledger-queries.reimbursements-admin.test.ts` (extended)**
- `listReimbursementsForAdmin` attaches `receipts` and `receiptCount` to every row with exactly one `listReceiptsForRequests` call over the page's ids, and none when the page is empty
- `listReimbursementsForMember` does the same and its rows carry no `receiptStorageKey`
- `getReimbursement` and `getReimbursementWithMember` rows carry no `receiptStorageKey`

**`src/app/api/members/reimbursements/route.test.ts` (extended)**
- POST 201 with three keys calls `createReimbursementWithReceipts` once with the keys in order and returns `{ id, receiptCount: 3 }`
- POST accepts the legacy single `receiptStorageKey` as one receipt
- POST 400 for no keys, 21 keys, a duplicate, a bad key shape, and writes nothing in each case
- POST 400 when `existingKeys` omits one key, and writes nothing
- POST treasurer email and board notice both contain "Receipts:</strong> 3 attached"; no attachment and no file link in either
- POST 201 is unaffected when both emails throw (existing guarantee, kept)
- POST 409 duplicate guard unchanged
- GET list returns the `receipts` and `receiptCount` it is given for each row, and no row contains `receiptStorageKey` or a storage key

**`src/app/api/members/reimbursements/[id]/route.test.ts` (extended)**
- PATCH with keys calls `replaceReimbursementReceipts` once with the other fields as `parentSet`
- PATCH with an empty keys array is 400 and writes nothing
- PATCH with keys on a paid request is 409 and `replaceReimbursementReceipts` reports `not_submitted` (writes nothing); the pre-read 409 also fires
- PATCH with a key missing from storage is 400
- PATCH without keys keeps the status-conditioned UPDATE and does not call the replace function
- PATCH of a request owned by another member is 404
- GET detail returns `receipts` and never a key

**`src/app/api/members/reimbursements/[id]/receipts/[receiptId]/route.test.ts` and `.../[id]/receipt/route.test.ts` (new)**
- 401 without a session, 403 without a member link
- 404 with the identical body for not-owned, nonexistent request, nonexistent receipt, another request's receipt id, and malformed ids
- the resolver is called once with the request id, receipt id and member id together
- 404 `Receipt file not found` only after ownership passed
- 200 streams the bytes with the four headers
- `/receipt` serves the first receipt and the synthetic legacy receipt

**`src/app/api/admin/ledger/reimbursements/[id]/receipts/[receiptId]/route.test.ts` and `.../[id]/receipt/route.test.ts` (new)**
- 401, then 403 with the resolver never called
- 404 for malformed ids, unknown receipt, and a receipt id that belongs to a different request (the resolver is handed both ids)
- file missing gives 404 `Receipt file not found`; 200 streams with the four headers

**`src/app/api/admin/ledger/reimbursements/[id]/route.test.ts` (extended)**
- pay: a receipt-set change between the handler read and the in-transaction read (fingerprints differ) returns 409 with the stale message, and no transaction row is inserted
- pay: the fingerprint is read before the reimbursement row, and the in-transaction order is lock, fingerprint, insert, update (call-order assertion)
- pay: matching fingerprints proceed and the pinned UPDATE no longer contains `receipt_storage_key` (rendered SQL check)
- pay: the lock returning no row rolls back with 409
- pay: reject does not read the fingerprint
- GET detail returns `receipts` (from `listReceiptsForRequest`) and no key; list passes through the `receipts` its query returns

**`src/lib/receipt-upload-client.test.ts`**
- `isImageFile` and `isHeicFile` classify by MIME type and by extension (HEIC with an empty MIME type)
- `prepareReceiptFile` resizes an image and renames a PNG to `.jpg`
- a non-HEIC native decode failure falls back to the original file
- a HEIC native failure retries through the WASM decoder and resizes the result
- a HEIC native and WASM failure throws `ReceiptPrepareError` with the classified message and never returns raw bytes
- `uploadReceipt` maps a non-JSON 413 to the plain too-large sentence, a JSON error to its text, any other failure to the generic text, a network error to the connection text, and returns `{ key }` on success
- `uploadReceipt` aborts via the signal with a distinguishable error

**`src/components/members/reimbursement-receipt-queue-logic.test.ts`**
- `add` queues files in order; past 20 it adds only up to 20 and reports the overflow count
- an over-10-MB file is born `error` and not retryable
- `nextToUpload` returns the first queued entry only when nothing is preparing or uploading (concurrency 1)
- `uploaded` stores the key; `failed` keeps the entry and its position; `retry` returns it to `queued`
- `remove` drops the entry and a failed entry's removal unblocks submit
- `submitState` is false at zero ready, false while any entry is not ready, true when at least one is ready and none is pending or failed
- `readyKeysInOrder` follows attach order, not completion order
- `reset` empties the queue

**`src/components/members/reimbursement-receipts-field.test.tsx` and `reimbursement-form.test.tsx`**
- the file input is `multiple`, accepts `.heic`, and has no `capture` attribute
- each entry shows name, size and status; errors have `role="alert"`; Retry and Remove carry the 44px class
- the empty state reads "No receipts attached yet."
- uploads are sequential: the second `uploadReceipt` call starts only after the first resolves
- Remove during an upload aborts it and its late result is ignored
- the form submits `receiptStorageKeys` in attach order and never the legacy field
- Submit is disabled while any receipt is uploading or failed, and a zero-receipt submit toasts "Attach at least one receipt."
- a failed POST keeps the uploaded keys and does not call the upload route again; success resets the field

**`src/components/admin/ledger/receipts-dialog.test.tsx` and logic tests**
- the dialog lists "Receipt k of N" entries as links with `target="_blank"` and `rel="noopener noreferrer"` to the per-receipt route, never a key
- an unavailable ref renders "File not found" instead of a link
- the admin table and register render "View" for one receipt and "Receipts (N)" for several (via `receiptCellKind`)
- `PayReimbursementDialog` shows the receipt count line
- scan: `transaction-form.tsx` passes `uploadUrl="/api/admin/ledger/transactions/upload"` and `capture="environment"` to `ReceiptFileInput`; nothing under `components/members/` imports from `components/admin/`

**Phase 5 (qa-owned, not an implementer deliverable):** one new e2e spec `e2e/member-reimbursement-multiple-receipts.spec.ts` (serial; `QATEST`-tagged member): attach three small PNGs through `setInputFiles` on the multi-file input, remove one, submit, assert the treasurer page shows "Receipts (2)" and that Mark Paid posts exactly one expense; plus the 360 px pass and one failing file mid-upload that Phase 6 named. Email stays deny-by-default in dev; nothing is added to `EMAIL_DEV_ALLOWLIST`.

## Edge Cases & Risks

- **Deploy ordering.** The migration runs in the build while old code still serves: old inserts have a legacy key and no rows (reader fallback shows them; the next replay backfills). A rollback finds the first key in the legacy column (dual-write). The backfill is safe on replay (its `reimbursement_id`-only guard) and the column-exists guard survives the later drop.
- **A member edits while the treasurer's dialog is open.** A PATCH that replaces receipts bumps `updated_at` under the row lock; the pay's `expectedUpdatedAt` check 409s; the fingerprint is the backstop for a write that lands inside the handler window or inside the same millisecond.
- **A receipt file vanishes from storage after submit.** The list shows "File not found" for that entry (D2); the rest still open; the treasurer can reject with a reason. Fail-open on a storage error.
- **Orphan bytes grow** (in-form removal, abandoned forms, withdrawals, failed submits): accepted as today; no delete on removal because the client holds a key, not a right to delete; B-230.
- **Duplicate files.** Picking the same photo twice mints two keys and two receipts; the form does not detect it (not worth a content hash today).
- **Memory.** Sequential prepare/upload (concurrency 1) so ten HEIC conversions never overlap on a phone.
- **Shared keys.** Production has none, but no global unique index is added, so two requests may reference one key; replacing a request's receipts never deletes bytes, so one request cannot destroy another's file.
- **Withdraw and reject** never touch bytes. The paid transaction never gains a receipt key, so the transaction edit route's delete-on-replace (DECISION-040 fix a) can never destroy a request's receipt (R8, the point of DECISION-132).
- **Missing-receipt check and filter** stay unchanged: paid-reimbursement rows are already excluded by `isReceiptMissing` and by the SQL filter, and the rule "a request always has at least one receipt" (parser `required`, PATCH refuses zero) keeps that honest. The first-receipt route is what the register's old links hit.
- **Large arrays.** Rejected on length before any element work; the 4.5 MB body cap bounds the JSON anyway.
- **Mobile.** 44 px targets at 360 px, `aria-live` on the list, no hover-only controls.

## Out of Scope

- Per-receipt amounts, partial payment, reduced-amount pay (B-228); a post-submit "Add a receipt" screen (B-228; the PATCH contract supports it).
- Merging the ten existing holiday-party requests (they stay ten requests, one receipt each).
- Orphan-bytes sweep (B-230); dropping the legacy column and the compat (B-229); migrating the transaction and acknowledgment routes to `receiptResponse` (B-231).
- Emailing receipt files or links; a merged PDF or ZIP of a request's receipts; receipts on non-reimbursement transactions (unchanged).
- Any change to the large-payment notice, the self-action rule, `/correct`, reconciliation or the `approvedAt` guards.

## Implementation Order

1. **database-admin** (schema only, small). Edit `src/lib/db/schema.ts` first: the table with the explicit FK name and unique index, the nullable `@deprecated` legacy column, exported types. Then re-derive the number (`ls drizzle/migrations | sort | tail -3`) and author `NNNN_ledger_reimbursement_receipts.sql` per the steps above, plus `ledger-reimbursement-receipts-migration.test.ts`. Run `pnpm db:migrate` twice against the dev branch (replay), then `pnpm db:push` and confirm it proposes nothing for this table. Do not add the migration file to the shared tree until this step is done (Concurrent Pipelines item 2).
2. **api-developer** (contract before UI; two passes are fine).
   - Pass A: `src/lib/reimbursement-receipts.ts` and `src/lib/reimbursement-receipt-input.ts` (with tests); `ReceiptStorage.existingKeys` on both adapters, `receiptResponse` (with tests); `src/lib/ledger-reimbursement-receipts.ts` (with tests); `ledger-queries.ts` (`reimbursementColumns`, `ReimbursementRow`, explicit-column `getReimbursement` and `listReimbursementsForMember`, `listReimbursementsForMember` and `listReimbursementsForAdmin` attach `receipts` with one batch read each; the two GET-detail routes call `listReceiptsForRequest`); the two scan tests. Hand the carrier to the ux-developer at the end of Pass A.
   - Pass B: member routes (POST, GET, `[id]` GET/PATCH/DELETE comment, `/receipt`, new `/receipts/[receiptId]`), admin routes (list, `[id]` GET, pay sequence, `/receipt`, new `/receipts/[receiptId]`), emails, the updated and new route tests, the two e2e fixture edits, and a `CLAUDE.md`-neutral code comment update where the headers cite the old single-key pin.
3. **ux-developer**: `receipt-upload-client.ts` extraction (with tests) and `ReceiptFileInput` props, `transaction-form.tsx` consumer edit; queue logic, `reimbursement-receipts-field.tsx`, `reimbursement-form.tsx`; member page list; `receipts-dialog.tsx`; admin reimbursements page Receipt column and `PayReimbursementDialog` count; register cell; their tests. Brand: `rounded-2xl` panels and cards, `rounded-lg` buttons, `lions-blue` focus rings, no `rounded-full` buttons, no native dialogs.
4. Email: part of Pass B (item 5 of the standard order). Release notes: drafted below, written by `/release-notes` at ship time; **CLAUDE.md "Expense Reimbursements" bullet** (multiple receipts, child table, no transaction copy, the one-release compat) is edited by the tech-lead at release prep.

**Implementer nomination:** specialist split, **database-admin, then api-developer, then ux-developer** (new schema, a real API contract, and a UI built on it, well past the full-stack size). No full-stack-developer.

## Files the implementers will touch

Create: `drizzle/migrations/NNNN_ledger_reimbursement_receipts.sql`; `src/lib/reimbursement-receipts.ts`; `src/lib/reimbursement-receipt-input.ts`; `src/lib/ledger-reimbursement-receipts.ts`; `src/lib/receipt-upload-client.ts`; `src/components/members/reimbursement-receipt-queue-logic.ts`; `src/components/members/reimbursement-receipts-field.tsx`; `src/components/admin/ledger/receipts-dialog.tsx`; `src/app/api/members/reimbursements/[id]/receipts/[receiptId]/route.ts`; `src/app/api/admin/ledger/reimbursements/[id]/receipts/[receiptId]/route.ts`; the test files named above (including `ledger-reimbursement-receipts-migration.test.ts`, `ledger-reimbursement-legacy-key-scan.test.ts`, `receipt-response-scan.test.ts`, and the new route tests under the `/receipt` and `/receipts` folders).

Modify: `src/lib/db/schema.ts`; `src/lib/receipt-storage/index.ts`, `database.ts`, `local.ts` (+ their tests); `src/lib/ledger-queries.ts`; `src/app/api/members/reimbursements/route.ts`, `[id]/route.ts`, `[id]/receipt/route.ts`; `src/app/api/admin/ledger/reimbursements/route.ts`, `[id]/route.ts`, `[id]/receipt/route.ts`; the three existing route tests; `src/components/admin/ledger/receipt-file-input.tsx`, `transaction-form.tsx`, `pay-reimbursement-dialog.tsx` (and its logic file if the count line needs one); `src/components/members/reimbursement-form.tsx`; `src/app/members/reimbursements/page.tsx`; `src/app/(dashboard)/admin/ledger/reimbursements/page.tsx`; `src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx`; `e2e/ledger-reimbursement-correct.spec.ts`; `e2e/ledger-large-payment-notice.spec.ts`.

## Release-notes draft (unversioned; `/release-notes` assigns the version at ship time)

**Reimbursements: attach several receipts to one request.** When you ask to be reimbursed, you can now attach up to 20 receipts to a single request. Choose them all at once or add them one at a time; photos are shrunk automatically, a receipt that fails to upload can be retried or removed without losing the others, and you submit one total for the whole request. The treasurer sees how many receipts are attached, opens each one from a list, and pays the request once. Requests you submitted before this change keep their one receipt and work as before.

## Filed

- **DECISION-132** filed at the top of `docs/decisions.md`, **Status: Proposed** (promote to Resolved at Phase 6 after re-reading each factual sentence against QA's "Established" list). DECISION-106's Status line carries `(item 4 amended by DECISION-132)`.
- **Backlog:** **B-228** (per-receipt amounts, partial pay, post-submit Add a receipt; reserved ID, Later), **B-229** (drop the legacy column and compat after one release; Soon), **B-230** (orphan receipt-bytes sweep; Later), **B-231** (migrate the transaction-receipt and acknowledgment-letter routes to `receiptResponse()`; Soon). Next free id **B-232**.

## Outputs

- This section of `/Users/cshenso/git/westervillelions/docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` and its status row.
- `/Users/cshenso/git/westervillelions/docs/decisions.md` (DECISION-132 added; DECISION-106 Status line amended); `/Users/cshenso/git/westervillelions/docs/backlog.md` (B-228 to B-231).
- No code, schema or migration files written.

## Open questions / handoff notes

- **Nothing blocks Phase 4.** Needs from the user, none blocking: (1) confirm the two adopted defaults (no partial pay, cap 20); (2) the ten existing holiday-party requests stay ten requests (members can withdraw and resubmit one request with ten receipts; the treasurer can also reject nine with a reason); (3) at release the member-facing PDF limit copy says "under 4 MB" because the platform caps the request body, while the server still allows 10 MB.
- **database-admin:** step 1 above; re-derive the migration number; replay the migration twice; verify `drizzle-kit push` shows no diff for the new table (the short FK name is the reason it should not).
- **api-developer:** deliver the carrier at the end of Pass A so the ux-developer can import it; the fingerprint-before-row order in D1 is the one subtle thing, and the call-order tests exist to hold it; do not read the legacy column anywhere but the reader module.
- **ux-developer:** import types and helpers only from the carrier; build the three receipt cases (none/single/multiple) once through `receiptCellKind` and `receiptHref`; the member queue must keep uploaded keys on a failed submit.
- **qa (Phase 5):** reproduce the pay race by hand if practical (open the pay dialog, replace receipts through the member PATCH, pay: expect the stale 409); exercise the rolling-deploy fallback by inserting a request with only a legacy key and no receipt rows and confirming it shows one receipt and pays; run the replayed migration against a branch that already has a removed receipt and confirm it is not resurrected. **Live checks for the accepted residuals (record the observed result; each is "believed, unmeasured" until then):** (C1, permission) member B submits a key that member A uploaded and record whether the server accepts it (expected: accepted, the known residual of keys not being bound to the uploader; the key is an unguessable UUID that never reaches a browser, so B can only learn it by being handed it, and the receipt appears only inside B's own request); (C2) submit one request with the same photo attached twice and record that two receipts result; (C3) take a storage key away from a request's receipt and record that the list shows "File not found" while the rest open, and that a thrown storage check leaves every entry available; (C4, money) replace the receipt set through the member PATCH while the pay dialog is open and record the 409.
- **Phase 6 (analyst):** the list in Phase 1's hand-off stands; additionally check the "File not found" entry and the register cell for a multi-receipt paid request.

---

# Phase 4a — Implementation (schema) — 2026-12-21

**Owner:** database-admin
**Status:** complete

### Summary
Added the `ledger_reimbursement_receipts` table to `schema.ts` with the explicit short FK name (D3), made the legacy `receiptStorageKey` nullable with a `@deprecated` comment, and wrote migration 0118 (guarded backfill, one row per request, never keyed on `storage_key`). Applied to the DEV database twice; both runs clean.

### What I did
- `schema.ts`: `ledgerReimbursementReceipts` (id, reimbursement_id, storage_key, sort_order, created_at timestamptz per D10), unique index `ux_ledger_reimb_receipts_reimb_key`, `foreignKey` named `ledger_reimb_receipts_reimbursement_fk` ON DELETE CASCADE, exported types; legacy column nullable.
- Migration number re-derived: last was 0117, so 0118 stands.
- `0118_ledger_reimbursement_receipts.sql`: CREATE TABLE IF NOT EXISTS (no inline FK), pg_constraint-guarded FK, CREATE UNIQUE INDEX IF NOT EXISTS, then one DO block guarded on `information_schema.columns` holding DROP NOT NULL and the backfill (`NOT EXISTS` on `reimbursement_id` only). Every statement is idempotent.
- Migration-text tests (7) written and passing.
- Applied to dev: `pnpm db:migrate` twice; FK exists once; dev has 0 reimbursements so the backfill copied nothing (not exercised on data).

### Outputs
- `src/lib/db/schema.ts`; `drizzle/migrations/0118_ledger_reimbursement_receipts.sql`; `src/lib/ledger-reimbursement-receipts-migration.test.ts`.
- Tables affected: `ledger_reimbursement_receipts` (new), `ledger_reimbursements` (column nullable). No seed rows or role bindings.
- Local apply: `export $(grep -E "^DATABASE_URL=" .env.local | xargs) && pnpm db:migrate`.

### Deviations from the design
- None in scope. D4 (row type `Omit<...>`) is assigned to api-developer, not done here.
- Not run: `pnpm db:push` (interactive prompts on known drift, B-165); the short FK name is the intended no-diff guarantee. Left for qa/api-developer to confirm.

### Open questions / handoff notes
- `pnpm exec tsc --noEmit` now fails in four known consumers of the now-nullable column, all api-developer's Pass B/D4 work: `src/app/api/admin/ledger/reimbursements/[id]/receipt/route.ts:44`, `.../[id]/route.ts:468`, `src/app/api/members/reimbursements/[id]/receipt/route.ts:45` (plus the same shape in any other reader). Expected, not a schema defect.
- Available to api-developer: `ledgerReimbursementReceipts` / `LedgerReimbursementReceipt` / `NewLedgerReimbursementReceipt`; FK to `ledger_reimbursements(id)` cascade; unique `(reimbursement_id, storage_key)`; read `ORDER BY sort_order, id`.
- Next agent: api-developer (Pass A then B).

# Phase 4b — Implementation (API) — 2026-12-21

**Owner:** api-developer
**Status:** complete (gates: `tsc --noEmit` clean, `pnpm lint` 0 errors, `pnpm test` 359 files / 5904 tests green; dev DB only, no migration or schema change in this pass)

### Summary
Both passes done. The carrier, parser, reader/writer, `existingKeys()` and `receiptResponse()` exist; `ledger-queries.ts` row types no longer carry the legacy key and attach `receipts`/`receiptCount`; member and admin routes (including the two new per-receipt routes) are on the new model; pay locks the request row and compares the receipt fingerprint (fingerprint read BEFORE the row, D1); emails carry "Receipts: N attached"; both e2e fixtures insert a child row. Every unit test the design names for the api-developer's part is written and passing.

### What I did
- Pass A: `src/lib/reimbursement-receipts.ts` (carrier), `reimbursement-receipt-input.ts` (parser), `ledger-reimbursement-receipts.ts` (reader/writer), `ReceiptStorage.existingKeys()` on the database and local adapters, `receiptResponse()`, D4 (`ReimbursementRow`, `reimbursementColumns`, explicit select lists, `WithReceipts` on the member/admin list rows).
- Pass B: member POST/GET, `[id]` GET/PATCH/DELETE, `/receipt` (first receipt), new `/receipts/[receiptId]`; admin list, `[id]` GET/PATCH(pay), `/receipt`, new `/receipts/[receiptId]`; treasurer and board email lines; e2e fixtures `ledger-reimbursement-correct.spec.ts` and `ledger-large-payment-notice.spec.ts`.
- Pay (`PATCH ... pay`): `getReceiptFingerprint(db)` before `getReimbursementWithMember`; in the transaction `lockReimbursementRow` then `getReceiptFingerprint(tx)` then the transaction insert then the pinned UPDATE (receipt-key pin removed). Any difference or a missing row throws `ReimbursementConflictError` (the existing stale 409).
- Tests: new `reimbursement-receipts.test.ts`, `reimbursement-receipt-input.test.ts`, `ledger-reimbursement-receipts.test.ts`, `ledger-reimbursement-legacy-key-scan.test.ts`, `receipt-response-scan.test.ts`, four new route test files, `admin/ledger/reimbursements/route.test.ts`; extended `receipt-storage.test.ts`, `database.test.ts`, `ledger-queries.reimbursements-admin.test.ts`, both member route tests and the admin `[id]` route test. (The migration test is 4a's.)

### Outputs: API contracts (all `Cache-Control: no-store` where bytes stream; no storage key in any JSON)
Carrier (import types and helpers from `@/lib/reimbursement-receipts`, client-safe):
- `ReceiptRef = { id: string | null; displayName: string; sortOrder: number; available: boolean }` (`id` null only for the one-release synthetic legacy receipt, which is the only ref in its list)
- `WithReceipts<T> = T & { receipts: ReceiptRef[]; receiptCount: number }`
- `SubmitReimbursementRequest = { amountCents; description; receiptStorageKeys: string[]; beneficiaryCause? }`, `SubmitReimbursementResponse = { id; receiptCount }`, `PatchReimbursementRequest`
- helpers: `MAX_RECEIPTS_PER_REQUEST` (20), `receiptCellKind(refs)` (`none|single|multiple`), `receiptHref(base, refs, index)`, `receiptLabel(index, total, ref)`, `receiptCountLabel(n)`, `receiptsEmailLine(n)`, `receiptDisplayName(key)`

Member routes (gate: linked `session.user.memberId`: 401, then 403):
- `POST /api/members/reimbursements`: body `SubmitReimbursementRequest` (legacy single `receiptStorageKey` accepted one release). Check order: amount, description, receipt keys (400 messages below), every key present in storage (400 "One of your receipts did not finish uploading. Remove it and attach the file again."), 60 s duplicate guard (409 "Duplicate submission detected. Please wait before resubmitting."). **201 `{ id, receiptCount }`**. Key-validation messages: "Attach at least one receipt."; "You can attach up to 20 receipts per request. Submit these, then start another request."; "A receipt reference is invalid. Remove it and attach the file again."; "The same receipt was attached twice. Remove one."
- `GET /api/members/reimbursements`: `{ reimbursements: WithReceipts<ReimbursementRow>[] }` newest first (also what the server page gets from `listReimbursementsForMember`).
- `GET /api/members/reimbursements/[id]`: `{ reimbursement: WithReceipts<ReimbursementRow> }`; not yours or missing: 404 `{ error: "Not found" }`.
- `PATCH /api/members/reimbursements/[id]`: `PatchReimbursementRequest`; `receiptStorageKeys` REPLACES the set (same validation, 400 on empty); response `{ id }`; 404 / 409 as before. No screen calls it yet.
- `DELETE`: unchanged (children cascade, bytes stay).
- `GET /api/members/reimbursements/[id]/receipt`: first receipt (synthetic legacy included). `GET .../receipts/[receiptId]`: that receipt. Both: 404 `{ error: "Not found" }` is identical for not yours, no such request, no such receipt, another request's receipt and a malformed id; 404 `{ error: "Receipt file not found" }` only after ownership passed.
- Use `receiptHref("/api/members/reimbursements/" + id, r.receipts, i)` for links.

Admin routes (`ledger.view` for reads, `ledger.record` for pay/reject; 401, 403 before any row read):
- `GET /api/admin/ledger/reimbursements`: `{ reimbursements: ReimbursementAdminRow[]; total }`; `ReimbursementAdminRow` is now `WithReceipts<ReimbursementWithMember> & { paidByName; fundName; paidTransaction }`.
- `GET /api/admin/ledger/reimbursements/[id]`: `{ reimbursement: WithReceipts<ReimbursementWithMember> }`.
- `GET .../[id]/receipt` (first; 404 "Reimbursement not found" / "Receipt file not found") and `GET .../[id]/receipts/[receiptId]` (404 "Receipt not found" / "Receipt file not found").
- `PATCH .../[id]` pay/reject: body and response unchanged (`{ id, ledgerTransactionId, boardNotice }`); a receipt-set change since the dialog opened is the existing 409 "This request was edited after you opened it. Reload and review it again." The pay dialog should show `receiptCountLabel(receiptCount)`.

Server-side modules for the page layer: `listReceiptsForRequests(db, ids): Promise<Map<string, ReceiptRef[]>>` and `listReceiptsForRequest(db, id)` in `src/lib/ledger-reimbursement-receipts.ts` (server-only; pages must not import the child table).
Schema: none changed in this pass (0118 and `ledgerReimbursementReceipts` are 4a's).

### Deviations from the design
- **Register page not edited.** The design assigns "one `listReceiptsForRequests` after `mapPaidReimbursementIdsByTransaction`" to me, but the only consumer is the receipt cell markup (ux-developer's `receipts-dialog` and the three-case cell), and an unused fetch would only add a lint warning. ux-developer: in `src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx` call `listReceiptsForRequests(db, [...reimbursementIdByTxnId.values()]).catch(() => new Map())` beside the existing `reimbursementIdByTxnId` and render with `receiptCellKind`/`receiptHref` (base `/api/admin/ledger/reimbursements/<reimbursementId>`). The existing link still works unchanged (it hits `/receipt`, the first receipt), so nothing regresses meanwhile.
- **One compile-fix edit to a UI file:** `src/app/members/reimbursements/page.tsx` dropped its `(r: LedgerReimbursement)` annotation so the rows infer `WithReceipts<ReimbursementRow>` (no behaviour or copy change). The page still shows a single "View receipt" link until ux-developer builds the list.
- `receiptsEmailLine()` exists in the carrier (tested) but the emails render the line as the design's `<li><strong>Receipts:</strong> N attached</li>` directly; the helper is for plain-text consumers.
- `receiptResponse` accepts `Buffer | Uint8Array`; `existingKeys` de-duplicates its input (database adapter).
- `src/app/api/members/reimbursements/[id]/receipt/route.ts` and the admin `/receipt` route now resolve through `resolveFirstReceipt` (member 404 text stays "Not found"; admin keeps "Reimbursement not found").
- Consumers grepped for the widened/removed types: `grep -rn "receiptStorageKey" src/components src/app` shows only the transaction-form family (a different table, unchanged) and `reimbursement-form.tsx` (member form, still posts the single legacy field, which the server accepts for one release; ux-developer converts it to `receiptStorageKeys`). No `.kind ===`/`action:` unions were widened. `tsc` is clean including every client consumer.

### Open questions / handoff notes
- Next agent: **ux-developer** (item 3 of the Implementation Order). Needs: the carrier above; replace the member form's single `receiptStorageKey` with `receiptStorageKeys` (a stale single-field POST still works only for this release); admin Receipt column, `PayReimbursementDialog` count, register cell and `receipts-dialog.tsx`; `receipt-upload-client.ts` extraction and `ReceiptFileInput` props; their tests.
- `existingKeys()` is a typo guard, not a security boundary (a key another member uploaded is accepted; C1 for qa).
- qa: the e2e fixtures were converted but not run (dev server not mine); `pnpm test:e2e` for those two specs is Phase 5.
- Not done and not mine: `pnpm db:push` no-diff check (4a left it for qa).

# Phase 4c — Implementation (UI) — 2026-12-21

**Owner:** ux-developer
**Status:** complete (gates: `tsc --noEmit` clean, `pnpm lint` 0 errors, `pnpm test` 363 files / 5940 tests green, `pnpm build:only` passes; no dev server started)

### Summary
The member form is now a multi-file receipt queue (upload on selection, one at a time, per-file status, Retry/Remove, cap 20) that submits `receiptStorageKeys`. The shared prepare/upload logic moved to `src/lib/receipt-upload-client.ts` and `ReceiptFileInput` is a thin consumer (HEIC fallback kept). The member page, admin reimbursements table, pay dialog count and the register receipt cell all branch through `receiptCellKind`/`receiptHref`.

### What I did
- `receipt-upload-client.ts`: `isImageFile`, `isHeicFile`, `prepareReceiptFile(file, deps?)`, `ReceiptPrepareError`, `uploadReceipt(url, blob, name, signal?)` with the 413/JSON/network/abort mapping.
- `ReceiptFileInput`: required `uploadUrl`, optional `capture`; `transaction-form.tsx` passes the admin URL and `environment`. Hint copy is now the "PDF must be under 4 MB" sentence.
- Member queue: `reimbursement-receipt-queue-logic.ts` (reducer and selectors), `reimbursement-receipts-field.tsx`, `reimbursement-form.tsx` (disabled Submit with the reason line, keys kept on a failed POST, field reset through `resetSignal` on success).
- Member page: "N receipts" next to the chips, `<details>` list for several, "File not found" for an unavailable one.
- Admin: `receipts-dialog.tsx` (Radix dialog plus exported `ReceiptsList`), table Receipt column (View / Receipts (N) / File not found), `PayReimbursementDialog` gets required `receiptCount` and shows "N receipts attached", register cell via one `listReceiptsForRequests` with a degrade to the old link.

### Outputs
- New: `src/lib/receipt-upload-client.ts` (+ test), `src/components/members/reimbursement-receipt-queue-logic.ts` (+ test), `reimbursement-receipts-field.tsx` (+ `.test.tsx`), `src/components/admin/ledger/receipts-dialog.tsx` (+ `.test.tsx`).
- Modified: `receipt-file-input.tsx`, `transaction-form.tsx`, `pay-reimbursement-dialog.tsx`, `reimbursement-form.tsx`, `src/app/members/reimbursements/page.tsx`, `src/app/(dashboard)/admin/ledger/reimbursements/page.tsx`, `src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx`.

### Deviations from the design
- **No jsdom or Testing Library in this repo** (vitest runs in `node`). Component tests are static renders plus source scans, like `correct-reimbursement-dialog.test.tsx`. So "the second upload starts only after the first resolves" and "Remove during an upload aborts it" are covered by the reducer's `nextToUpload` concurrency-1 tests and a source scan for the abort call, not by a simulated click. QA's click-through must cover both live.
- Pay dialog count line is checked by source scan (the Radix content is not rendered while closed).
- The queue's HEIC prepare failure is non-retryable (Retry hidden, Remove only), since the same file will fail again. Not in the design; under 30 lines.
- Added a "N receipts" chip on My Requests and a muted "No receipt" fallback for the `none` case, as the design described.
- The member form's helper line under Submit shows why it is disabled (not in the design; plain text, no new API).
- The register page edit (assigned to api-developer in 4b but deferred to me) is done here.

### Open questions / handoff notes
- **QA click-through (member, 360 px too):** `/members/reimbursements` as a linked member: pick three images at once, watch each go Preparing, Uploading, Ready one after another; remove one mid-upload; pick a 12 MB file (Remove only); pick a 5 MB PDF (platform 413 wording only shows on Vercel); try more than 20 (overflow message); Submit stays disabled while any row is uploading or failed; Retry on a failed row; submit and see "3 receipts" and the Receipts (3) list in My Requests, each opening in a new tab; make the POST fail (duplicate within 60 s) and confirm the rows stay and nothing re-uploads. Check a HEIC photo on an iPhone.
- **Admin:** `/admin/ledger/reimbursements` Awaiting tab shows View for one receipt and Receipts (N) opening the dialog for several; Mark Paid dialog shows "N receipts attached"; Paid tab and the register (`/admin/ledger/<fund>`) show the same cell for a paid multi-receipt request, and "View receipt" still works for an old single-receipt one. Admin transaction form: attach a receipt, including a HEIC, still works (uses `capture`).
- New copy for the club to refine: "No receipts attached yet.", "Receipts (N)", "N receipts attached", "Wait for your receipts to finish uploading.", "Retry or remove the receipts that failed before you submit.", the "PDF must be under 4 MB" hint.
- Not touched: user's protected files, `.claude/launch.json`, `AGENTS.md`. Nothing committed.
- Next agent: qa (Phase 5), including the e2e spec named in the design.

# Phase 5 — Verification (qa)

## Phase 5 — Verification — 2026-12-21

**Owner:** qa
**Status:** complete

### Summary
**Verdict: PASS.** Every gate is green on the tree as measured (shared working tree, uncommitted; unrelated modified files from other pipelines were not touched). The multi-receipt flow works end to end in a real browser: attach several, remove one, submit, treasurer sees Receipts (N), Mark Paid posts exactly one expense that carries no receipt key, a receipt-set change while the pay dialog is open is the stale 409, a pre-deploy (legacy-key, no receipt rows) request still shows one receipt and pays, and migration 0118 backfills and replays correctly on real-shaped data. No product defect found.

### What I did

**1. Gates (measured on the working tree, 2026-12-21)**

| Gate | Result | Notes |
|------|--------|-------|
| `pnpm exec tsc --noEmit` | PASS | clean |
| `pnpm lint` | PASS | 0 errors; 2 warnings, neither in this diff (`e2e/santas-workshop-storybook.spec.ts:349` unused arg; `budget-context-panel.tsx:114` unused eslint-disable) |
| `pnpm test` | PASS | 363 files, 5940 tests, 7.8 s |
| `pnpm build:only` | PASS | exit 0, 343 route lines, no warnings |

**2. Migration 0118 on real-shaped data (DEV database only; PROD_DATABASE_URL never used)**
- Dev had 0 reimbursements. Inserted a QATEST member, user and four legacy-shaped requests (submitted, paid, rejected, and one for the removal case), each with a legacy `receipt_storage_key` and no receipt rows, plus matching `ledger_receipt_files` rows.
- `pnpm db:migrate` backfilled exactly one row per request (`sort_order` 0, key copied as is), including the paid and rejected rows. 4 requests, 4 receipt rows.
- Second `db:migrate`: no duplicates (0 duplicate (request, key) pairs); only NOTICE lines, no errors.
- Resurrection check: gave request D a second receipt (d2), deleted its first (d1, the key still in the legacy column), replayed. Result: d2 only. A removed receipt is not resurrected while another receipt row remains. (A request with zero receipt rows is re-backfilled by design, since a request can never legitimately hold none.)
- Cleaned up: all QATEST rows, bytes and the member/user deleted; dev back to 0 reimbursements and 0 receipt rows.
- Table facts in dev after apply: FK `ledger_reimb_receipts_reimbursement_fk` (short name), unique index `ux_ledger_reimb_receipts_reimb_key`, `created_at` timestamptz, legacy column `is_nullable = YES`.
- **`pnpm db:push`: no statement for `ledger_reimbursement_receipts` or the nullable legacy column.** Drizzle-kit could not be answered interactively without a TTY, so I ran it under a pseudo-terminal and accepted the default (No) at the three truncate prompts. The known B-165 drift (drop `*_fkey` / re-add `*_fk`, `timestamptz` to `timestamp`, three unique constraints) was proposed and **applied to the dev database** because the run was non-forced and had no data-loss gate beyond those prompts. Row counts verified afterwards (ledger_entities 2, dues_settings 1, ledger_transactions 324, members 49, users 56): nothing was truncated. This is the same drift normalization `pnpm build` applies with `push --force` on every deploy, so it is expected, but it is a dev-DB schema change I made, disclosed here. `db:migrate` re-run after it: clean.
- Production storage adapter checked against dev Postgres: `DatabaseReceiptStorage.existingKeys` returned exactly the two stored keys of three (plus a duplicate input), an empty set with no query for empty input, and nothing after delete. (Dev and e2e otherwise use the local filesystem store, so the unit tests were the only prior coverage of this adapter.)

**3. e2e (own dev server on port 3077, started with `NEXTAUTH_URL`/`AUTH_URL` overridden to :3077; ports 3000/3001 untouched; server stopped afterwards)**
- New spec `e2e/member-reimbursement-multiple-receipts.spec.ts`: 22 tests, all pass (first run: 13 pass, one fixture mistake of mine, see "Notes"; fixed in the spec).
- `ledger-reimbursement-correct.spec.ts` (7), `ledger-large-payment-notice.spec.ts` (10), `receipt-heic-upload.spec.ts` (3): all pass (42 tests together with the new spec, 2.1 min).
- Also run because the register page and admin transaction form were touched: `smoke`, `ledger-move-transaction`, `ledger-search`, `transaction-budget-line-link`: 41 tests, all pass.
- The full 12-minute e2e suite was not run; the specs above are every one that touches reimbursements, receipts or the touched pages.

**4. Click-through (driven by the new Playwright spec in a real Chromium; every row is an assertion)**

| Flow | Result | Notes |
|------|--------|-------|
| Member form: multi-file input, no `capture`, accepts `.heic`, empty state "No receipts attached yet.", Submit disabled with reason | pass | |
| Pick three at once, they upload one after another, Remove the middle one, submit | pass | one request, two receipt rows in attach order (`sort_order` 0,1); legacy column mirrors the first key |
| My Requests shows "2 receipts" and Receipts (2); each link opens (200, `image/*`, `Cache-Control: no-store`, `target=_blank`, `rel=noopener`) | pass | |
| Failed submit POST (duplicate within 60 s) | pass | toast shows the server message, both rows stay Ready, upload count unchanged (no re-upload), no second request written |
| One file returns a server error, another a platform-style non-JSON 413 | pass | plain-language alerts ("Storage is having a moment." / "That file is too large to upload..."), others stay Ready, Submit disabled with "Retry or remove...", Remove clears one, Retry (route restored) turns the other Ready, Submit enabled |
| 11 MB file | pass | born as an error, "Remove" only, never sent (1 upload request for the other file), Submit unblocked after Remove |
| Cap: pick 21 | pass | 20 of 20, overflow alert, input disabled, all 20 upload and submit; treasurer sees Receipts (20) with 20 links; server refuses 21 with 400 and writes nothing |
| C2: same photo attached twice | pass | two receipts with two distinct keys (no content de-duplication, as accepted) |
| Treasurer: Receipts (2) dialog, each link 200, Mark Paid dialog says "2 receipts attached", pay | pass | one ledger expense, amount 1234, `receipt_storage_key` NULL on the ledger row, request still owns its two receipt rows unchanged |
| Register row of the paid request shows Receipts (2), both open | pass | |
| C4 stale pay: member replaces the receipt set while the pay dialog is open, treasurer clicks Mark Paid | pass | 409 "edited after you opened it", nothing paid, no transaction; after reload the row shows one "View", pay with fresh `updatedAt` returns 200 |
| Stale stamp: pay with an `expectedUpdatedAt` that predates a replace, amount unchanged | pass | 409, request stays submitted |
| Rolling-deploy fallback: request with a legacy key and no receipt rows | pass | member sees one "View receipt" (`/receipt`), serves 200 `application/pdf`, admin detail has one ref with `id: null`, pay returns 200 |
| C3: one of two receipts has no bytes | pass | list shows "File not found" for it, the other opens; admin detail `available: [true, false]`; the per-receipt route says 404 "Receipt file not found" |
| Same 404 `{error:"Not found"}` for another member's receipt, another request's receipt id, a made-up id, a malformed id, and another member's `/receipt` | pass | |
| Unauthenticated on all six receipt/detail routes | pass | 401 |
| Member (no `ledger.view`) on the three admin receipt/detail routes | pass | 403 |
| C1: member B submits a key member A uploaded | **observed: accepted (201)** | known residual (keys unguessable, not bound to the uploader); the file is reachable only through B's own request |
| Admin transaction form single receipt upload | pass | `capture="environment"` kept, upload succeeds through the shared pipeline, "ready to attach"; the existing HEIC spec also passes |
| 360 px member queue | pass | Remove buttons at least 44 x 44, no horizontal scroll with a very long file name |
| 360 px admin Receipts (20) dialog and Mark Paid dialog | pass | both inside the viewport, primary buttons reachable |
| Emails | pass | treasurer notice and board notice both contain `<strong>Receipts:</strong> 2 attached`, no attachment, no storage key, all `blocked_non_production` (nothing sent; `EMAIL_DEV_ALLOWLIST` untouched) |

**Not exercised (needs a phone or production):** a real iPhone HEIC pick on the member form (the shared pipeline's HEIC path is covered by `receipt-heic-upload.spec.ts` on the admin input and the new unit tests); the Vercel platform 413 (simulated with a route intercept); an actual race where a write commits between the handler's fingerprint read and the in-transaction read (cannot be timed from outside; covered by the named call-order unit tests, and the early `expectedUpdatedAt` check was proven live). Visual polish was not screenshotted; layout was asserted (44 px targets, no overflow, dialogs inside 360 px).

### Regression Tests Added
- `e2e/member-reimbursement-multiple-receipts.spec.ts` (22 tests), guards against: a member being forced to file one request per receipt (the ten holiday-party requests); a paid ledger row copying a receipt key; a pay posting against a receipt set the treasurer did not see; a pre-deploy request losing its receipt; receipt ids leaking across members.
- Spec cleans up after itself: tagged rows, both QATEST members and users, queued emails, ledger rows and local receipt bytes (a name-pattern sweep covers uploads whose key the response listener missed). Verified afterwards: 0 reimbursements, 0 receipt rows, 0 leftover users/members/emails/transactions.

### Coverage on Critical Modules
Not measured this pass (no `--coverage` run; the implementers' tests for the new modules all pass in the 5940).

### Feature-Gate Audit (read from the route files, not inferred)

| Route or action | `auth()` present? | `hasFeature(...)` / ownership | Correct key? |
|-----------------|-------------------|-------------------------------|--------------|
| `GET /api/admin/ledger/reimbursements` | yes | `hasFeature(LEDGER_VIEW)` | `FEATURES.LEDGER_VIEW` (read) |
| `GET /api/admin/ledger/reimbursements/[id]` | yes | `hasFeature(LEDGER_VIEW)` | `LEDGER_VIEW` (read) |
| `PATCH /api/admin/ledger/reimbursements/[id]` (pay, reject) | yes | `hasFeature(LEDGER_RECORD)` | `LEDGER_RECORD` (mutation) |
| `GET .../[id]/receipt` | yes | `hasFeature(LEDGER_VIEW)` | `LEDGER_VIEW` |
| `GET .../[id]/receipts/[receiptId]` (new) | yes | `hasFeature(LEDGER_VIEW)` | `LEDGER_VIEW` |
| `GET/POST /api/members/reimbursements`, `[id]` GET/PATCH/DELETE, `/upload` | yes | linked `session.user.memberId` (403 without), ownership 404 on `[id]` | member-scoped, no `FEATURES` key by design |
| `GET /api/members/reimbursements/[id]/receipt` and `/receipts/[receiptId]` (new) | yes | linked `memberId` plus ownership folded into the one resolving query (identical 404) | member-scoped |
| `/admin/ledger/reimbursements` page, `/admin/ledger/[fundSlug]` page | yes | `hasAnyFeature(LEDGER_VIEW, ...)` in the page body, `LEDGER_RECORD` for actions | unchanged keys |
| `/members/reimbursements` page | yes | linked `memberId` or the "Account Not Linked" state | unchanged |

Live confirmation: 401 unauthenticated and 403 for a member on the admin routes (e2e above). Pay and reject remain gated by `LEDGER_RECORD`; the self-action rule was not changed in this diff and its e2e coverage is unchanged and green. Bulk PII: the receipt lists carry only `{id, displayName, sortOrder, available}`; the JSON of the member and admin detail routes contained no `receipts/<uuid>/` storage key.

### Verified fact vs. theory
- **Established (reproduced):** everything in the tables above.
- **Believed, not measured:** the fingerprint-vs-`updated_at` ordering fix (D1) is correct for a write landing inside the handler window; only the call-order unit tests hold it.

### Notes
- My first run of the new spec had one failure, my fixture's mistake, not a product defect: I seeded the legacy-shaped request's bytes into `ledger_receipt_files`, but dev and test use the local filesystem store (`.receipt-store/`, selected by `NODE_ENV`), so the file looked missing. The spec now writes fixtures through `LocalReceiptStorage`. That first run also left some of its own `.receipt-store` upload files behind; I removed those by name and verified none of this spec's files remain (`valid.jpg` there belongs to the existing HEIC spec's behaviour).
- Side effect to know about: the `db:push` run described above normalized the dev database's B-165 constraint names and timestamp types.
- Files touched by me: `e2e/member-reimbursement-multiple-receipts.spec.ts` (new) and this section. No product code, no other pipeline's files, nothing committed.

### Outputs
- `/Users/cshenso/git/westervillelions/e2e/member-reimbursement-multiple-receipts.spec.ts`
- `/Users/cshenso/git/westervillelions/docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` (this section; status row updated)

### Open questions / handoff notes
- Next: **analyst** for Phase 6 (PASS). Phase 6 should check copy ("No receipts attached yet.", "Receipts (N)", "N receipts attached", the PDF "under 4 MB" hint) and eyeball the layout, which I asserted but did not screenshot. A real iPhone HEIC pick on the member form is still worth one manual try after deploy (production check, not a blocker).
- DECISION-132 can move from Proposed to Resolved after the analyst re-reads its factual sentences against the established list above.
- Accepted residuals recorded live: C1 accepted (201), C2 two receipts, C3 "File not found" with the rest opening, C4 stale 409.

---

# Phase 6 — Shipped vs Intent (analyst)

## Phase 6 — Shipped vs Intent — 2026-12-21

**Owner:** analyst
**Status:** complete

## VERDICT

**SHIP WITH NOTES.** Nothing needs to change in the code. The notes are one real-device check that QA could not make, one production read after deploy, and the release-prep edits that are still open (release notes and version, CLAUDE.md bullet, DECISION-132 status). None of them reopens a phase.

## ONE-LINE TAKE

> A member can now put the ten holiday-party receipts on one request with one total, the treasurer opens them from a "Receipts (N)" list and pays once into a single ledger expense, and every existing request keeps its one receipt.

## What I did

- Re-read my Phase 1, the architect rulings, the tech-lead design and the three Phase 4 handoffs, then QA's report.
- Read the shipped code rather than trusting the handoffs: the member POST route, the reader/writer module, migration 0118, the admin pay route diff, the member form and receipts field, the member page and the admin reimbursements page.
- Checked the member POST route at `HEAD` to see what C1 looked like before this change.
- Checked who calls `receiptResponse()` (exactly the four reimbursement receipt routes, as designed) and that no member route deletes receipt bytes (the only deletes are the request row on Withdraw and the child rows on a set replace).

## What's Working

- **The request that started this works end to end.** QA drove it in a real browser: pick several files at once, they prepare and upload one at a time, remove one, submit, and the treasurer sees "Receipts (2)", opens each, sees "2 receipts attached" in Mark Paid and posts one expense. Twenty receipts also work, 21 is refused with the plain message and nothing is written.
- **Failure paths are human.** A file that fails keeps its row with Retry and Remove, the others stay Ready, Submit says why it is disabled, and a failed submit keeps every uploaded key so nothing re-uploads. The platform 413 reads as plain words.
- **The paid ledger row does not copy a receipt.** QA confirmed `receipt_storage_key` is NULL on the expense and the request still owns its rows. That is the point of DECISION-132: the transaction edit route can never delete a request's file.
- **The pay guard is stronger than before, not weaker.** It reads the receipt set before the row, then locks and re-reads. QA proved the stale 409 live when a member replaced receipts with the pay dialog open.
- **Old requests keep working.** The migration backfilled one row per request (paid and rejected included), replayed without duplicates or resurrection, and a legacy-key-only request still shows one receipt and pays.

## Intent-vs-Shipped Diff

| Phase 1 said | Shipped | Verdict |
|---|---|---|
| One total per request, 1 to 20 receipts, no per-receipt amounts | Exactly that; parser rejects 0, 21, duplicates, bad keys on length first | matches |
| Paid transaction does not copy receipt keys; register and missing-receipt check unchanged | NULL key on the expense; register cell shows View or Receipts (N) through the request | matches |
| Member adds many at once or one at a time, removes any, per-file status, Retry | Multi-file queue, concurrency 1, 44 px Retry/Remove, "N of 20", "No receipts attached yet." | matches |
| Reuse the admin input rather than fork | Shared `receipt-upload-client.ts`; `ReceiptFileInput` is a thin consumer with required `uploadUrl` | acceptable drift (architect R9: extraction, not just a prop) |
| Treasurer: single keeps "View", several open a dialog; Mark Paid states the count | Matches, plus "File not found" per entry | matches |
| Member-side list | Native `<details>` on the server-rendered page, not a dialog | acceptable drift (D6, simpler and accessible) |
| Pay-time stale guard must cover a receipt-set change | Lock, then fingerprint compare; replace bumps `updated_at` under the parent lock | matches |
| `/receipt` keeps working as "first receipt"; new per-receipt route checks belonging | Both, with ownership and belonging in one query and one identical 404 | matches |
| Existence check on submitted keys | `existingKeys()` batch, key column only, 400 with plain copy | matches |
| Emails gain "Receipts: N attached", no attachments or links | Both emails; not a durable-claim path | matches |
| Migration backfills including paid and rejected, replay-safe | Verified on real-shaped data, replayed twice | matches |
| Legacy column "no longer read by app code" | Read only inside the reader (zero-rows fallback) and dual-written for one release | acceptable drift (R6, rolling deploy and rollback; B-229 removes) |
| PATCH moves to the new model, status-conditioned | Done; no screen calls it | matches |
| Merging the ten existing requests | Not built, as agreed | matches (out of scope) |

Phase 1 gaps 1 to 9: each one is addressed in code or deliberately deferred (orphan sweep B-230, per-receipt amounts B-228, legacy drop B-229).

## C1: a member's request accepted a key another member uploaded

**Acceptable to ship.** Reasoning:

1. **It is not new.** At `HEAD` the POST route validated only the key's shape (`RECEIPT_KEY_REGEX`) and stored it. A member could already attach any well-formed key to their single receipt. This change widens it from one key to up to 20, which is the same exposure repeated.
2. **The key is the secret and nobody gets it.** It is `receipts/<random uuid>/<name>`. The upload response returns it only to the uploader's browser; every list, detail and per-receipt route returns ids and display names, never keys (QA scanned the JSON). Member B can learn member A's key only if A hands it over, in which case A can hand over the file.
3. **The reachable harm is a read, not a write.** The attached file would be readable by B through B's own request, and by the treasurer. No code path deletes bytes on withdraw, replace or reject, and the transaction edit route's delete-on-replace cannot reach a request's file because the transaction holds no key. So B cannot destroy A's receipt by attaching it, and A withdrawing cannot break B's request.
4. **Guessing is not a path.** The 400 versus 201 difference is an existence oracle, but over a 122-bit space it is not usable.

What I would not accept is a path that shows a key to anyone but the uploader. I found none (admin transaction routes carry keys in request bodies, an existing surface unchanged here). Proposed optional hardening, not a ship condition: **B-232 (proposed): bind an uploaded key to its uploader** (record the uploading user on the `ledger_receipt_files` row, or sign the key) and have submit refuse a key the member did not upload. Later priority; it would also have to cover the admin upload route and the migrated legacy rows.

## Edge Cases

- Empty state: **pass.** "No receipts attached yet." on the form; "No receipt" fallback for the impossible zero case.
- Failure microcopy: **pass.** Server error, platform 413, network error, 11 MB file, missing storage file ("File not found"), failed submit and stale pay all read as plain sentences (asserted by QA, not screenshotted).
- Permission gate: **pass.** 401 unauthenticated and 403 for a member on all admin receipt and detail routes, identical 404 for every not-yours or malformed id on the member routes, pay and reject still `ledger.record`. No new key and no role binding.
- Mobile (360 px): **pass** as asserted by QA (44 px Remove, no horizontal scroll with a long file name, 20-receipt dialog and Mark Paid inside the viewport). I did not eyeball a screenshot either; QA's assertions are the evidence.
- Brand: **pass** on the code I read (`rounded-2xl` rows and panels, `rounded-lg` buttons, `lions-blue` focus rings, no native dialogs; in-form removal needs no confirm because nothing is deleted).
- Email: **pass.** Deny-by-default held (`blocked_non_production`), no durable claim added.

## Follow-Ups (each gets its own work-log entry or release-prep line)

1. **iPhone check on the member form, after deploy (owner: user or orchestrator, before telling members).** The old member input accepted only PDF, JPEG and PNG, which makes iOS convert a library HEIC to JPEG before the page sees it. The new input also lists `.heic` and `.heif`, which I believe (not measured) lets iOS hand the HEIC original to the page, so the in-browser WASM converter runs on the phone for each file, one at a time, up to 20. The converter is the same one the admin form uses and its spec passes, but the member form with a real iPhone and several photos is exactly the holiday-party case and nobody has run it. Try three photos from the library plus one PDF. **If it is slow or fails, the fallback is a one-line change: drop `.heic,.heif` from the member input's `accept` so iOS transcodes again.** Phase 5 flagged the same check.
2. **Production read after deploy (orchestrator, counts only, `branchId` explicit).** `SELECT count(*) FROM ledger_reimbursements` should equal the number of requests with exactly one receipt row (expected 10 requests, 10 receipt rows as of the Phase 1 read, plus anything submitted since) and no request with zero rows. A mismatch means the backfill needs a replay, not a hand fix.
3. **The ten existing holiday-party requests stay ten.** Nothing merges them. The treasurer can pay them as they are, or reject nine with a reason and ask the member to resubmit one request with ten receipts. Tell the treasurer which before the next deploy announcement.
4. **Optional, Later: B-232 (above), bind uploads to the uploader.** Next free backlog id is B-232.
5. **Release prep (orchestrator or tech-lead):** release notes and version bump (the draft is in Phase 3; this is a minor, v1.107.0, since `package.json` is still 1.106.4), the CLAUDE.md edit below, DECISION-132 and the DECISION-106 status line, and delete the unused "Phase 4 — Implementation" template stub in this work-log (lines under the 4c section: "Files Created ... Implementer Notes").
6. **Test gap worth knowing about, not blocking:** this repo has no jsdom, so "second upload starts only after the first resolves" and "Remove aborts an in-flight upload" are held by reducer tests and a source scan; QA's browser run exercised them live. A future change to the field component should re-run `e2e/member-reimbursement-multiple-receipts.spec.ts`.

## CLAUDE.md "Expense Reimbursements" bullet: text to add (orchestrator or tech-lead applies; I did not edit CLAUDE.md)

Append to the end of the existing "Expense Reimbursements" bullet:

> **Several receipts per request (v1.107.0, DECISION-132):** a request carries one total, one description, one optional cause and **1 to 20 receipts**, held in `ledger_reimbursement_receipts` (FK named `ledger_reimb_receipts_reimbursement_fk`, unique on `(reimbursement_id, storage_key)`, read `ORDER BY sort_order, id`; no global unique on the key, no FK to the byte store, no key-format CHECK). **No partial payment:** a request with a non-reimbursable receipt is rejected and resubmitted (per-receipt amounts are B-228). **The paid ledger expense never copies a receipt key**; it stays linked through `ledger_reimbursements.ledger_transaction_id`, because the transaction edit route deletes replaced receipt bytes and a copied key would let it destroy the request's file. `src/lib/ledger-reimbursement-receipts.ts` is the only module that touches the child table or the legacy column (source-scan-tested; the reimbursement row type omits the legacy key). **One-release compatibility (removed by B-229):** `ledger_reimbursements.receipt_storage_key` is nullable, a request with zero receipt rows shows the legacy key as one synthetic receipt served only by `/receipt`, create and replace dual-write the first key, and POST/PATCH still accept the single `receiptStorageKey` field. Migration 0118's backfill is guarded on "request has no receipt rows" (never on the key) and sits inside a column-exists block; keep both guards when the column is dropped. **Pay guard:** `pay` reads the receipt fingerprint (ordered receipt ids) BEFORE the request row, then in the transaction locks the request row `FOR UPDATE` and re-reads the fingerprint in a later statement; any difference is the existing stale 409. Every receipt-set writer locks the request row first. Submit and PATCH verify every key with `ReceiptStorage.existingKeys()` (batch, key column only); that is a typo guard, **not a security boundary**: keys are not bound to the uploader and an unguessable UUID is the only protection (accepted residual, same as before the change; B-232 proposed). Lists carry `ReceiptRef = { id, displayName, sortOrder, available }` and never a key; the per-receipt routes resolve ownership and belonging in one query with one identical 404. The browser prepares (shrink, HEIC via WASM) and uploads each file as it is picked, one at a time, through `src/lib/receipt-upload-client.ts`; `receiptResponse()` is the one bytes-streaming response for the four reimbursement receipt routes (B-231 migrates the other two). The treasurer and board emails carry "Receipts: N attached" with no attachment or file link; still not a durable-claim path.

## DECISION-132: move to Resolved

**Yes, move it to Resolved**, and drop "Proposed" from the amended Status line on DECISION-106. I re-read each factual sentence against QA's established list: the table shape and FK name (item 1), no key on the transaction (item 2), the legacy fallback, dual-write and request-side compat (item 3), the replay-safe backfill (item 4, replayed twice with the resurrection check), `existingKeys` and the `available` flag (item 6), `receiptResponse` used by exactly the four reimbursement routes (item 7), and the emails (item 8) are all observed. One caveat to keep in the text: item 5's claim that reading the fingerprint first closes the window is held by the call-order unit tests and the live `expectedUpdatedAt` and fingerprint 409s; a write landing between the two reads cannot be timed from outside, so that sentence is reasoned and unit-tested, not reproduced live. Suggested edit to item 5: end it with "(the ordering is pinned by call-order unit tests; the race itself is not reproduced live)".

## Red Flags

None.

## Outputs

- `/Users/cshenso/git/westervillelions/docs/work-log/2026-12-21-reimbursement-multiple-receipts.md` (this section and the status row).
- No code, CLAUDE.md, `docs/decisions.md` or `docs/backlog.md` edits; protected user files untouched.

