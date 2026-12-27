/**
 * Server-only Bank Reconciliation (inc2) query helpers.
 *
 * Mirrors ledger-queries.ts's role as the authoritative data-access layer —
 * import in Server Components and API route handlers, never in client
 * components. Kept as a SEPARATE file from ledger-queries.ts per the
 * architect's Phase 2 ruling (docs/work-log/2026-07-21-bank-reconciliation.md
 * §4) — reconciliation is a distinct feature surface built on top of the
 * existing ledger_transactions table, not a rework of it.
 *
 * Session CRUD, bank-line and match reads, the
 * candidate-transaction query, and tie-out assembly for the session detail
 * page all live here. Multi-table ATOMIC writes (session close, reopen,
 * create-transaction-from-bank-line) are NOT implemented in this file —
 * every reconciliation write takes the session lock and lives in
 * reconciliation-writes.ts (DECISION-135), composing the read helpers below
 * with its own transaction handle. discardOpenSession is the one exception.
 *
 * Key invariants carried over from ledger-queries.ts:
 *   - All parameterized via Drizzle — no string interpolation.
 *   - date columns are 'YYYY-MM-DD' strings in JS, not Date objects.
 *   - No N+1 queries — list/detail queries join in a single pass.
 */

import { db } from "@/lib/db";
import {
  ledgerReconciliationSessions,
  ledgerBankLines,
  ledgerReconciliationMatches,
  ledgerBankAccounts,
  ledgerEntities,
  ledgerTransactions,
  ledgerAuditLog,
  type LedgerReconciliationSession,
  type LedgerBankLine,
  type LedgerReconciliationMatch,
} from "@/lib/db/schema";
import { eq, and, isNull, inArray, desc, asc, gte, sql, type SQL } from "drizzle-orm";
import type { ExistingSessionPeriod, OutOfPeriodStatus } from "@/lib/reconciliation";
import { sweepCopyCount } from "@/lib/ledger-sweep-link";
import type { PrefillHistoryRow } from "@/lib/reconciliation-prefill";
import type { SuggestRow } from "@/lib/reconciliation-suggest";

/** `db` or a transaction handle. Reads inside a locked write MUST pass `tx`. */
type ReadExecutor = Pick<typeof db, "select">;
import { classifyOutOfPeriodLines } from "@/lib/reconciliation";

// ---------------------------------------------------------------------------
// Session list (audit-trail view)
// ---------------------------------------------------------------------------

export type ReconciliationSessionListRow = {
  id: string;
  bankAccountId: string;
  bankAccountName: string;
  entitySlug: string;
  statementPeriodStart: string;
  statementPeriodEnd: string;
  openingBalanceCents: number | null;
  closingBalanceCents: number | null;
  status: string;
  uploadedAt: Date | null;
  csvRowCount: number | null;
  closedAt: Date | null;
  /** Latest in-period posting date held, or null. */
  loadedThrough: string | null;
};

/**
 * Lists reconciliation sessions, newest statement period first. Optional
 * filters: entityId, bankAccountId, status ('open' | 'closed'). Powers the
 * `/admin/ledger/reconciliation` list page.
 */
