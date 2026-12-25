import { describe, it, expect } from "vitest";
import {
  closeBlockers,
  closeBlockerMessage,
  linesWithEntriesMismatch,
  type CloseLine,
  type CloseMatch,
  type CloseSessionFacts,
} from "./reconciliation-close";

const session: CloseSessionFacts = {
  bankAccountId: "acct",
  statementPeriodEnd: "2001-03-31",
  openingBalanceCents: 100_000,
  closingBalanceCents: 106_000,
  uploadedAt: new Date("2001-04-02T15:00:00Z"),
};
const lines: CloseLine[] = [
  { id: "l1", amountCents: 10_000, inStatementPeriod: true },
  { id: "l2", amountCents: -4_000, inStatementPeriod: true },
];
const match = (bankLineId: string, id: string, flow: string, amountCents: number): CloseMatch => ({
  bankLineId,
  id,
  flow,
  amountCents,
  status: "posted",
  bankAccountId: "acct",
});
const matches = [match("l1", "t1", "income", 10_000), match("l2", "t2", "expense", 4_000)];
const codes = (i: Parameters<typeof closeBlockers>[0]) => closeBlockers(i).map((b) => b.code);

describe("closeBlockers", () => {
  it("C1 all satisfied: no blockers", () => {
    expect(closeBlockers({ session, lines, matches })).toEqual([]);
  });

  it("C2 names missing balances; 0.00 is a value and no out_of_balance while blank", () => {
    expect(
      closeBlockers({ session: { ...session, openingBalanceCents: null, closingBalanceCents: null }, lines, matches }),
    ).toEqual([{ code: "balance_missing", missing: ["opening", "closing"] }]);
    expect(closeBlockers({ session: { ...session, closingBalanceCents: null }, lines, matches })).toEqual([
      { code: "balance_missing", missing: ["closing"] },
    ]);
    expect(
      closeBlockers({ session: { ...session, openingBalanceCents: 0, closingBalanceCents: 6_000 }, lines, matches }),
    ).toEqual([]);
  });

  it.each([
    [null, true],
    ["2001-03-31T16:00:00Z", true],
    // April 1 in UTC, still March 31 in Eastern time.
    ["2001-04-01T03:00:00Z", true],
    ["2001-04-01T12:00:00Z", false],
  ])("C3 upload at %s blocks: %s", (at, blocked) => {
    const uploadedAt = at === null ? null : new Date(at);
    expect(codes({ session: { ...session, uploadedAt }, lines, matches })).toEqual(
      blocked ? ["upload_not_after_period_end"] : [],
    );
  });

  it("C4 only in-period unmatched rows block", () => {
    const extra: CloseLine[] = [
      ...lines,
      { id: "other-month", amountCents: 5, inStatementPeriod: false },
      { id: "l3", amountCents: 0, inStatementPeriod: true },
    ];
    expect(closeBlockers({ session, lines: extra, matches })).toEqual([
      { code: "unmatched_lines", bankLineIds: ["l3"] },
    ]);
  });

  it("C5 a batch with an entry gone no longer adds up, flow signs applied", () => {
    const line: CloseLine[] = [{ id: "b", amountCents: 7_000, inStatementPeriod: true }];
    const batch = [match("b", "a", "income", 10_000), match("b", "c", "expense", 3_000)];
    expect(linesWithEntriesMismatch(line, batch)).toEqual([]);
    expect(linesWithEntriesMismatch(line, batch.slice(0, 1))).toEqual(["b"]);
    expect(linesWithEntriesMismatch(line, [])).toEqual([]);
    expect(linesWithEntriesMismatch([{ ...line[0], inStatementPeriod: false }], batch.slice(0, 1))).toEqual([]);
    expect(
      codes({ session: { ...session, closingBalanceCents: 107_000 }, lines: line, matches: batch.slice(0, 1) }),
    ).toEqual(["entries_mismatch"]);
  });

  it("C6 refuses an entry not posted or on another account, each id once", () => {
    const bad: CloseMatch[] = [
      { ...matches[0], status: "void" },
      { ...matches[1], bankAccountId: "elsewhere" },
    ];
    expect(closeBlockers({ session, lines, matches: bad })).toEqual([
      { code: "transaction_not_posted", transactionIds: ["t1"] },
      { code: "transaction_account_mismatch", transactionIds: ["t2"] },
    ]);
    expect(codes({ session, lines, matches: [{ ...matches[0], bankAccountId: null }, matches[1]] })).toEqual([
      "transaction_account_mismatch",
    ]);
  });

  it("C7 reports the delta", () => {
    expect(closeBlockers({ session: { ...session, closingBalanceCents: 107_200 }, lines, matches })).toEqual([
      { code: "out_of_balance", deltaCents: 1_200 },
    ]);
  });
});

describe("closeBlockerMessage", () => {
  it("C8 words every blocker, singular and plural", () => {
    expect(closeBlockerMessage({ code: "balance_missing", missing: ["closing"] })).toBe(
      "Enter the statement closing balance.",
    );
    expect(closeBlockerMessage({ code: "balance_missing", missing: ["opening"] })).toBe(
      "Enter the statement opening balance.",
    );
    expect(closeBlockerMessage({ code: "balance_missing", missing: ["opening", "closing"] })).toBe(
      "Enter the statement opening and closing balances.",
    );
    expect(closeBlockerMessage({ code: "upload_not_after_period_end", periodEnd: "2001-03-31" })).toBe(
      "Upload a download made after March 31, 2001, so nothing from the end of the month is missed.",
    );
    expect(closeBlockerMessage({ code: "unmatched_lines", bankLineIds: ["a"] })).toBe(
      "1 bank row is still unmatched.",
    );
    expect(closeBlockerMessage({ code: "unmatched_lines", bankLineIds: ["a", "b", "c"] })).toBe(
      "3 bank rows are still unmatched.",
    );
    expect(closeBlockerMessage({ code: "entries_mismatch", bankLineIds: ["a"] })).toBe(
      "1 matched row no longer adds up. Unmatch it and match again.",
    );
    expect(closeBlockerMessage({ code: "entries_mismatch", bankLineIds: ["a", "b"] })).toBe(
      "2 matched rows no longer add up. Unmatch them and match again.",
    );
    expect(closeBlockerMessage({ code: "transaction_not_posted", transactionIds: ["a"] })).toBe(
      "A matched ledger entry is no longer posted. Unmatch it before closing.",
    );
    expect(closeBlockerMessage({ code: "transaction_account_mismatch", transactionIds: ["a"] })).toBe(
      "A matched ledger entry is now on a different bank account. Unmatch it before closing.",
    );
    expect(closeBlockerMessage({ code: "out_of_balance", deltaCents: -1_200 })).toBe(
      "Does not balance: off by $12.00.",
    );
  });
});
