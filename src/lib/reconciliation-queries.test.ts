/**
 * Unit tests for the batch-reconciliation fan-out fix and new read helpers in
 * src/lib/reconciliation-queries.ts (docs/work-log/2026-07-28-zeffy-batch-reconciliation.md,
 * DECISION-051).
 *
 * Covers Phase 3 design's "Unit Tests to Write in Phase 4" items 1, 2, and 6:
 *   1. getTieOutAssembly counts a batched line once (the fan-out regression test).
 *   2. getBankLinesForSession returns matchedTransactionIds: string[].
 *   6. Per-row unmatch leaves the rest — feeds back into item 1's fixed
 *      getTieOutAssembly / item 2's fixed getBankLinesForSession by simulating
 *      the row set AFTER one match of a batch has been deleted (the DELETE
 *      route itself has no new logic to test — it's still a plain
 *      `delete().where(eq(id, matchId))`, unaffected by this feature; the
 *      observable effect of "leaves the rest" lives entirely in these two
 *      read queries re-aggregating correctly over N-1 remaining rows).
 *
 * Hermetic: mocks @/lib/db so `pnpm test` passes without DATABASE_URL/DB_URL
 * set — same FIFO-queue convention as financial-report-queries.test.ts /
 * ledger-queries.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const { mockDbState } = vi.hoisted(() => ({
  mockDbState: { queue: [] as unknown[][], fields: [] as unknown[], wheres: [] as unknown[], limits: 0 },
}));

vi.mock("@/lib/db", () => {
  function chain(): unknown {
    const obj: Record<string, unknown> = {
      from: () => obj,
      where: (w: unknown) => {
        mockDbState.wheres.push(w);
        return obj;
      },
      orderBy: () => obj,
      groupBy: () => obj,
      limit: () => {
        mockDbState.limits++;
        return obj;
      },
      innerJoin: () => obj,
      leftJoin: () => obj,
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(mockDbState.queue.shift() ?? []).then(resolve, reject),
    };
    return obj;
  }
  return {
    db: {
      select: (fields?: unknown) => {
        mockDbState.fields.push(fields);
        return chain();
      },
    },
  };
});

import {
  getCandidateTransactionsForMatching,
  getTieOutAssembly,
  getBankLinesForSession,
  getMatchedTransactionsForSession,
  getReconciliationSessions,
  getOutOfPeriodStatuses,
  getLaterClosedSessionForAccount,
  listLaterClosedSessionsForAccount,
  listMatchedTransactionIds,
  getUnmatchedRowsForAccount,
  getPrefillHistory,
  type BankLineWithMatch,
} from "./reconciliation-queries";
import { ledgerTransactions, type LedgerBankLine } from "./db/schema";

beforeEach(() => {
  mockDbState.queue = [];
  mockDbState.fields = [];
  mockDbState.wheres = [];
  mockDbState.limits = 0;
});

function makeBankLine(overrides: Partial<LedgerBankLine> = {}): LedgerBankLine {
  return {
    id: "line-1",
    sessionId: "session-1",
    bankAccountId: "account-1",
    postingDate: "2026-06-29",
    description: "ZEFFY DEPOSIT",
    amountCents: 69_600,
    rawType: "ACH_CREDIT",
    checkOrSlipNumber: null,
    balanceCents: null,
    inStatementPeriod: true,
    dedupeKey: "dk-1",
    createdAt: new Date(),
    ...overrides,
  } as LedgerBankLine;
}

// ---------------------------------------------------------------------------
// getTieOutAssembly — Phase 3 test 1 (the fan-out regression test)
// ---------------------------------------------------------------------------

describe("getTieOutAssembly", () => {
  it("counts a batched line once — a bank line joined to 3 match rows (simulating the LEFT JOIN fan-out) contributes its amount to matchedLineAmountsCents exactly once, not 3x", async () => {
    mockDbState.queue.push([
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-a" },
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-b" },
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-c" },
    ]);

    const result = await getTieOutAssembly("session-1");

    expect(result.matchedLineAmountsCents).toEqual([69_600]);
    expect(result.matchedLineAmountsCents).toHaveLength(1);
    expect(result.unmatchedInPeriodBankLineIds).toEqual([]);
  });

  it("still separates matched from unmatched lines correctly alongside a batch (no cross-line contamination)", async () => {
    mockDbState.queue.push([
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-a" },
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-b" },
      { id: "line-2", amountCents: 5_000, matchedTransactionId: null },
    ]);

    const result = await getTieOutAssembly("session-1");

    expect(result.matchedLineAmountsCents).toEqual([69_600]);
    expect(result.unmatchedInPeriodBankLineIds).toEqual(["line-2"]);
  });

  it("(Phase 3 test 6 — per-row unmatch leaves the rest) after one match is deleted out of a 3-match batch, the line's amount still counts once and the tie-out reflects the remaining 2 matches, not zero", async () => {
    // Simulates the row set AFTER a DELETE of one matchId from the batch —
    // the DELETE route itself is unchanged (plain delete-by-id); this is the
    // read side re-aggregating correctly over the N-1 remaining rows.
    mockDbState.queue.push([
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-a" },
      { id: "line-1", amountCents: 69_600, matchedTransactionId: "txn-b" },
    ]);

    const result = await getTieOutAssembly("session-1");

    expect(result.matchedLineAmountsCents).toEqual([69_600]);
    expect(result.unmatchedInPeriodBankLineIds).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// getBankLinesForSession — Phase 3 test 2
// ---------------------------------------------------------------------------

describe("getBankLinesForSession", () => {
  it("returns matchedTransactionIds: string[] with ALL matched ids for a batched line, not just the last-joined one", async () => {
    const line = makeBankLine();
    mockDbState.queue.push([
      { line, matchedTransactionId: "txn-a" },
      { line, matchedTransactionId: "txn-b" },
      { line, matchedTransactionId: "txn-c" },
    ]);

    const result: BankLineWithMatch[] = await getBankLinesForSession("session-1");

    expect(result).toHaveLength(1);
    expect(result[0].matchedTransactionIds).toEqual(["txn-a", "txn-b", "txn-c"]);
  });

  it("returns an empty array for an unmatched line", async () => {
    const line = makeBankLine({ id: "line-2" });
    mockDbState.queue.push([{ line, matchedTransactionId: null }]);

    const result = await getBankLinesForSession("session-1");

    expect(result).toHaveLength(1);
    expect(result[0].matchedTransactionIds).toEqual([]);
  });

  it("preserves order and count of unrelated lines alongside a batched line", async () => {
    const batched = makeBankLine({ id: "line-1", postingDate: "2026-06-29" });
    const unrelatedA = makeBankLine({ id: "line-2", postingDate: "2026-06-30" });
    const unrelatedB = makeBankLine({ id: "line-3", postingDate: "2026-07-01" });
    mockDbState.queue.push([
      { line: batched, matchedTransactionId: "txn-a" },
      { line: batched, matchedTransactionId: "txn-b" },
      { line: unrelatedA, matchedTransactionId: null },
      { line: unrelatedB, matchedTransactionId: "txn-z" },
    ]);

    const result = await getBankLinesForSession("session-1");

    expect(result.map((l) => l.id)).toEqual(["line-1", "line-2", "line-3"]);
    expect(result[0].matchedTransactionIds).toEqual(["txn-a", "txn-b"]);
    expect(result[1].matchedTransactionIds).toEqual([]);
    expect(result[2].matchedTransactionIds).toEqual(["txn-z"]);
  });

  it("(Phase 3 test 6 — per-row unmatch leaves the rest) after removing one matchId from a 3-match batch, the remaining 2 transaction ids are still returned", async () => {
    const line = makeBankLine();
    mockDbState.queue.push([
      { line, matchedTransactionId: "txn-a" },
      { line, matchedTransactionId: "txn-b" },
    ]);

    const result = await getBankLinesForSession("session-1");

    expect(result[0].matchedTransactionIds).toEqual(["txn-a", "txn-b"]);
  });
});

// ---------------------------------------------------------------------------
// getMatchedTransactionsForSession — new helper (DECISION-051)
// ---------------------------------------------------------------------------

describe("getMatchedTransactionsForSession", () => {
  it("returns one row per match, carrying matchId + bankLineId alongside transaction detail — groupable client-side by bankLineId", async () => {
    mockDbState.queue.push([
      {
        matchId: "match-1",
        bankLineId: "line-1",
        id: "txn-a",
        txnDate: "2026-06-24",
        flow: "income",
        amountCents: 9_600,
        party: "Member A",
        memo: null,
        checkNumber: null,
        paymentMethod: "zeffy",
      },
      {
        matchId: "match-2",
        bankLineId: "line-1",
        id: "txn-b",
        txnDate: "2026-06-24",
        flow: "income",
        amountCents: 12_000,
        party: "Member B",
        memo: null,
        checkNumber: null,
        paymentMethod: "zeffy",
      },
    ]);

    const rows = await getMatchedTransactionsForSession("session-1");

    expect(rows).toHaveLength(2);
    const byLine = new Map<string, string[]>();
    for (const r of rows) {
      const arr = byLine.get(r.bankLineId) ?? [];
      arr.push(r.matchId);
      byLine.set(r.bankLineId, arr);
    }
    expect(byLine.get("line-1")).toEqual(["match-1", "match-2"]);
  });
});

describe("sweepLegTxnId on candidate and matched rows (B-172 Inc 2b, B12)", () => {
  it("getCandidateTransactionsForMatching selects the batch pointer, and passes the row through", async () => {
    const row = {
      id: "copy-1", txnDate: "2026-09-02", flow: "income", amountCents: 7_500, party: null, memo: null,
      checkNumber: null, paymentMethod: null, sweepLegTxnId: "leg-1",
    };
    mockDbState.queue.push([row, { ...row, id: "plain", sweepLegTxnId: null }]);
    const rows = await getCandidateTransactionsForMatching("account-1");
    expect(rows.map((r) => r.sweepLegTxnId)).toEqual(["leg-1", null]);
    const fields = mockDbState.fields[0] as Record<string, unknown>;
    expect(fields.sweepLegTxnId).toBe(ledgerTransactions.sweepLegTxnId);
  });

  it("getMatchedTransactionsForSession selects the batch pointer too (MatchedTransactionRow extends the candidate row)", async () => {
    mockDbState.queue.push([
      {
        matchId: "m-1", bankLineId: "line-1", id: "copy-1", txnDate: "2026-09-02", flow: "income",
        amountCents: 7_500, party: null, memo: null, checkNumber: null, paymentMethod: null, sweepLegTxnId: "leg-1",
      },
    ]);
    const rows = await getMatchedTransactionsForSession("session-1");
    expect(rows[0].sweepLegTxnId).toBe("leg-1");
    const fields = mockDbState.fields[0] as Record<string, unknown>;
    expect(fields.sweepLegTxnId).toBe(ledgerTransactions.sweepLegTxnId);
  });
});

describe("listLaterClosedSessionsForAccount (DECISION-113 X8)", () => {
  it("returns only sessions ending after the given period, in the order the query returned them (newest first)", async () => {
    mockDbState.queue.push([
      { id: "s-oct", statementPeriodStart: "2026-10-01", statementPeriodEnd: "2026-10-31" },
      { id: "s-sep", statementPeriodStart: "2026-09-01", statementPeriodEnd: "2026-09-30" },
      { id: "s-aug", statementPeriodStart: "2026-08-01", statementPeriodEnd: "2026-08-31" },
      { id: "s-jul", statementPeriodStart: "2026-07-01", statementPeriodEnd: "2026-07-31" },
    ]);
    const later = await listLaterClosedSessionsForAccount("acct-1", "2026-08-31");
    expect(later.map((s) => s.id)).toEqual(["s-oct", "s-sep"]);
  });

  it("is empty when nothing later is closed", async () => {
    mockDbState.queue.push([
      { id: "s-jul", statementPeriodStart: "2026-07-01", statementPeriodEnd: "2026-07-31" },
    ]);
    expect(await listLaterClosedSessionsForAccount("acct-1", "2026-07-31")).toEqual([]);
  });
});

describe("listMatchedTransactionIds (B-172 Increment 2a)", () => {
  it("makes no query for an empty list", async () => {
    mockDbState.queue.push([{ transactionId: "never-read" }]);
    const { db } = await import("@/lib/db");
    expect(await listMatchedTransactionIds(db, [])).toEqual(new Set());
    expect(mockDbState.queue).toHaveLength(1);
  });

  it("returns the ids that have a match row, in one query", async () => {
    mockDbState.queue.push([{ transactionId: "a" }, { transactionId: "c" }]);
    const { db } = await import("@/lib/db");
    const matched = await listMatchedTransactionIds(db, ["a", "b", "c", "a"]);
    expect([...matched].sort()).toEqual(["a", "c"]);
    expect(mockDbState.queue).toHaveLength(0);
  });
});

describe("month-long reconciliation reads (DECISION-135)", () => {
  it("getReconciliationSessions adds loadedThrough from one grouped query, keeping blank balances null", async () => {
    mockDbState.queue.push(
      [
        { id: "s-1", openingBalanceCents: null, closingBalanceCents: null },
        { id: "s-2", openingBalanceCents: 0, closingBalanceCents: null },
      ],
      [{ sessionId: "s-1", loadedThrough: "2001-03-09" }],
    );
    const rows = await getReconciliationSessions();
    expect(rows.map((r) => [r.id, r.loadedThrough, r.openingBalanceCents])).toEqual([
      ["s-1", "2001-03-09", null],
      ["s-2", null, 0],
    ]);
    expect(mockDbState.fields).toHaveLength(2);
  });

  it("getReconciliationSessions makes no second query for an empty list", async () => {
    mockDbState.queue.push([]);
    expect(await getReconciliationSessions()).toEqual([]);
    expect(mockDbState.fields).toHaveLength(1);
  });

  it("matched rows carry the entry's status and account", async () => {
    mockDbState.queue.push([]);
    await getMatchedTransactionsForSession("session-1");
    const fields = mockDbState.fields[0] as Record<string, unknown>;
    expect(fields.status).toBe(ledgerTransactions.status);
    expect(fields.bankAccountId).toBe(ledgerTransactions.bankAccountId);
  });

  it("reads through the executor it is given, never db", async () => {
    const calls: string[] = [];
    const chain: Record<string, unknown> = {};
    for (const m of ["from", "where", "orderBy", "innerJoin", "leftJoin"]) chain[m] = () => chain;
    chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve([]).then(resolve);
    const tx = {
      select: () => {
        calls.push("tx");
        return chain;
      },
    } as unknown as Parameters<typeof getBankLinesForSession>[1];
    await getBankLinesForSession("s", tx);
    await getMatchedTransactionsForSession("s", tx);
    await getLaterClosedSessionForAccount("a", "2001-03-31", tx);
    expect(calls).toEqual(["tx", "tx", "tx"]);
    expect(mockDbState.fields).toHaveLength(0);
  });

  it("getOutOfPeriodStatuses passes the account's closed periods on", async () => {
    const row = (id: string, postingDate: string) => ({
      id,
      postingDate,
      description: "DEPOSIT",
      amountCents: 500,
      checkOrSlipNumber: null,
    });
    mockDbState.queue.push(
      [row("a", "2001-02-10"), row("b", "2001-04-10")],
      [],
      [{ start: "2001-02-01", end: "2001-02-28" }],
    );
    expect(await getOutOfPeriodStatuses("s", "acct")).toEqual({
      a: { kind: "in_no_period" },
      b: { kind: "belongs_to", monthStart: "2001-04-01" },
    });
  });
});

describe("suggestion reads (DECISION-136)", () => {
  const compile = (s: unknown) => new PgDialect().sqlToQuery(s as SQL);

  it("counts a sweep batch against the hand-qualified outer column", async () => {
    await getCandidateTransactionsForMatching("account-1");
    const fields = mockDbState.fields[0] as Record<string, unknown>;
    expect(compile(fields.sweepBatchSize).sql).toContain(
      'WHERE b.sweep_leg_txn_id = "ledger_transactions"."sweep_leg_txn_id")',
    );
  });

  it("unmatched rows: this account, in period, no match row", async () => {
    await getUnmatchedRowsForAccount("account-1");
    const where = compile(mockDbState.wheres[0]);
    expect(where.sql).toContain('"ledger_bank_lines"."bank_account_id" = $1');
    expect(where.sql).toContain('"ledger_bank_lines"."in_statement_period" = $2');
    expect(where.sql).toContain('"ledger_reconciliation_matches"."id" is null');
    expect(where.params).toEqual(["account-1", true]);
  });

  it("prefill history: bounded by date, no LIMIT, nothing about the entry filtered", async () => {
    await getPrefillHistory("account-1", "1999-03-01");
    const where = compile(mockDbState.wheres[0]);
    expect(where.sql).toContain('"ledger_bank_lines"."posting_date" >= $3');
    expect(where.sql).not.toContain("ledger_transactions");
    expect(where.params).toEqual(["account-1", true, "1999-03-01"]);
    expect(mockDbState.limits).toBe(0);
  });
});
