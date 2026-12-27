/**
 * Every transactional write to a reconciliation session (DECISION-135). Server
 * only. discardOpenSession (reconciliation-queries.ts) is the one exception and
 * follows the same order.
 *
 * LOCK ORDER, everywhere:
 *   1. the session row, FOR UPDATE, first statement, no joins;
 *   2. ledger_transactions rows, ascending id, FOR UPDATE;
 *   3. bank-line and match writes.
 * Status and the reopened rule are read from the LOCKED row, and everything a
 * decision depends on is read after its lock, in a later statement, through
 * `tx` (never `db`: a second connection reads stale and can exhaust the pool).
 * No ledger edit route takes a session lock, and none may be added.
 *
 * A plain `return` inside db.transaction COMMITS. Every refusal below is
 * returned before the first write; the one that can follow a write throws.
 * (confirmSuggestions reports skipped pairs beside the ones it did write: that
 * partial success is meant to commit.)
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  ledgerBankAccounts,
  ledgerBankLines,
  ledgerReconciliationMatches,
  ledgerReconciliationSessions,
  ledgerTransactions,
  type LedgerReconciliationSession,
} from "@/lib/db/schema";
import { recordLedgerAuditNote } from "@/lib/ledger-audit";
import {
  formatBankDollars,
  isRemovableLine,
  type CloseBlocker,
  type ConfirmSkipReason,
  type ConfirmSuggestionsResponse,
  type ParsedChaseRow,
  type SaveBalancesBody,
  type SaveBalancesResponse,
  type SuggestionPair,
  type UploadResponse,
  type WrongAccountReason,
} from "@/lib/reconciliation";
import { closeBlockers } from "@/lib/reconciliation-close";
import {
  getBankLinesForSession,
  getCandidateTransactionsForMatching,
  getLaterClosedSessionForAccount,
  getMatchedTransactionsForSession,
  getUnmatchedRowsForAccount,
  listMatchedTransactionIds,
  type BlockingSession,
} from "@/lib/reconciliation-queries";
import { suggestMatches } from "@/lib/reconciliation-suggest";
import { planUpload, suspectWrongAccount } from "@/lib/reconciliation-upload";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const S = ledgerReconciliationSessions;
const T = ledgerTransactions;
const L = ledgerBankLines;
const M = ledgerReconciliationMatches;

export type CommonOutcome = { outcome: "not_found" } | { outcome: "try_again" };
type OpenOutcome = CommonOutcome | { outcome: "not_open" };

/** A refusal discovered after a write: thrown so the transaction rolls back. */
class LineGoneRollback extends Error {}

/** Postgres error code, unwrapping Drizzle's `.cause`. */
function pgErrorCode(err: unknown): string | undefined {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
}

export async function lockSession(
  tx: Tx,
  sessionId: string,
): Promise<LedgerReconciliationSession | null> {
  const [row] = await tx.select().from(S).where(eq(S.id, sessionId)).for("update");
  return row ?? null;
}

/** One transaction; a deadlock victim (nothing written) becomes "try_again". */
export async function runSessionWrite<R>(
  fn: (tx: Tx) => Promise<R>,
): Promise<R | { outcome: "try_again" }> {
  try {
    return await db.transaction(fn);
  } catch (err) {
    if (pgErrorCode(err) === "40P01") return { outcome: "try_again" };
    throw err;
  }
}

/** Runs `fn` holding the lock of a session that is currently open. */
function onOpenSession<R>(
  sessionId: string,
  fn: (tx: Tx, session: LedgerReconciliationSession) => Promise<R>,
): Promise<R | OpenOutcome> {
  return runSessionWrite<R | OpenOutcome>(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!session) return { outcome: "not_found" };
    if (session.status !== "open") return { outcome: "not_open" };
    return fn(tx, session);
  });
}

async function readLine(tx: Tx, sessionId: string, lineId: string) {
  const [line] = await tx
    .select()
    .from(L)
    .where(and(eq(L.id, lineId), eq(L.sessionId, sessionId)));
  return line ?? null;
}