export async function getReconciliationSessions(opts?: {
  entityId?: string;
  bankAccountId?: string;
  status?: string;
}): Promise<ReconciliationSessionListRow[]> {
  const conditions = [];
  if (opts?.bankAccountId) {
    conditions.push(eq(ledgerReconciliationSessions.bankAccountId, opts.bankAccountId));
  }
  if (opts?.status) {
    conditions.push(eq(ledgerReconciliationSessions.status, opts.status));
  }
  if (opts?.entityId) {
    conditions.push(eq(ledgerBankAccounts.entityId, opts.entityId));
  }

  const rows = await db
    .select({
      id: ledgerReconciliationSessions.id,
      bankAccountId: ledgerReconciliationSessions.bankAccountId,
      bankAccountName: ledgerBankAccounts.name,
      entitySlug: ledgerEntities.slug,
      statementPeriodStart: ledgerReconciliationSessions.statementPeriodStart,
      statementPeriodEnd: ledgerReconciliationSessions.statementPeriodEnd,
      openingBalanceCents: ledgerReconciliationSessions.openingBalanceCents,
      closingBalanceCents: ledgerReconciliationSessions.closingBalanceCents,
      status: ledgerReconciliationSessions.status,
      uploadedAt: ledgerReconciliationSessions.uploadedAt,
      csvRowCount: ledgerReconciliationSessions.csvRowCount,
      closedAt: ledgerReconciliationSessions.closedAt,
    })
    .from(ledgerReconciliationSessions)
    .innerJoin(
      ledgerBankAccounts,
      eq(ledgerReconciliationSessions.bankAccountId, ledgerBankAccounts.id),
    )
    .innerJoin(ledgerEntities, eq(ledgerBankAccounts.entityId, ledgerEntities.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(ledgerReconciliationSessions.statementPeriodEnd));

  if (rows.length === 0) return [];

  // One grouped query for every listed session (no N+1).
  const loaded = await db
    .select({
      sessionId: ledgerBankLines.sessionId,
      loadedThrough: sql<string | null>`max(${ledgerBankLines.postingDate})`,
    })
    .from(ledgerBankLines)
    .where(
      and(
        inArray(
          ledgerBankLines.sessionId,
          rows.map((r) => r.id),
        ),
        eq(ledgerBankLines.inStatementPeriod, true),
      ),
    )
    .groupBy(ledgerBankLines.sessionId);
  const loadedBySession = new Map(loaded.map((r) => [r.sessionId, r.loadedThrough]));

  return rows.map((r) => ({ ...r, loadedThrough: loadedBySession.get(r.id) ?? null }));
}

// ---------------------------------------------------------------------------
// Period overlap / gap support
// ---------------------------------------------------------------------------

/**
 * Every existing session (ANY status — open or closed) for a bank account,
 * as `{ id, start, end }` — the exact shape validatePeriodOverlap() and the
 * gap-warning caller need. Ordered by statementPeriodEnd DESC so
 * `result[0]?.end ?? null` is the "most recent prior period end" input to
 * computePeriodGapWarning().
 */
export async function getSessionPeriodsForAccount(
  bankAccountId: string,
): Promise<ExistingSessionPeriod[]> {
  const rows = await db
    .select({
      id: ledgerReconciliationSessions.id,
      start: ledgerReconciliationSessions.statementPeriodStart,
      end: ledgerReconciliationSessions.statementPeriodEnd,
    })
    .from(ledgerReconciliationSessions)
    .where(eq(ledgerReconciliationSessions.bankAccountId, bankAccountId))
    .orderBy(desc(ledgerReconciliationSessions.statementPeriodEnd));

  return rows;
}

// ---------------------------------------------------------------------------
// Session CRUD
// ---------------------------------------------------------------------------

export type CreateReconciliationSessionInput = {
  bankAccountId: string;
  statementPeriodStart: string;
  statementPeriodEnd: string;
  openingBalanceCents: number | null;
  closingBalanceCents: number | null;
};

export async function createReconciliationSession(
  input: CreateReconciliationSessionInput,
): Promise<LedgerReconciliationSession> {
  const [row] = await db
    .insert(ledgerReconciliationSessions)
    .values(input)
    .returning();
  return row;
}

export type ReconciliationSessionDetail = LedgerReconciliationSession & {
  bankAccountName: string;
  bankAccountType: string;
  entitySlug: string;
  entityId: string;
};

/** Fetches one session with its bank account/entity context, for the
 *  session detail page and every route that validates against a sessionId. */
export async function getReconciliationSessionById(
  sessionId: string,
): Promise<ReconciliationSessionDetail | null> {
  const rows = await db
    .select({
      session: ledgerReconciliationSessions,
      bankAccountName: ledgerBankAccounts.name,
      bankAccountType: ledgerBankAccounts.accountType,
      entitySlug: ledgerEntities.slug,
      entityId: ledgerEntities.id,
    })
    .from(ledgerReconciliationSessions)
    .innerJoin(
      ledgerBankAccounts,
      eq(ledgerReconciliationSessions.bankAccountId, ledgerBankAccounts.id),
    )
    .innerJoin(ledgerEntities, eq(ledgerBankAccounts.entityId, ledgerEntities.id))
    .where(eq(ledgerReconciliationSessions.id, sessionId))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    ...row.session,
    bankAccountName: row.bankAccountName,
    bankAccountType: row.bankAccountType,
    entitySlug: row.entitySlug,
    entityId: row.entityId,
  };
}

