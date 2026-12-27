/**
 * T1-T10 (DECISION-135): every reconciliation write takes the session lock
 * first, refusals write nothing, and decisions are made on locked values.
 *
 * `@/lib/db` is a recording `tx` with a result queue per operation and table.
 * The real query helpers, planner, close conditions and audit writer run over
 * it. A mock cannot prove the locking itself; those are live checks.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName, type SQL, type Table } from "drizzle-orm";

type Call = {
  op: "select" | "insert" | "update" | "delete";
  table: string;
  where?: unknown;
  values?: unknown;
  lock?: string;
  ordered?: boolean;
  conflictClause?: boolean;
};

const { st } = vi.hoisted(() => ({
  st: {
    calls: [] as Call[],
    queues: new Map<string, unknown[][]>(),
    transactionError: null as unknown,
    insertError: null as unknown,
  },
}));

vi.mock("@/lib/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const chainFor = (call: Call) => {
    const result = () => {
      if (call.op === "insert" && st.insertError) return Promise.reject(st.insertError);
      return Promise.resolve(st.queues.get(`${call.op}:${call.table}`)?.shift() ?? []);
    };
    const chain: Record<string, unknown> = {
      from: (t: Table) => {
        call.table = getTableName(t);
        return chain;
      },
      innerJoin: () => chain,
      leftJoin: () => chain,
      limit: () => chain,
      set: (v: unknown) => {
        call.values = v;
        return chain;
      },
      values: (v: unknown) => {
        call.values = v;
        return chain;
      },
      where: (w: unknown) => {
        call.where = w;
        return chain;
      },
      orderBy: () => {
        call.ordered = true;
        return chain;
      },
      for: (strength: string) => {
        call.lock = strength;
        return chain;
      },
      returning: () => chain,
      onConflictDoNothing: () => {
        call.conflictClause = true;
        return chain;
      },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        result().then(res, rej),
    };
    return chain;
  };
  const start = (op: Call["op"], table?: Table) => {
    const call: Call = { op, table: table ? getTableName(table) : "" };
    st.calls.push(call);
    return chainFor(call);
  };
  const tx = {
    select: () => start("select"),
    insert: (t: Table) => start("insert", t),
    update: (t: Table) => start("update", t),
    delete: (t: Table) => start("delete", t),
  };
  return {
    db: {
      transaction: async (cb: (t: unknown) => unknown) => {
        if (st.transactionError) throw st.transactionError;
        return cb(tx);
      },
    },
  };
});

import {
  applyUpload,
  closeSession,
  confirmSuggestions,
  createFromBankLine,
  judgeMatch,
  matchBankLine,
  removeBankLine,
  reopenSession,
  saveBalances,
  unmatch,
} from "./reconciliation-writes";
import {
  ledgerAuditLog,
  ledgerBankAccounts,
  ledgerBankLines,
  ledgerReconciliationMatches,
  ledgerReconciliationSessions,
  ledgerTransactions,
} from "@/lib/db/schema";

const S = getTableName(ledgerReconciliationSessions);
const L = getTableName(ledgerBankLines);
const M = getTableName(ledgerReconciliationMatches);
const T = getTableName(ledgerTransactions);
const A = getTableName(ledgerBankAccounts);
const AUDIT = getTableName(ledgerAuditLog);

const SESSION = {
  id: "session-1",
  bankAccountId: "account-1",
  statementPeriodStart: "2001-03-01",
  statementPeriodEnd: "2001-03-31",
  openingBalanceCents: 100_000 as number | null,
  closingBalanceCents: 105_000 as number | null,
  status: "open",
  uploadedAt: new Date("2001-04-02T12:00:00Z"),
  reopenedAt: null as Date | null,
};

const LINE = {
  id: "line-1",
  sessionId: "session-1",
  postingDate: "2001-03-08",
  description: "INVENTED DEPOSIT",
  amountCents: 5_000,
  checkOrSlipNumber: null,
  inStatementPeriod: true,
  notInLatest: false,
  dedupeKey: "k0",
};

const entry = (over: Record<string, unknown> = {}) => ({
  id: "txn-1",
  status: "posted",
  bankAccountId: "account-1",
  reconciled: false,
  flow: "income",
  amountCents: 5_000,
  ...over,
});

const ROW = {
  postingDate: "2001-03-08",
  description: "INVENTED DEPOSIT",
  amountCents: 5_000,
  rawType: "ACH_CREDIT",
  checkOrSlipNumber: null,
  balanceCents: 105_000,
};

function q(op: Call["op"], table: string, ...results: unknown[][]) {
  const key = `${op}:${table}`;
  st.queues.set(key, [...(st.queues.get(key) ?? []), ...results]);
}
const session = (over: Partial<typeof SESSION> = {}) =>
  q("select", S, [{ ...SESSION, ...over }]);
const writes = () => st.calls.filter((c) => c.op !== "select");
const params = (c: Call) => new PgDialect().sqlToQuery(c.where as SQL).params;
const audits = () => st.calls.filter((c) => c.op === "insert" && c.table === AUDIT);

const actor = "user-1";
const sessionId = "session-1";
const createValues = {
  fundId: "fund-1",
  categoryId: null,
  party: null,
  memo: null,
  flow: "income" as const,
  paymentMethod: null,
  checkNumber: null,
};

const EVERY_WRITE: [string, () => Promise<{ outcome: string }>][] = [
  [
    "applyUpload",
    () =>
      applyUpload({ sessionId, rows: [], pendingCount: 0, filename: "a.csv", confirmAccount: false }),
  ],
  [
    "saveBalances",
    () => saveBalances({ sessionId, actorUserId: actor, canManage: true, patch: {} }),
  ],
  [
    "removeBankLine",
    () => removeBankLine({ sessionId, lineId: "line-1", actorUserId: actor, canManage: true }),
  ],
  [
    "matchBankLine",
    () =>
      matchBankLine({ sessionId, bankLineId: "line-1", transactionIds: ["txn-1"], actorUserId: actor }),
  ],
  ["unmatch", () => unmatch({ sessionId, matchId: "match-1" })],
  [
    "createFromBankLine",
    () =>
      createFromBankLine({ sessionId, bankLineId: "line-1", actorUserId: actor, values: createValues }),
  ],
  [
    "confirmSuggestions",
    () =>
      confirmSuggestions({
        sessionId,
        pairs: [{ bankLineId: "line-1", transactionId: "txn-1" }],
        actorUserId: actor,
      }),
  ],
  ["closeSession", () => closeSession({ sessionId, actorUserId: actor })],
  ["reopenSession", () => reopenSession({ sessionId, actorUserId: actor })],
];

beforeEach(() => {
  st.calls = [];
  st.queues = new Map();
  st.transactionError = null;
  st.insertError = null;
});

describe("T1: the session lock is every write's first statement", () => {
  it.each(EVERY_WRITE)("%s", async (name, run) => {
    session({ status: name === "reopenSession" ? "closed" : "open" });
    await run().catch(() => undefined);
    expect(st.calls[0]).toMatchObject({ op: "select", table: S, lock: "update" });
    expect(params(st.calls[0])).toEqual([sessionId]);
  });
});

describe("T2: refusals on the locked status write nothing", () => {
  it.each(EVERY_WRITE)("%s on the wrong status", async (name, run) => {
    session({ status: name === "reopenSession" ? "open" : "closed" });
    const result = await run();
    expect(result.outcome).toBe(name === "reopenSession" ? "not_closed" : "not_open");
    expect(writes()).toHaveLength(0);
  });

  it.each(EVERY_WRITE)("%s on a missing session", async (_name, run) => {
    expect((await run()).outcome).toBe("not_found");
    expect(writes()).toHaveLength(0);
  });
});

describe("T3: a reopened month needs a ledger manager", () => {
  it("for a balance write, including filling a blank", async () => {
    session({ reopenedAt: new Date(), openingBalanceCents: null });
    const result = await saveBalances({
      sessionId,
      actorUserId: actor,
      canManage: false,
      patch: { openingBalanceCents: 1 },
    });
    expect(result.outcome).toBe("manage_required");
    expect(writes()).toHaveLength(0);
  });

  it("for a removal", async () => {
    session({ reopenedAt: new Date() });
    const result = await removeBankLine({
      sessionId,
      lineId: "line-1",
      actorUserId: actor,
      canManage: false,
    });
    expect(result.outcome).toBe("manage_required");
    expect(writes()).toHaveLength(0);
  });
});

describe("T4: balance audit", () => {
  const save = (patch: Record<string, number | null>) =>
    saveBalances({ sessionId, actorUserId: actor, canManage: false, patch });

  it("a first entry is written and not audited, 0 kept as 0", async () => {
    session({ openingBalanceCents: null, closingBalanceCents: null });
    const result = await save({ openingBalanceCents: 0 });
    expect(result).toEqual({
      outcome: "saved",
      result: { sessionId, openingBalanceCents: 0, closingBalanceCents: null },
    });
    expect(writes()).toHaveLength(1);
    expect(audits()).toHaveLength(0);
  });

  it.each([
    ["changing", 200_000],
    ["clearing", null],
  ])("%s an entered value writes one audit row with only the changed cents", async (_n, next) => {
    session();
    await save({ openingBalanceCents: next, closingBalanceCents: 105_000 });
    expect(audits()).toHaveLength(1);
    const row = audits()[0].values as { action: string; before: string; after: string };
    expect(row.action).toBe("reconciliation_balances_changed");
    expect(JSON.parse(row.before)).toEqual({ sessionId, openingBalanceCents: 100_000 });
    expect(JSON.parse(row.after)).toEqual({ sessionId, openingBalanceCents: next });
    expect(st.calls.find((c) => c.op === "update")!.values).not.toHaveProperty(
      "closingBalanceCents",
    );
  });

  it("restating the stored values writes nothing", async () => {
    session();
    await save({ openingBalanceCents: 100_000 });
    expect(writes()).toHaveLength(0);
  });
});

describe("T5: removing a bank row", () => {
  const remove = () =>
    removeBankLine({ sessionId, lineId: "line-1", actorUserId: actor, canManage: false });
  const stage = (line: Record<string, unknown> | null, matched = false) => {
    session();
    q("select", L, line ? [{ ...LINE, ...line }] : []);
    q("select", M, matched ? [{ transactionId: "txn-1" }] : []);
  };

  it.each([
    ["line_not_found", null, false],
    ["line_matched", {}, true],
    ["line_other_month", { inStatementPeriod: false }, false],
  ])("%s writes nothing", async (outcome, line, matched) => {
    stage(line, matched);
    expect((await remove()).outcome).toBe(outcome);
    expect(writes()).toHaveLength(0);
  });

  it("a flagged matched row: matches then row, one audit row without the description", async () => {
    stage({ notInLatest: true }, true);
    q("delete", M, [{ transactionId: "txn-1" }]);
    q("delete", L, [{ id: "line-1" }]);
    expect(await remove()).toEqual({ outcome: "removed", unmatchedCount: 1 });
    expect(writes().map((c) => `${c.op}:${c.table}`)).toEqual([
      `delete:${M}`,
      `delete:${L}`,
      `insert:${AUDIT}`,
    ]);
    const row = audits()[0].values as Record<string, string>;
    expect(row.action).toBe("reconciliation_line_removed");
    expect(JSON.parse(row.before)).toEqual({
      sessionId,
      bankAccountId: "account-1",
      postingDate: "2001-03-08",
      amountCents: 5_000,
      flagged: true,
      transactionIds: ["txn-1"],
    });
    expect(row.after).toBeNull();
    expect(JSON.stringify(row)).not.toContain("INVENTED DEPOSIT");
    expect(writes().some((c) => c.table === T)).toBe(false);
  });

  it("a row that vanishes after its matches were deleted rolls back to line_not_found", async () => {
    stage({ notInLatest: true }, true);
    expect((await remove()).outcome).toBe("line_not_found");
    expect(audits()).toHaveLength(0);
  });
});

describe("T6: match judges the locked entries", () => {
  const match = (transactionIds = ["txn-1"]) =>
    matchBankLine({ sessionId, bankLineId: "line-1", transactionIds, actorUserId: actor });
  const stage = (entries: unknown[], opts: { lineMatched?: boolean; elsewhere?: string } = {}) => {
    session();
    q("select", L, [LINE]);
    q("select", T, entries);
    q(
      "select",
      M,
      opts.lineMatched ? [{ transactionId: "x" }] : [],
      opts.elsewhere ? [{ transactionId: opts.elsewhere }] : [],
    );
  };

  it("locks the entries in id order before reading matches, then inserts", async () => {
    stage([entry()]);
    q("insert", M, [{ id: "match-1", transactionId: "txn-1" }]);
    expect((await match()).outcome).toBe("matched");
    expect(st.calls.map((c) => `${c.op}:${c.table}`)).toEqual([
      `select:${S}`,
      `select:${L}`,
      `select:${T}`,
      `select:${M}`,
      `select:${M}`,
      `insert:${M}`,
    ]);
    expect(st.calls[2]).toMatchObject({ lock: "update", ordered: true });
  });

  it.each([
    ["already_matched", [entry()], { lineMatched: true }],
    ["transactions_missing", [], {}],
    ["transaction_not_posted", [entry({ status: "voided" })], {}],
    ["transaction_account_mismatch", [entry({ bankAccountId: "other" })], {}],
    ["transaction_reconciled", [entry({ reconciled: true })], {}],
    ["transaction_matched_elsewhere", [entry()], { elsewhere: "txn-1" }],
    ["sum_mismatch", [entry({ amountCents: 4_999 })], {}],
    ["sum_mismatch", [entry({ flow: "expense" })], {}],
  ])("%s writes nothing", async (outcome, entries, opts) => {
    stage(entries, opts);
    expect((await match()).outcome).toBe(outcome);
    expect(writes()).toHaveLength(0);
  });

  it("an out-of-period row is refused", async () => {
    session();
    q("select", L, [{ ...LINE, inStatementPeriod: false }]);
    expect((await match()).outcome).toBe("out_of_period");
    expect(writes()).toHaveLength(0);
  });

  it("maps a unique violation to transaction_matched_elsewhere", async () => {
    stage([entry()]);
    st.insertError = Object.assign(new Error("dup"), { cause: { code: "23505" } });
    expect((await match()).outcome).toBe("transaction_matched_elsewhere");
  });
});

describe("T7: close evaluates what it reads after locking the entries", () => {
  const matchRow = entry({ bankLineId: "line-1", id: "txn-1" });
  const stage = (secondMatches: unknown[]) => {
    session();
    // first read of the ids, then the re-read
    q("select", M, [{ transactionId: "txn-1" }], secondMatches);
    q("select", L, [{ line: LINE, matchedTransactionId: "txn-1" }]);
  };

  it("an entry deleted between the reads blocks, and nothing is updated", async () => {
    session();
    q("select", M, [{ transactionId: "txn-1" }], []);
    q("select", L, [{ line: LINE, matchedTransactionId: null }]);
    const result = await closeSession({ sessionId, actorUserId: actor });
    expect(result).toMatchObject({ outcome: "blocked" });
    expect((result as { blockers: { code: string }[] }).blockers.map((b) => b.code)).toEqual([
      "unmatched_lines",
      "out_of_balance",
    ]);
    expect(writes()).toHaveLength(0);
  });

  it("locks the entries before reading rows and matches, then reconciles and closes", async () => {
    stage([matchRow]);
    expect(await closeSession({ sessionId, actorUserId: actor })).toEqual({
      outcome: "closed",
      clearedCount: 1,
    });
    expect(st.calls.map((c) => `${c.op}:${c.table}`)).toEqual([
      `select:${S}`,
      `select:${M}`,
      `select:${T}`,
      `select:${L}`,
      `select:${M}`,
      `update:${T}`,
      `update:${S}`,
    ]);
    expect(st.calls[2]).toMatchObject({ lock: "update", ordered: true });
    expect(st.calls[5].values).toMatchObject({
      reconciled: true,
      reconciledSessionId: sessionId,
    });
  });
});

describe("T8: upload", () => {
  const stored = { line: { ...LINE, dedupeKey: "old" }, matchedTransactionId: null };
  const upload = (over: { filename?: string; confirmAccount?: boolean } = {}) =>
    applyUpload({
      sessionId,
      rows: [ROW, { ...ROW, description: "SECOND", balanceCents: 100_000 }],
      pendingCount: 2,
      filename: "Chase1111_Activity_20010401.CSV",
      confirmAccount: false,
      ...over,
    });

  it("an unconfirmed wrong account writes nothing", async () => {
    session();
    q("select", A, [{ last4: "0000" }]);
    expect(await upload()).toEqual({ outcome: "wrong_account", reason: "account_digits" });
    expect(writes()).toHaveLength(0);
  });

  it("confirmed: inserts only the new row with no conflict clause and records the upload", async () => {
    session();
    q("select", A, [{ last4: "0000" }]);
    q("select", L, [stored]);
    const result = await upload({ confirmAccount: true });
    expect(result).toMatchObject({
      outcome: "applied",
      result: { rowsInFile: 2, added: 1, alreadyLoaded: 1, pendingNotLoaded: 2 },
    });
    const insert = st.calls.find((c) => c.op === "insert")!;
    expect(insert.conflictClause).toBeUndefined();
    expect(insert.values).toEqual([
      expect.objectContaining({ description: "SECOND", bankAccountId: "account-1", sessionId }),
    ]);
    expect(st.calls.find((c) => c.op === "update" && c.table === S)!.values).toMatchObject({
      csvRowCount: 2,
      bankBalanceCents: 105_000,
      bankBalanceDate: "2001-03-08",
    });
    expect(st.calls.some((c) => c.op === "delete")).toBe(false);
  });

  it("a header-only file still counts as a download and leaves the bank balance", async () => {
    session();
    await applyUpload({
      sessionId,
      rows: [],
      pendingCount: 0,
      filename: "a.csv",
      confirmAccount: false,
    });
    const set = st.calls.find((c) => c.op === "update")!.values;
    expect(set).toMatchObject({ csvRowCount: 0 });
    expect(set).not.toHaveProperty("bankBalanceCents");
  });
});

describe("T9: deadlock", () => {
  it.each(EVERY_WRITE)("%s maps 40P01 to try_again", async (_name, run) => {
    st.transactionError = Object.assign(new Error("deadlock"), { cause: { code: "40P01" } });
    expect((await run()).outcome).toBe("try_again");
  });

  it("any other error is thrown", async () => {
    st.transactionError = new Error("boom");
    await expect(unmatch({ sessionId, matchId: "m" })).rejects.toThrow("boom");
  });
});

describe("T10: create from a bank row", () => {
  const create = () =>
    createFromBankLine({ sessionId, bankLineId: "line-1", actorUserId: actor, values: createValues });

  it.each([
    ["already_matched", {}, [{ transactionId: "txn-9" }]],
    ["out_of_period", { inStatementPeriod: false }, []],
    ["zero_amount", { amountCents: 0 }, []],
  ])("%s inserts no transaction", async (outcome, line, matches) => {
    session();
    q("select", L, [{ ...LINE, ...line }]);
    q("select", M, matches);
    expect((await create()).outcome).toBe(outcome);
    expect(writes()).toHaveLength(0);
  });

  it("takes date, amount, account and entity from the locked row and session", async () => {
    session();
    q("select", L, [{ ...LINE, amountCents: -5_000 }]);
    q("select", A, [{ entityId: "club" }]);
    q("insert", T, [{ id: "txn-new" }]);
    q("insert", M, [{ id: "match-new" }]);
    expect(await create()).toEqual({
      outcome: "created",
      transactionId: "txn-new",
      matchId: "match-new",
    });
    expect(st.calls.find((c) => c.op === "insert" && c.table === T)!.values).toMatchObject({
      entityId: "club",
      bankAccountId: "account-1",
      txnDate: "2001-03-08",
      amountCents: 5_000,
      status: "posted",
      recordedByUserId: actor,
    });
  });
});

describe("reopen", () => {
  it("is refused under a later closed month and writes nothing", async () => {
    session({ status: "closed" });
    q("select", S, [
      { id: "s-april", statementPeriodStart: "2001-04-01", statementPeriodEnd: "2001-04-30" },
    ]);
    expect((await reopenSession({ sessionId, actorUserId: actor })).outcome).toBe(
      "later_month_closed",
    );
    expect(writes()).toHaveLength(0);
  });

  it("locks its entries in id order, then reverts them and opens", async () => {
    session({ status: "closed" });
    q("update", T, [{ id: "txn-1" }]);
    expect(await reopenSession({ sessionId, actorUserId: actor })).toEqual({
      outcome: "reopened",
      revertedTxnCount: 1,
    });
    expect(st.calls[2]).toMatchObject({ table: T, lock: "update", ordered: true });
    expect(writes().map((c) => c.table)).toEqual([T, S]);
  });
});

describe("an older file does not count as the end-of-month upload", () => {
  const upload = (postingDate: string) =>
    applyUpload({
      sessionId,
      rows: [{ ...ROW, postingDate }],
      pendingCount: 0,
      filename: "a.csv",
      confirmAccount: true,
    });
  const sessionUpdate = () =>
    st.calls.find((c) => c.op === "update" && c.table === S)!.values as Record<string, unknown>;
  const stored = { ...LINE, postingDate: "2001-03-20" };

  it("adds its rows but keeps the previous upload date and file name", async () => {
    session();
    q("select", A, [{ last4: null }]);
    q("select", L, [{ line: stored, matchedTransactionId: null }]);

    const r = await upload("2001-03-08");

    expect(r).toMatchObject({ outcome: "applied", result: { olderFile: true, added: 1 } });
    expect(sessionUpdate()).not.toHaveProperty("uploadedAt");
    expect(sessionUpdate()).not.toHaveProperty("csvFilename");
    expect(sessionUpdate()).not.toHaveProperty("bankBalanceCents");
  });

  it("a file that reaches the loaded date does update them", async () => {
    session();
    q("select", A, [{ last4: null }]);
    q("select", L, [{ line: stored, matchedTransactionId: null }]);

    const r = await upload("2001-03-20");

    expect(r).toMatchObject({ outcome: "applied", result: { olderFile: false } });
    expect(sessionUpdate()).toMatchObject({ csvFilename: "a.csv" });
    expect(sessionUpdate().uploadedAt).toBeInstanceOf(Date);
  });
});

describe("J1: judgeMatch refusal order", () => {
  const base = {
    lineAmountCents: 5_000,
    lineMatchIds: [] as string[],
    transactionIds: ["txn-1"],
    locked: [entry()],
    matchedElsewhere: [] as string[],
    accountId: "account-1",
  };
  const bad = entry({ status: "voided", bankAccountId: "other", reconciled: true, amountCents: 1 });

  it.each([
    ["already_matched", { lineMatchIds: ["x"], locked: [] }],
    ["transactions_missing", { locked: [], matchedElsewhere: ["txn-1"] }],
    ["transaction_not_posted", { locked: [bad] }],
    ["transaction_account_mismatch", { locked: [{ ...bad, status: "posted" }] }],
    [
      "transaction_reconciled",
      { locked: [{ ...bad, status: "posted", bankAccountId: "account-1" }] },
    ],
    ["transaction_matched_elsewhere", { matchedElsewhere: ["txn-1"], lineAmountCents: 1 }],
    ["sum_mismatch", { lineAmountCents: 1 }],
  ])("%s", (outcome, over) => {
    expect(judgeMatch({ ...base, ...over })?.outcome).toBe(outcome);
  });

  it("passes a legal match, ignoring other entries matched elsewhere", () => {
    expect(judgeMatch({ ...base, matchedElsewhere: ["txn-9"] })).toBeNull();
  });
});

describe("confirmSuggestions (DECISION-136)", () => {
  const AMOUNTS = [5_000, 6_000, 7_000];
  const pair = (n: number) => ({ bankLineId: `line-${n}`, transactionId: `txn-${n}` });
  const line = (n: number) => ({ ...LINE, id: `line-${n}`, amountCents: AMOUNTS[n - 1] });
  const book = (n: number, over: Record<string, unknown> = {}) =>
    entry({
      id: `txn-${n}`,
      amountCents: AMOUNTS[n - 1],
      txnDate: "2001-03-07",
      checkNumber: null,
      sweepLegTxnId: null,
      sweepBatchSize: 0,
      ...over,
    });

  type Stage = {
    lines?: { line: Record<string, unknown>; matchedTransactionId: string | null }[];
    locked?: unknown[];
    entries?: unknown[];
    matched?: string[];
    inserted?: number[];
  };
  /** Clear pairs unless overridden. */
  function stage(n: number, o: Stage = {}) {
    const all = Array.from({ length: n }, (_, i) => i + 1);
    const lines = o.lines ?? all.map((i) => ({ line: line(i), matchedTransactionId: null }));
    session();
    q("select", T, o.locked ?? all.map((i) => book(i)), o.entries ?? all.map((i) => book(i)));
    q("select", L, lines, lines.filter((l) => !l.matchedTransactionId).map((l) => l.line));
    q("select", M, (o.matched ?? []).map((transactionId) => ({ transactionId })));
    q("insert", M, (o.inserted ?? all).map((i) => ({ transactionId: `txn-${i}` })));
  }
  const confirm = (...ns: number[]) =>
    confirmSuggestions({ sessionId, pairs: ns.map(pair), actorUserId: actor });
  const inserts = () => st.calls.filter((c) => c.op === "insert");
  const result = async (...ns: number[]) => {
    const r = await confirm(...ns);
    if (r.outcome !== "confirmed") throw new Error(r.outcome);
    return r.result;
  };

  it.each([1, 3])("C1: %i pairs, one ordered entry lock first and one insert", async (n) => {
    const all = [1, 2, 3].slice(0, n);
    stage(n);
    expect((await result(...all)).matched).toEqual(all.map(pair));
    expect(st.calls.map((c) => `${c.op}:${c.table}`)).toEqual([
      `select:${S}`,
      `select:${T}`,
      `select:${L}`,
      `select:${L}`,
      `select:${T}`,
      `select:${M}`,
      `insert:${M}`,
    ]);
    expect(st.calls[1]).toMatchObject({ lock: "update", ordered: true });
    expect(st.calls.filter((c) => c.lock)).toHaveLength(2);
    expect(params(st.calls[1])).toEqual([...all.map((i) => `txn-${i}`), "account-1"]);
    expect(inserts()[0].conflictClause).toBe(true);
    expect(inserts()[0].values).toEqual(
      all.map((i) => ({ sessionId, ...pair(i), createdByUserId: actor })),
    );
  });

  it("C2: one stale pair among three is skipped and the rest are matched", async () => {
    stage(3, {
      locked: [book(1), book(2, { reconciled: true }), book(3)],
      entries: [book(1), book(3)],
      inserted: [1, 3],
    });
    expect(await result(1, 2, 3)).toEqual({
      matched: [pair(1), pair(3)],
      skipped: [{ ...pair(2), reason: "entry_unavailable" }],
    });
  });

  it("C3: a repeat post reports already_this_pair and inserts nothing", async () => {
    stage(1, {
      lines: [{ line: line(1), matchedTransactionId: "txn-1" }],
      entries: [],
      matched: ["txn-1"],
    });
    expect(await result(1)).toEqual({
      matched: [],
      skipped: [{ ...pair(1), reason: "already_this_pair" }],
    });
    expect(inserts()).toHaveLength(0);
  });

  const unmatchedLine = { line: line(1), matchedTransactionId: null };
  it.each<[string, string, Stage]>([
    ["row_gone", "the row was removed", { lines: [] }],
    [
      "row_already_matched",
      "the row took another entry",
      { lines: [{ line: line(1), matchedTransactionId: "txn-9" }] },
    ],
    ["entry_unavailable", "missing or moved", { locked: [], entries: [] }],
    ["entry_unavailable", "reconciled", { locked: [book(1, { reconciled: true })], entries: [] }],
    ["entry_unavailable", "voided", { locked: [book(1, { status: "voided" })], entries: [] }],
    ["entry_unavailable", "matched elsewhere", { matched: ["txn-1"], entries: [] }],
    ["entry_unavailable", "amount changed", { locked: [book(1, { amountCents: 1 })] }],
    [
      "no_longer_clear",
      "a second entry appeared",
      { lines: [unmatchedLine], entries: [book(1), book(1, { id: "txn-new" })] },
    ],
  ])("C4: %s when %s", async (reason, _why, o) => {
    stage(1, o);
    expect(await result(1)).toEqual({ matched: [], skipped: [{ ...pair(1), reason }] });
    expect(inserts()).toHaveLength(0);
  });

  it("C5: a pair the insert does not return is entry_unavailable", async () => {
    stage(2, { inserted: [2] });
    expect(await result(1, 2)).toEqual({
      matched: [pair(2)],
      skipped: [{ ...pair(1), reason: "entry_unavailable" }],
    });
  });

  it("C6: a suggestion that was not sent is not inserted", async () => {
    stage(2, { locked: [book(1)], inserted: [1] });
    await result(1);
    expect(inserts()[0].values).toEqual([expect.objectContaining(pair(1))]);
  });
});