function readLineMatches(tx: Tx, bankLineId: string) {
  return tx.select({ transactionId: M.transactionId }).from(M).where(eq(M.bankLineId, bankLineId));
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

export type ApplyUploadOutcome =
  | OpenOutcome
  | { outcome: "wrong_account"; reason: WrongAccountReason }
  | { outcome: "applied"; result: UploadResponse };

/** Merges one parsed file into the session. Parse BEFORE calling. */
export async function applyUpload(input: {
  sessionId: string;
  rows: ParsedChaseRow[];
  pendingCount: number;
  filename: string;
  confirmAccount: boolean;
}): Promise<ApplyUploadOutcome> {
  const { sessionId, rows, pendingCount, filename, confirmAccount } = input;

  return onOpenSession<ApplyUploadOutcome>(sessionId, async (tx, session) => {
    const [account] = await tx
      .select({ last4: ledgerBankAccounts.last4 })
      .from(ledgerBankAccounts)
      .where(eq(ledgerBankAccounts.id, session.bankAccountId));
    const stored = await getBankLinesForSession(sessionId, tx);

    if (!confirmAccount) {
      const reason = suspectWrongAccount({
        filename,
        accountLast4: account?.last4 ?? null,
        rows,
        stored,
      });
      if (reason) return { outcome: "wrong_account", reason };
    }

    const plan = planUpload({
      stored,
      rows,
      periodStart: session.statementPeriodStart,
      periodEnd: session.statementPeriodEnd,
    });

    // No onConflictDoNothing: under the lock a conflict is a planner bug, and
    // silently dropping a money row is worse than a 500.
    if (plan.inserts.length > 0) {
      await tx.insert(L).values(
        plan.inserts.map((row) => ({
          ...row,
          sessionId,
          bankAccountId: session.bankAccountId,
        })),
      );
    }
    if (plan.flagIds.length > 0) {
      await tx.update(L).set({ notInLatest: true }).where(inArray(L.id, plan.flagIds));
    }
    if (plan.unflagIds.length > 0) {
      await tx.update(L).set({ notInLatest: false }).where(inArray(L.id, plan.unflagIds));
    }

    const now = new Date();
    await tx
      .update(S)
      .set({
        // An older file cannot show the end of the month, so it must not count as
        // the upload made after the period ended (closeBlockers reads uploadedAt).
        ...(plan.olderFile
          ? {}
          : {
              uploadedAt: now,
              csvFilename: filename.slice(0, 255),
              csvRowCount: rows.length,
            }),
        ...(plan.bankBalance
          ? { bankBalanceCents: plan.bankBalance.cents, bankBalanceDate: plan.bankBalance.date }
          : {}),
        updatedAt: now,
      })
      .where(eq(S.id, sessionId));

    return {
      outcome: "applied",
      result: {
        sessionId,
        rowsInFile: rows.length,
        added: plan.inserts.length,
        alreadyLoaded: plan.alreadyLoaded,
        markedNotInFile: plan.flaggedCount,
        pendingNotLoaded: pendingCount,
        olderFile: plan.olderFile,
        noneInPeriod: plan.noneInPeriod,
        loadedThrough: plan.loadedThrough,
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------

export type SaveBalancesOutcome =
  | OpenOutcome
  | { outcome: "manage_required" }
  | { outcome: "saved"; result: SaveBalancesResponse };

const BALANCE_KEYS = ["openingBalanceCents", "closingBalanceCents"] as const;

/** An absent key is unchanged; null clears. Changing a value that had already
 *  been entered writes one audit row; the first entry writes none. */
export async function saveBalances(input: {
  sessionId: string;
  actorUserId: string;
  canManage: boolean;
  patch: SaveBalancesBody;
}): Promise<SaveBalancesOutcome> {
  const { sessionId, actorUserId, canManage, patch } = input;

  return onOpenSession<SaveBalancesOutcome>(sessionId, async (tx, session) => {
    if (session.reopenedAt !== null && !canManage) return { outcome: "manage_required" };

    const set: SaveBalancesBody = {};
    const before: SaveBalancesBody = {};
    for (const key of BALANCE_KEYS) {
      const next = patch[key];
      if (next === undefined || next === session[key]) continue;
      set[key] = next;
      before[key] = session[key];
    }
    const changed = BALANCE_KEYS.filter((key) => key in set);

    if (changed.length > 0) {
      await tx
        .update(S)
        .set({ ...set, updatedAt: new Date() })
        .where(eq(S.id, sessionId));

      if (changed.some((key) => before[key] !== null)) {
        const money = (cents: number | null | undefined) =>
          typeof cents === "number" ? formatBankDollars(cents) : "blank";
        const parts = changed.map(
          (key) =>
            `${key === "openingBalanceCents" ? "opening" : "closing"} balance ${money(before[key])} to ${money(set[key])}`,
        );
        await recordLedgerAuditNote(tx, {
          actorUserId,
          action: "reconciliation_balances_changed",
          before: { sessionId, ...before },
          after: { sessionId, ...set },
          details: `Reconciliation ${session.statementPeriodStart} to ${session.statementPeriodEnd}: ${parts.join(", ")}`,
        });
      }
    }

    return {
      outcome: "saved",
      result: {
        sessionId,
        openingBalanceCents:
          "openingBalanceCents" in set ? set.openingBalanceCents! : session.openingBalanceCents,
        closingBalanceCents:
          "closingBalanceCents" in set ? set.closingBalanceCents! : session.closingBalanceCents,
      },
    };
  });
}

// ---------------------------------------------------------------------------
// Remove a bank row
// ---------------------------------------------------------------------------

export type RemoveBankLineOutcome =
  | OpenOutcome
  | { outcome: "manage_required" }
  | { outcome: "line_not_found" }
  | { outcome: "line_matched" }
  | { outcome: "line_other_month" }
  | { outcome: "removed"; unmatchedCount: number };

/** Deletes a bank row and its match links. Ledger entries are never touched.
 *  The audit row holds no description. */
export async function removeBankLine(input: {
  sessionId: string;
  lineId: string;
  actorUserId: string;
  canManage: boolean;
}): Promise<RemoveBankLineOutcome> {
  const { sessionId, lineId, actorUserId, canManage } = input;

  try {
    return await onOpenSession<RemoveBankLineOutcome>(sessionId, async (tx, session) => {
      if (session.reopenedAt !== null && !canManage) return { outcome: "manage_required" };

      const line = await readLine(tx, sessionId, lineId);
      if (!line) return { outcome: "line_not_found" };
      const matches = await readLineMatches(tx, lineId);
      if (
        !isRemovableLine({
          notInLatest: line.notInLatest,
          inStatementPeriod: line.inStatementPeriod,
          matched: matches.length > 0,
        })
      ) {
        return { outcome: line.inStatementPeriod ? "line_matched" : "line_other_month" };
      }

      const unlinked = await tx
        .delete(M)
        .where(eq(M.bankLineId, lineId))
        .returning({ transactionId: M.transactionId });
      const removed = await tx.delete(L).where(eq(L.id, lineId)).returning({ id: L.id });
      if (removed.length === 0) throw new LineGoneRollback();

      const transactionIds = unlinked.map((m) => m.transactionId);
      await recordLedgerAuditNote(tx, {
        actorUserId,
        action: "reconciliation_line_removed",
        before: {
          sessionId,
          bankAccountId: session.bankAccountId,
          postingDate: line.postingDate,
          amountCents: line.amountCents,
          flagged: line.notInLatest,
          transactionIds,
        },
        after: null,
        details: `Removed the bank row dated ${line.postingDate} for ${formatBankDollars(line.amountCents)} from a reconciliation; ledger entries unmatched: ${transactionIds.length}`,
      });

      return { outcome: "removed", unmatchedCount: transactionIds.length };
    });
  } catch (err) {
    if (err instanceof LineGoneRollback) return { outcome: "line_not_found" };
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Match / unmatch
// ---------------------------------------------------------------------------

export type MatchBankLineOutcome =
  | OpenOutcome
  | { outcome: "line_not_found" }
  | { outcome: "out_of_period" }
  | { outcome: "already_matched" }
  | { outcome: "transactions_missing"; transactionIds: string[] }
  | {
      outcome:
        | "transaction_not_posted"
        | "transaction_account_mismatch"
        | "transaction_reconciled"
        | "transaction_matched_elsewhere";
      transactionIds: string[];
    }
  | { outcome: "sum_mismatch"; selectedSumCents: number; bankLineAmountCents: number }
  | { outcome: "matched"; matches: { id: string; transactionId: string }[] };

/** The entry columns judged under lock. */
export type LockedEntry = {
  id: string;
  status: string;
  bankAccountId: string | null;
  reconciled: boolean;
  flow: string;
  amountCents: number;
};

const LOCKED_ENTRY = {
  id: T.id,
  status: T.status,
  bankAccountId: T.bankAccountId,
  reconciled: T.reconciled,
  flow: T.flow,
  amountCents: T.amountCents,
};

export type MatchRefusal = Extract<
  MatchBankLineOutcome,
  {
    outcome:
      | "already_matched"
      | "transactions_missing"
      | "transaction_not_posted"
      | "transaction_account_mismatch"
      | "transaction_reconciled"
      | "transaction_matched_elsewhere"
      | "sum_mismatch";
  }
>;

/**
 * Is this match still legal? The one check behind manual matching and the
 * suggestion confirm. `locked` and the two id lists must have been read after
 * the entry locks.
 */
export function judgeMatch(input: {
  lineAmountCents: number;
  lineMatchIds: readonly string[];
  transactionIds: readonly string[];
  locked: readonly LockedEntry[];
  /** Any matched entry ids; only those in `transactionIds` count. */
  matchedElsewhere: readonly string[];
  accountId: string;
}): MatchRefusal | null {
  const { lineAmountCents, transactionIds, accountId } = input;
  if (input.lineMatchIds.length > 0) return { outcome: "already_matched" };

  const byId = new Map(input.locked.map((t) => [t.id, t]));
  const missing = transactionIds.filter((id) => !byId.has(id));
  if (missing.length > 0) return { outcome: "transactions_missing", transactionIds: missing };

  const entries = transactionIds.map((id) => byId.get(id)!);
  const failing = (bad: (t: LockedEntry) => boolean) => entries.filter(bad).map((t) => t.id);

  const notPosted = failing((t) => t.status !== "posted");
  if (notPosted.length > 0) {
    return { outcome: "transaction_not_posted", transactionIds: notPosted };
  }
  const moved = failing((t) => t.bankAccountId !== accountId);
  if (moved.length > 0) {
    return { outcome: "transaction_account_mismatch", transactionIds: moved };
  }
  const reconciled = failing((t) => t.reconciled);
  if (reconciled.length > 0) {
    return { outcome: "transaction_reconciled", transactionIds: reconciled };
  }
  const elsewhere = input.matchedElsewhere.filter((id) => transactionIds.includes(id));
  if (elsewhere.length > 0) {
    return { outcome: "transaction_matched_elsewhere", transactionIds: elsewhere };
  }

  const selectedSumCents = entries.reduce(
    (sum, t) => sum + (t.flow === "expense" ? -t.amountCents : t.amountCents),
    0,
  );
  if (selectedSumCents !== lineAmountCents) {
    return { outcome: "sum_mismatch", selectedSumCents, bankLineAmountCents: lineAmountCents };
  }
  return null;
}

/** Matches one bank row to a set of entries (distinct ids) that sum to it. */
export async function matchBankLine(input: {
  sessionId: string;
  bankLineId: string;
  transactionIds: string[];
  actorUserId: string;
}): Promise<MatchBankLineOutcome> {
  const { sessionId, bankLineId, transactionIds, actorUserId } = input;

  try {
    return await onOpenSession<MatchBankLineOutcome>(sessionId, async (tx, session) => {
      const line = await readLine(tx, sessionId, bankLineId);
      if (!line) return { outcome: "line_not_found" };
      if (!line.inStatementPeriod) return { outcome: "out_of_period" };

      // Lock the entries, then judge them on the locked values (B-105): a
      // concurrent move or edit has committed by the time this returns.
      const locked = await tx
        .select(LOCKED_ENTRY)
        .from(T)
        .where(inArray(T.id, transactionIds))
        .orderBy(asc(T.id))
        .for("update");

      const lineMatches = await readLineMatches(tx, bankLineId);
      const elsewhere = await tx
        .select({ transactionId: M.transactionId })
        .from(M)
        .where(inArray(M.transactionId, transactionIds));
      const refusal = judgeMatch({
        lineAmountCents: line.amountCents,
        lineMatchIds: lineMatches.map((m) => m.transactionId),
        transactionIds,
        locked,
        matchedElsewhere: elsewhere.map((m) => m.transactionId),
        accountId: session.bankAccountId,
      });
      if (refusal) return refusal;

      const matches = await tx
        .insert(M)
        .values(
          transactionIds.map((transactionId) => ({
            sessionId,
            bankLineId,
            transactionId,
            createdByUserId: actorUserId,
          })),
        )
        .returning({ id: M.id, transactionId: M.transactionId });
      return { outcome: "matched", matches };
    });
  } catch (err) {
    // transaction_id is unique forever: another session's write can still win.
    if (pgErrorCode(err) === "23505") {
      return { outcome: "transaction_matched_elsewhere", transactionIds: [] };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Confirm suggested matches (DECISION-136)
// ---------------------------------------------------------------------------

export type ConfirmSuggestionsOutcome =
  | OpenOutcome
  | { outcome: "confirmed"; result: ConfirmSuggestionsResponse };

function skipReasonFor(refusal: MatchRefusal): ConfirmSkipReason {
  switch (refusal.outcome) {
    case "already_matched":
      return "row_already_matched";
    case "transactions_missing":
    case "transaction_not_posted":
    case "transaction_account_mismatch":
    case "transaction_reconciled":
    case "transaction_matched_elsewhere":
    case "sum_mismatch":
      return "entry_unavailable";
    default: {
      const _exhaustive: never = refusal;
      return _exhaustive;
    }
  }
}

/**
 * Matches the pairs the treasurer ticked that are STILL suggested. The list is
 * recomputed once, under the locks and before any insert; nothing is added to or
 * substituted for what was sent. Other sessions' rows are read, never locked.
 * The statement count does not depend on the number of pairs.
 */
export async function confirmSuggestions(input: {
  sessionId: string;
  /** Already validated: no bank line or entry repeated. */
  pairs: readonly SuggestionPair[];
  actorUserId: string;
}): Promise<ConfirmSuggestionsOutcome> {
  const { sessionId, pairs, actorUserId } = input;
  const namedIds = pairs.map((p) => p.transactionId);
  const key = (p: SuggestionPair) => `${p.bankLineId}:${p.transactionId}`;

  return onOpenSession<ConfirmSuggestionsOutcome>(sessionId, async (tx, session) => {
    const accountId = session.bankAccountId;
    // Every named entry in ONE ordered lock, never pair by pair.
    const locked = await tx
      .select(LOCKED_ENTRY)
      .from(T)
      .where(and(inArray(T.id, namedIds), eq(T.bankAccountId, accountId)))
      .orderBy(asc(T.id))
      .for("update");

    // Read after the locks, through tx.
    const lines = await getBankLinesForSession(sessionId, tx);
    const rows = await getUnmatchedRowsForAccount(accountId, tx);
    const entries = await getCandidateTransactionsForMatching(accountId, tx);
    const matchedElsewhere = [...(await listMatchedTransactionIds(tx, namedIds))];

    const stillSuggested = new Set(suggestMatches({ sessionId, rows, entries }).map(key));
    const lineById = new Map(lines.map((l) => [l.id, l]));

    const judge = (pair: SuggestionPair): ConfirmSkipReason | null => {
      const line = lineById.get(pair.bankLineId);
      if (!line) return "row_gone";
      const ids = line.matchedTransactionIds;
      if (ids.length === 1 && ids[0] === pair.transactionId) return "already_this_pair";
      const refusal = judgeMatch({
        lineAmountCents: line.amountCents,
        lineMatchIds: ids,
        transactionIds: [pair.transactionId],
        locked,
        matchedElsewhere,
        accountId,
      });
      if (refusal) return skipReasonFor(refusal);
      return stillSuggested.has(key(pair)) ? null : "no_longer_clear";
    };

    const judged = pairs.map((pair) => ({ pair, reason: judge(pair) }));
    const survivors = judged.filter((j) => j.reason === null).map((j) => j.pair);

    // The entry locks already keep other writers out; the conflict clause is the
    // backstop that reports a loss instead of aborting the whole batch.
    const inserted =
      survivors.length === 0
        ? []
        : await tx
            .insert(M)
            .values(
              survivors.map((p) => ({
                sessionId,
                bankLineId: p.bankLineId,
                transactionId: p.transactionId,
                createdByUserId: actorUserId,
              })),
            )
            .onConflictDoNothing({ target: M.transactionId })
            .returning({ transactionId: M.transactionId });
    const insertedIds = new Set(inserted.map((r) => r.transactionId));

    const result: ConfirmSuggestionsResponse = { matched: [], skipped: [] };
    for (const { pair, reason } of judged) {
      if (reason === null && insertedIds.has(pair.transactionId)) result.matched.push(pair);
      else result.skipped.push({ ...pair, reason: reason ?? "entry_unavailable" });
    }
    return { outcome: "confirmed", result };
  });
}

export type UnmatchOutcome =
  | OpenOutcome
  | { outcome: "match_not_found" }
  | { outcome: "unmatched" };

export async function unmatch(input: {
  sessionId: string;
  matchId: string;
}): Promise<UnmatchOutcome> {
  const { sessionId, matchId } = input;
  return onOpenSession<UnmatchOutcome>(sessionId, async (tx) => {
    const deleted = await tx
      .delete(M)
      .where(and(eq(M.id, matchId), eq(M.sessionId, sessionId)))
      .returning({ id: M.id });
    return { outcome: deleted.length > 0 ? "unmatched" : "match_not_found" };
  });
}

// ---------------------------------------------------------------------------
// Create a ledger entry from a bank row
// ---------------------------------------------------------------------------

export type CreateFromBankLineValues = {
  fundId: string;
  categoryId: string | null;
  party: string | null;
  memo: string | null;
  flow: "income" | "expense";
  paymentMethod: string | null;
  checkNumber: string | null;
};

export type CreateFromBankLineOutcome =
  | OpenOutcome
  | { outcome: "line_not_found" }
  | { outcome: "out_of_period" }
  | { outcome: "already_matched" }
  | { outcome: "zero_amount" }
  | { outcome: "created"; transactionId: string; matchId: string };

/** Records a posted entry for a bank row and matches it. Date, amount, account
 *  and entity come from the locked session and its row, never from the caller,
 *  who validates the fund, category and party. */
export async function createFromBankLine(input: {
  sessionId: string;
  bankLineId: string;
  actorUserId: string;
  values: CreateFromBankLineValues;
}): Promise<CreateFromBankLineOutcome> {
  const { sessionId, bankLineId, actorUserId, values } = input;

  return onOpenSession<CreateFromBankLineOutcome>(sessionId, async (tx, session) => {
    const line = await readLine(tx, sessionId, bankLineId);
    if (!line) return { outcome: "line_not_found" };
    if (!line.inStatementPeriod) return { outcome: "out_of_period" };
    if ((await readLineMatches(tx, bankLineId)).length > 0) {
      return { outcome: "already_matched" };
    }
    if (line.amountCents === 0) return { outcome: "zero_amount" };

    const [account] = await tx
      .select({ entityId: ledgerBankAccounts.entityId })
      .from(ledgerBankAccounts)
      .where(eq(ledgerBankAccounts.id, session.bankAccountId));

    const [txn] = await tx
      .insert(T)
      .values({
        ...values,
        entityId: account.entityId,
        bankAccountId: session.bankAccountId,
        txnDate: line.postingDate,
        amountCents: Math.abs(line.amountCents),
        status: "posted",
        recordedByUserId: actorUserId,
      })
      .returning({ id: T.id });

    const [match] = await tx
      .insert(M)
      .values({ sessionId, bankLineId, transactionId: txn.id, createdByUserId: actorUserId })
      .returning({ id: M.id });

    return { outcome: "created", transactionId: txn.id, matchId: match.id };
  });
}

// ---------------------------------------------------------------------------
// Close / reopen
// ---------------------------------------------------------------------------

export type CloseSessionOutcome =
  | OpenOutcome
  | { outcome: "blocked"; blockers: CloseBlocker[] }
  | { outcome: "closed"; clearedCount: number };

export async function closeSession(input: {
  sessionId: string;
  actorUserId: string;
}): Promise<CloseSessionOutcome> {
  const { sessionId, actorUserId } = input;

  return onOpenSession<CloseSessionOutcome>(sessionId, async (tx, session) => {
    const matched = await tx
      .select({ transactionId: M.transactionId })
      .from(M)
      .where(eq(M.sessionId, sessionId));
    if (matched.length > 0) {
      await tx
        .select({ id: T.id })
        .from(T)
        .where(
          inArray(
            T.id,
            matched.map((m) => m.transactionId),
          ),
        )
        .orderBy(asc(T.id))
        .for("update");
    }

    // Read AGAIN under the entry locks: a delete that committed while we waited
    // cascaded its match away, so the first read can be stale.
    const lines = await getBankLinesForSession(sessionId, tx);
    const matches = await getMatchedTransactionsForSession(sessionId, tx);
    const blockers = closeBlockers({ session, lines, matches });
    if (blockers.length > 0) return { outcome: "blocked", blockers };

    const now = new Date();
    if (matches.length > 0) {
      await tx
        .update(T)
        .set({
          reconciled: true,
          reconciledAt: now,
          reconciledSessionId: sessionId,
          updatedAt: now,
        })
        .where(
          inArray(
            T.id,
            matches.map((m) => m.id),
          ),
        );
    }
    await tx
      .update(S)
      .set({ status: "closed", closedAt: now, closedByUserId: actorUserId, updatedAt: now })
      .where(eq(S.id, sessionId));

    return { outcome: "closed", clearedCount: matches.length };
  });
}

export type ReopenSessionOutcome =
  | CommonOutcome
  | { outcome: "not_closed" }
  | { outcome: "later_month_closed"; blocking: BlockingSession }
  | { outcome: "reopened"; revertedTxnCount: number };

/** Reverts only the rows THIS session's close stamped; match links stay. */
export async function reopenSession(input: {
  sessionId: string;
  actorUserId: string;
}): Promise<ReopenSessionOutcome> {
  const { sessionId, actorUserId } = input;

  return runSessionWrite<ReopenSessionOutcome>(async (tx) => {
    const session = await lockSession(tx, sessionId);
    if (!session) return { outcome: "not_found" };
    if (session.status !== "closed") return { outcome: "not_closed" };

    const blocking = await getLaterClosedSessionForAccount(
      session.bankAccountId,
      session.statementPeriodEnd,
      tx,
    );
    if (blocking) return { outcome: "later_month_closed", blocking };

    await tx
      .select({ id: T.id })
      .from(T)
      .where(eq(T.reconciledSessionId, sessionId))
      .orderBy(asc(T.id))
      .for("update");

    const now = new Date();
    const reverted = await tx
      .update(T)
      .set({ reconciled: false, reconciledAt: null, reconciledSessionId: null, updatedAt: now })
      .where(eq(T.reconciledSessionId, sessionId))
      .returning({ id: T.id });
    await tx
      .update(S)
      .set({
        status: "open",
        reopenedAt: now,
        reopenedByUserId: actorUserId,
        closedAt: null,
        closedByUserId: null,
        updatedAt: now,
      })
      .where(eq(S.id, sessionId));

    return { outcome: "reopened", revertedTxnCount: reverted.length };
  });
}