// ---------------------------------------------------------------------------
// Bank lines
// ---------------------------------------------------------------------------

export type BankLineWithMatch = LedgerBankLine & {
  /** Every transactionId matched to this line. Empty = unmatched. Length is
   *  the "Matched · N" count. Replaces the old singular matchId /
   *  matchedTransactionId fields, which silently hid all-but-one member of a
   *  batch match (a bank line can now be matched to N transactions whose
   *  signed amounts sum to it — DECISION-051). Use
   *  getMatchedTransactionsForSession() for the per-match detail (date,
   *  party, amount, matchId) an expandable UI needs to render this list. */
  matchedTransactionIds: string[];
};

/**
 * All bank lines for a session, each carrying its match state (derived from
 * a LEFT JOIN against ledger_reconciliation_matches — no denormalized status
 * column on ledger_bank_lines, per the "don't fork state" principle).
 *
 * `bank_line_id` is deliberately non-unique (DECISION-036) to support batch
 * matches, so this LEFT JOIN can return multiple rows per bank line — grouped
 * by `line.id` in one JS pass (no new query, no N+1) before returning, so a
 * batch-matched line's FULL set of matched transaction ids is preserved
 * instead of the last-joined row silently overwriting the rest.
 *
 * Ordered by postingDate ascending (bank-statement order), then createdAt and
 * id so rows within a date keep a stable order across repeat uploads;
 * first-seen order is tracked explicitly rather than relying on Map insertion
 * order surviving a re-sort.
 */
export async function getBankLinesForSession(
  sessionId: string,
  executor: ReadExecutor = db,
): Promise<BankLineWithMatch[]> {
  const rows = await executor
    .select({
      line: ledgerBankLines,
      matchedTransactionId: ledgerReconciliationMatches.transactionId,
    })
    .from(ledgerBankLines)
    .leftJoin(
      ledgerReconciliationMatches,
      eq(ledgerReconciliationMatches.bankLineId, ledgerBankLines.id),
    )
    .where(eq(ledgerBankLines.sessionId, sessionId))
    .orderBy(
      asc(ledgerBankLines.postingDate),
      asc(ledgerBankLines.createdAt),
      asc(ledgerBankLines.id),
    );

  const idsByLine = new Map<string, string[]>();
  const lineById = new Map<string, LedgerBankLine>();
  const order: string[] = [];
  for (const r of rows) {
    if (!lineById.has(r.line.id)) {
      lineById.set(r.line.id, r.line);
      order.push(r.line.id);
    }
    if (r.matchedTransactionId) {
      const arr = idsByLine.get(r.line.id) ?? [];
      arr.push(r.matchedTransactionId);
      idsByLine.set(r.line.id, arr);
    }
  }

  return order.map((id) => ({
    ...lineById.get(id)!,
    matchedTransactionIds: idsByLine.get(id) ?? [],
  }));
}

