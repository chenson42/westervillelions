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
  type ParsedChaseRow,
  type SaveBalancesBody,
  type SaveBalancesResponse,
  type UploadResponse,
  type WrongAccountReason,
} from "@/lib/reconciliation";
import { closeBlockers } from "@/lib/reconciliation-close";
import {
  getBankLinesForSession,
  getLaterClosedSessionForAccount,
  getMatchedTransactionsForSession,
  type BlockingSession,
} from "@/lib/reconciliation-queries";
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
        .select({
          id: T.id,
          status: T.status,
          bankAccountId: T.bankAccountId,
          reconciled: T.reconciled,
          flow: T.flow,
          amountCents: T.amountCents,
        })
        .from(T)
        .where(inArray(T.id, transactionIds))
        .orderBy(asc(T.id))
        .for("update");

      if ((await readLineMatches(tx, bankLineId)).length > 0) {
        return { outcome: "already_matched" };
      }

      const byId = new Map(locked.map((t) => [t.id, t]));
      const missing = transactionIds.filter((id) => !byId.has(id));
      if (missing.length > 0) return { outcome: "transactions_missing", transactionIds: missing };

      const entries = transactionIds.map((id) => byId.get(id)!);
      const failing = (bad: (t: (typeof entries)[number]) => boolean) =>
        entries.filter(bad).map((t) => t.id);

      const notPosted = failing((t) => t.status !== "posted");
      if (notPosted.length > 0) {
        return { outcome: "transaction_not_posted", transactionIds: notPosted };
      }
      const moved = failing((t) => t.bankAccountId !== session.bankAccountId);
      if (moved.length > 0) {
        return { outcome: "transaction_account_mismatch", transactionIds: moved };
      }
      const reconciled = failing((t) => t.reconciled);
      if (reconciled.length > 0) {
        return { outcome: "transaction_reconciled", transactionIds: reconciled };
      }
      const elsewhere = await tx
        .select({ transactionId: M.transactionId })
        .from(M)
        .where(inArray(M.transactionId, transactionIds));
      if (elsewhere.length > 0) {
        return {
          outcome: "transaction_matched_elsewhere",
          transactionIds: elsewhere.map((m) => m.transactionId),
        };
      }

      const selectedSumCents = entries.reduce(
        (sum, t) => sum + (t.flow === "expense" ? -t.amountCents : t.amountCents),
        0,
      );
      if (selectedSumCents !== line.amountCents) {
        return {
          outcome: "sum_mismatch",
          selectedSumCents,
          bankLineAmountCents: line.amountCents,
        };
      }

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