export async function getBankLineById(
  sessionId: string,
  bankLineId: string,
): Promise<LedgerBankLine | null> {
  const rows = await db
    .select()
    .from(ledgerBankLines)
    .where(and(eq(ledgerBankLines.id, bankLineId), eq(ledgerBankLines.sessionId, sessionId)))
    .limit(1);
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Candidate transactions for matching
// ---------------------------------------------------------------------------

export type CandidateTransactionRow = {
  id: string;
  txnDate: string;
  flow: string;
  amountCents: number;
  party: string | null;
  memo: string | null;
  checkNumber: string | null;
  paymentMethod: string | null;
  /**
   * B-172 Inc 2b (B12): the batch a Foundation sweep copy belongs to (its leg's
   * id), null for every other row. The match picker groups on it.
   */
  sweepLegTxnId: string | null;
};

/** A candidate plus the size of its sweep batch (all copies, matched or not). */
export type CandidateForMatching = CandidateTransactionRow & {
  /** 0 when the row is not a sweep copy. */
  sweepBatchSize: number;
};

/**
 * Candidate posted transactions for manual matching against a bank line:
 * `bankAccountId` matches this session's account, `reconciled = false`, and
 * not already matched in ANY session (LEFT JOIN against
 * ledger_reconciliation_matches, WHERE match row IS NULL).
 *
 * NULL `checkNumber` is an ordinary, expected case here (inc1 Phase 6 note)
 * — never filtered out.
 */
export async function getCandidateTransactionsForMatching(
  bankAccountId: string,
  executor: ReadExecutor = db,
): Promise<CandidateForMatching[]> {
  const rows = await executor
    .select({
      id: ledgerTransactions.id,
      txnDate: ledgerTransactions.txnDate,
      flow: ledgerTransactions.flow,
      amountCents: ledgerTransactions.amountCents,
      party: ledgerTransactions.party,
      memo: ledgerTransactions.memo,
      checkNumber: ledgerTransactions.checkNumber,
      paymentMethod: ledgerTransactions.paymentMethod,
      sweepLegTxnId: ledgerTransactions.sweepLegTxnId,
      // The outer column is hand-qualified on purpose: unqualified it would bind
      // to the subquery's own alias and count every copy in the ledger.
      sweepBatchSize: sweepCopyCount(
        sql`"ledger_transactions"."sweep_leg_txn_id"`,
      ) as SQL<number>,
    })
    .from(ledgerTransactions)
    .leftJoin(
      ledgerReconciliationMatches,
      eq(ledgerReconciliationMatches.transactionId, ledgerTransactions.id),
    )
    .where(
      and(
        eq(ledgerTransactions.bankAccountId, bankAccountId),
        eq(ledgerTransactions.status, "posted"),
        eq(ledgerTransactions.reconciled, false),
        isNull(ledgerReconciliationMatches.id),
      ),
    )
    .orderBy(asc(ledgerTransactions.txnDate));

  return rows;
}

export type MatchedTransactionRow = CandidateTransactionRow & {
  matchId: string;
  bankLineId: string;
  /** The entry's current status and account: Close re-checks both. */
  status: string;
  bankAccountId: string | null;
};

/**
 * Every matched transaction for a session, one row per match, joined with
 * enough transaction detail (date/party/amount/etc.) to render Flow 2's
 * expandable "Matched · N" list and drive its per-row Unmatch action
 * (DECISION-051 — new helper, not previously named in Phase 1/2). Neither
 * `BankLineWithMatch.matchedTransactionIds` (ids only) nor
 * `getCandidateTransactionsForMatching()` (deliberately EXCLUDES already-
 * matched rows) can supply this on their own.
 *
 * One query for the whole session (no N+1) — group client-side by
 * `bankLineId` to build each line's match list.
 */
export async function getMatchedTransactionsForSession(
  sessionId: string,
  executor: ReadExecutor = db,
): Promise<MatchedTransactionRow[]> {
  const rows = await executor
    .select({
      matchId: ledgerReconciliationMatches.id,
      bankLineId: ledgerReconciliationMatches.bankLineId,
      id: ledgerTransactions.id,
      txnDate: ledgerTransactions.txnDate,
      flow: ledgerTransactions.flow,
      amountCents: ledgerTransactions.amountCents,
      party: ledgerTransactions.party,
      memo: ledgerTransactions.memo,
      checkNumber: ledgerTransactions.checkNumber,
      paymentMethod: ledgerTransactions.paymentMethod,
      sweepLegTxnId: ledgerTransactions.sweepLegTxnId,
      status: ledgerTransactions.status,
      bankAccountId: ledgerTransactions.bankAccountId,
    })
    .from(ledgerReconciliationMatches)
    .innerJoin(
      ledgerTransactions,
      eq(ledgerTransactions.id, ledgerReconciliationMatches.transactionId),
    )
    .where(eq(ledgerReconciliationMatches.sessionId, sessionId));
  return rows;
}

// ---------------------------------------------------------------------------
// Suggested matches and prefill (DECISION-136)
// ---------------------------------------------------------------------------

/** In-period rows of every session on the account that have no match row. */
export async function getUnmatchedRowsForAccount(
  bankAccountId: string,
  executor: ReadExecutor = db,
): Promise<SuggestRow[]> {
  return executor
    .select({
      id: ledgerBankLines.id,
      sessionId: ledgerBankLines.sessionId,
      postingDate: ledgerBankLines.postingDate,
      amountCents: ledgerBankLines.amountCents,
      checkOrSlipNumber: ledgerBankLines.checkOrSlipNumber,
      inStatementPeriod: ledgerBankLines.inStatementPeriod,
      notInLatest: ledgerBankLines.notInLatest,
    })
    .from(ledgerBankLines)
    .leftJoin(
      ledgerReconciliationMatches,
      eq(ledgerReconciliationMatches.bankLineId, ledgerBankLines.id),
    )
    .where(
      and(
        eq(ledgerBankLines.bankAccountId, bankAccountId),
        eq(ledgerBankLines.inStatementPeriod, true),
        isNull(ledgerReconciliationMatches.id),
      ),
    );
}

/**
 * One row per (matched in-period bank row, matched entry) on the account since
 * `since`. Bounded by date, never LIMIT, and nothing about the entry is filtered
 * here: either could make a two-entry match look like a one-entry match.
 */
export async function getPrefillHistory(
  bankAccountId: string,
  since: string,
): Promise<PrefillHistoryRow[]> {
  return db
    .select({
      bankLineId: ledgerBankLines.id,
      postingDate: ledgerBankLines.postingDate,
      amountCents: ledgerBankLines.amountCents,
      description: ledgerBankLines.description,
      rawType: ledgerBankLines.rawType,
      matchedAt: ledgerReconciliationMatches.createdAt,
      fundId: ledgerTransactions.fundId,
      categoryId: ledgerTransactions.categoryId,
      transferGroupId: ledgerTransactions.transferGroupId,
      sweepLegTxnId: ledgerTransactions.sweepLegTxnId,
    })
    .from(ledgerBankLines)
    .innerJoin(
      ledgerReconciliationMatches,
      eq(ledgerReconciliationMatches.bankLineId, ledgerBankLines.id),
    )
    .innerJoin(
      ledgerTransactions,
      eq(ledgerTransactions.id, ledgerReconciliationMatches.transactionId),
    )
    .where(
      and(
        eq(ledgerBankLines.bankAccountId, bankAccountId),
        eq(ledgerBankLines.inStatementPeriod, true),
        gte(ledgerBankLines.postingDate, since),
      ),
    );
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

export async function getMatchForBankLine(
  bankLineId: string,
): Promise<LedgerReconciliationMatch | null> {
  const rows = await db
    .select()
    .from(ledgerReconciliationMatches)
    .where(eq(ledgerReconciliationMatches.bankLineId, bankLineId))
    .limit(1);
  return rows[0] ?? null;
}

/** transactionId is UNIQUE on this table (forever — DECISION-036), so at
 *  most one row can ever match. Used by the /match route to enforce "this
 *  book row hasn't already cleared against a different bank line." */
export async function getMatchForTransaction(
  transactionId: string,
): Promise<LedgerReconciliationMatch | null> {
  const rows = await db
    .select()
    .from(ledgerReconciliationMatches)
    .where(eq(ledgerReconciliationMatches.transactionId, transactionId))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Of the given ledger transaction ids, the ones matched to a bank line in ANY
 * reconciliation session (open or closed). ONE query; an empty list makes none.
 * Used by void of an itemized sweep batch (a matched leg or copy blocks it) and
 * by the sweep's in-the-bank rule (`not_in_bank`, DECISION-133), and by the
 * detail's `bankStatus`.
 * `executor` is `db` or a transaction handle.
 */
export async function listMatchedTransactionIds(
  executor: Pick<typeof db, "select">,
  transactionIds: readonly string[],
): Promise<Set<string>> {
  const ids = [...new Set(transactionIds)];
  if (ids.length === 0) return new Set();
  const rows = await executor
    .select({ transactionId: ledgerReconciliationMatches.transactionId })
    .from(ledgerReconciliationMatches)
    .where(inArray(ledgerReconciliationMatches.transactionId, ids));
  return new Set(rows.map((r) => r.transactionId));
}

// ---------------------------------------------------------------------------
// Tie-out assembly (session detail page)
// ---------------------------------------------------------------------------

export type TieOutAssembly = {
  /** Signed amountCents of every MATCHED, in-period bank line — feed directly
   *  into computeTieOut()'s matchedLineAmountsCents. */
  matchedLineAmountsCents: number[];
  /** Every in-period bank line with no match yet — feeds both the close
   *  route's "N bank lines still unmatched" gate and the detail page's
   *  unmatchedInPeriodCount tie-out field. */
  unmatchedInPeriodBankLineIds: string[];
};

/**
 * Assembles the raw counts/sums computeTieOut() needs for a session, in a
 * single pass over the session's bank lines (no N+1): which in-period lines
 * are matched (their signed amounts) vs. unmatched (their ids).
 *
 * Out-of-period lines are excluded entirely from both lists — they're never
 * part of "this session's" close gate or tie-out sum (design doc Edge Cases).
 *
 * `bank_line_id` is deliberately non-unique (DECISION-036) — a batch-matched
 * line fans out to N joined rows, one per match. This groups by `line.id`
 * FIRST (one JS pass over the same single query, no new query/N+1) so a
 * batch-matched line's amount is pushed into matchedLineAmountsCents EXACTLY
 * ONCE, regardless of whether it has 1 or 6 matches — the earlier per-row
 * reduction here would silently N-times-inflate the "cleared" sum the whole
 * "opening + cleared = closing" tie-out gate depends on.
 */
export async function getTieOutAssembly(sessionId: string): Promise<TieOutAssembly> {
  const rows = await db
    .select({
      id: ledgerBankLines.id,
      amountCents: ledgerBankLines.amountCents,
      matchedTransactionId: ledgerReconciliationMatches.transactionId,
    })
    .from(ledgerBankLines)
    .leftJoin(
      ledgerReconciliationMatches,
      eq(ledgerReconciliationMatches.bankLineId, ledgerBankLines.id),
    )
    .where(and(eq(ledgerBankLines.sessionId, sessionId), eq(ledgerBankLines.inStatementPeriod, true)));

  const seenLineIds = new Set<string>();
  const lineAmountById = new Map<string, number>();
  const matchedLineIds = new Set<string>();

  for (const row of rows) {
    if (!seenLineIds.has(row.id)) {
      seenLineIds.add(row.id);
      lineAmountById.set(row.id, row.amountCents);
    }
    if (row.matchedTransactionId) matchedLineIds.add(row.id);
  }

  const matchedLineAmountsCents: number[] = [];
  const unmatchedInPeriodBankLineIds: string[] = [];
  for (const lineId of seenLineIds) {
    if (matchedLineIds.has(lineId)) {
      matchedLineAmountsCents.push(lineAmountById.get(lineId)!);
    } else {
      unmatchedInPeriodBankLineIds.push(lineId);
    }
  }

  return { matchedLineAmountsCents, unmatchedInPeriodBankLineIds };
}

// ---------------------------------------------------------------------------
// Reopen-ordering rule
// ---------------------------------------------------------------------------

export type BlockingSession = {
  id: string;
  statementPeriodStart: string;
  statementPeriodEnd: string;
};

/**
 * Finds a CLOSED session on the same bank account with a later statement
 * period end — the reopen route's ordering rule: an earlier period cannot be
 * reopened while a later period is already closed on top of it.
 */
export async function getLaterClosedSessionForAccount(
  bankAccountId: string,
  statementPeriodEnd: string,
  executor: ReadExecutor = db,
): Promise<BlockingSession | null> {
  const rows = await executor
    .select({
      id: ledgerReconciliationSessions.id,
      statementPeriodStart: ledgerReconciliationSessions.statementPeriodStart,
      statementPeriodEnd: ledgerReconciliationSessions.statementPeriodEnd,
    })
    .from(ledgerReconciliationSessions)
    .where(
      and(
        eq(ledgerReconciliationSessions.bankAccountId, bankAccountId),
        eq(ledgerReconciliationSessions.status, "closed"),
      ),
    )
    .orderBy(asc(ledgerReconciliationSessions.statementPeriodEnd));

  // Filter in JS (date-string comparison) rather than a Drizzle `gt()` against
  // a `date` column bound — keeps this consistent with the rest of the file's
  // plain-string date handling and avoids a second round trip for the common
  // case (few sessions per account).
  const blocking = rows.find((r) => r.statementPeriodEnd > statementPeriodEnd);
  return blocking ?? null;
}

/**
 * EVERY closed session on the account with a later statement period end,
 * NEWEST FIRST (DECISION-113 X8). `getLaterClosedSessionForAccount` returns the
 * EARLIEST such session, but a reopen is refused while ANY later session is
 * closed, so that first name is itself not reopenable; the move dialog's
 * checklist needs the whole list, newest first ("reopen this one first").
 * `getLaterClosedSessionForAccount` is deliberately left alone.
 */
export async function listLaterClosedSessionsForAccount(
  bankAccountId: string,
  statementPeriodEnd: string,
): Promise<BlockingSession[]> {
  const rows = await db
    .select({
      id: ledgerReconciliationSessions.id,
      statementPeriodStart: ledgerReconciliationSessions.statementPeriodStart,
      statementPeriodEnd: ledgerReconciliationSessions.statementPeriodEnd,
    })
    .from(ledgerReconciliationSessions)
    .where(
      and(
        eq(ledgerReconciliationSessions.bankAccountId, bankAccountId),
        eq(ledgerReconciliationSessions.status, "closed"),
      ),
    )
    .orderBy(desc(ledgerReconciliationSessions.statementPeriodEnd));
  // Date-string comparison in JS, consistent with getLaterClosedSessionForAccount.
  return rows.filter((r) => r.statementPeriodEnd > statementPeriodEnd);
}

// ---------------------------------------------------------------------------
// Discard an open session
// ---------------------------------------------------------------------------

export type DiscardSessionResult =
  | { outcome: "discarded"; sessionId: string; bankLineCount: number; matchCount: number }
  | { outcome: "not_found" }
  | { outcome: "not_open" }
  | { outcome: "requires_manage" };

/**
 * Hard-delete an OPEN reconciliation session, its bank lines and its match
 * links (FK cascades), and write one `ledger_audit_log` row, all in one
 * transaction (docs/work-log/2026-10-01-discard-reconciliation-session.md).
 *
 * THE INVARIANT: the `status = 'open'` predicate lives INSIDE the DELETE
 * statement, never in a read-then-delete. `ledger_transactions.reconciled_session_id`
 * is `ON DELETE SET NULL` (DECISION-036); hard-deleting a CLOSED session would
 * leave every transaction it cleared with `reconciled = true` and a nulled
 * provenance pointer, so a later reopen could never find or revert them, and
 * nothing would error. Do not "simplify" this into a check in the caller.
 * The `reopened_at IS NULL` clause for non-managers gets the same atomicity
 * for the two-key rule.
 *
 * The first statement locks the session row (DECISION-135 lock order: session,
 * then ledger transactions, then bank lines and matches), so the counts in the
 * audit row cannot change under a concurrent upload or match.
 *
 * Never writes `ledger_transactions`. Audit row carries counts only, never
 * bank-line descriptions.
 */
export async function discardOpenSession(input: {
  sessionId: string;
  actorUserId: string;
  canManage: boolean;
}): Promise<DiscardSessionResult> {
  const { sessionId, actorUserId, canManage } = input;
  const S = ledgerReconciliationSessions;

  return db.transaction(async (tx) => {
    await tx.select({ id: S.id }).from(S).where(eq(S.id, sessionId)).for("update");

    const [lineRow] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(ledgerBankLines)
      .where(eq(ledgerBankLines.sessionId, sessionId));
    const [matchRow] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(ledgerReconciliationMatches)
      .where(eq(ledgerReconciliationMatches.sessionId, sessionId));
    const bankLineCount = lineRow?.n ?? 0;
    const matchCount = matchRow?.n ?? 0;

    const conds = [eq(S.id, sessionId), eq(S.status, "open")];
    if (!canManage) conds.push(isNull(S.reopenedAt));
    const deletedRows = await tx.delete(S).where(and(...conds)).returning();

    if (deletedRows.length === 0) {
      const [existing] = await tx
        .select({ status: S.status, reopenedAt: S.reopenedAt })
        .from(S)
        .where(eq(S.id, sessionId))
        .limit(1);
      if (!existing) return { outcome: "not_found" as const };
      if (existing.status !== "open") return { outcome: "not_open" as const };
      return { outcome: "requires_manage" as const };
    }

    const deleted = deletedRows[0];
    const [account] = await tx
      .select({ name: ledgerBankAccounts.name })
      .from(ledgerBankAccounts)
      .where(eq(ledgerBankAccounts.id, deleted.bankAccountId))
      .limit(1);
    const accountName = account?.name ?? "unknown account";

    await tx.insert(ledgerAuditLog).values({
      actorUserId,
      action: "reconciliation_session_discarded",
      targetCategoryId: null,
      targetTransactionId: null,
      before: JSON.stringify({
        bankAccountId: deleted.bankAccountId,
        statementPeriodStart: deleted.statementPeriodStart,
        statementPeriodEnd: deleted.statementPeriodEnd,
        openingBalanceCents: deleted.openingBalanceCents,
        closingBalanceCents: deleted.closingBalanceCents,
        status: "open",
        csvFilename: deleted.csvFilename,
        csvRowCount: deleted.csvRowCount,
        bankLineCount,
        matchCount,
        reopened: deleted.reopenedAt !== null,
      }),
      after: null,
      details: `Discarded open session for ${accountName} ${deleted.statementPeriodStart} to ${deleted.statementPeriodEnd}: ${bankLineCount} statement lines, ${matchCount} matches removed`,
    });

    return { outcome: "discarded" as const, sessionId, bankLineCount, matchCount };
  });
}

/**
 * For each out-of-period bank line of a session: is it reconciled in another
 * session, sitting unmatched in another session's period, or in no session's
 * period at all (2026-12-03; see classifyOutOfPeriodLines). Three queries, no
 * N+1. Returned as a plain object so the page can hand it to the client grid.
 */
export async function getOutOfPeriodStatuses(
  sessionId: string,
  bankAccountId: string,
): Promise<Record<string, OutOfPeriodStatus>> {
  const outOfPeriod = await db
    .select({
      id: ledgerBankLines.id,
      postingDate: ledgerBankLines.postingDate,
      description: ledgerBankLines.description,
      amountCents: ledgerBankLines.amountCents,
      checkOrSlipNumber: ledgerBankLines.checkOrSlipNumber,
    })
    .from(ledgerBankLines)
    .where(and(eq(ledgerBankLines.sessionId, sessionId), eq(ledgerBankLines.inStatementPeriod, false)));
  if (outOfPeriod.length === 0) return {};

  const dates = outOfPeriod.map((l) => l.postingDate).sort();
  const elsewhere = await db
    .select({
      id: ledgerBankLines.id,
      postingDate: ledgerBankLines.postingDate,
      description: ledgerBankLines.description,
      amountCents: ledgerBankLines.amountCents,
      checkOrSlipNumber: ledgerBankLines.checkOrSlipNumber,
      sessionId: ledgerBankLines.sessionId,
      periodStart: ledgerReconciliationSessions.statementPeriodStart,
      matched: sql<boolean>`exists (select 1 from ${ledgerReconciliationMatches} where ${ledgerReconciliationMatches.bankLineId} = ${ledgerBankLines.id})`,
    })
    .from(ledgerBankLines)
    .innerJoin(ledgerReconciliationSessions, eq(ledgerReconciliationSessions.id, ledgerBankLines.sessionId))
    .where(
      and(
        eq(ledgerBankLines.bankAccountId, bankAccountId),
        eq(ledgerBankLines.inStatementPeriod, true),
        sql`${ledgerBankLines.sessionId} <> ${sessionId}`,
        sql`${ledgerBankLines.postingDate} between ${dates[0]} and ${dates[dates.length - 1]}`,
      ),
    );

  const closedPeriods = await db
    .select({
      start: ledgerReconciliationSessions.statementPeriodStart,
      end: ledgerReconciliationSessions.statementPeriodEnd,
    })
    .from(ledgerReconciliationSessions)
    .where(
      and(
        eq(ledgerReconciliationSessions.bankAccountId, bankAccountId),
        eq(ledgerReconciliationSessions.status, "closed"),
      ),
    );

  return Object.fromEntries(classifyOutOfPeriodLines(outOfPeriod, elsewhere, closedPeriods));
}
