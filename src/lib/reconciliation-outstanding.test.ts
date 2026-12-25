import { describe, it, expect } from "vitest";
import { summarizeOutstanding, type OutstandingInput } from "./reconciliation-outstanding";

const txn = (id: string, txnDate: string, flow: string, amountCents: number): OutstandingInput => ({
  id,
  txnDate,
  flow,
  amountCents,
  party: null,
  memo: null,
  checkNumber: null,
  paymentMethod: null,
});

const NOV = { start: "2026-11-01", end: "2026-11-30", closingBalanceCents: 233_722 };

describe("summarizeOutstanding", () => {
  it("income is a deposit in transit, an expense an outstanding payment", () => {
    const s = summarizeOutstanding(
      [txn("a", "2026-11-13", "income", 50_000), txn("b", "2026-11-21", "income", 50_000), txn("c", "2026-11-20", "expense", 7_500)],
      NOV,
    );
    expect(s.depositsInTransit.map((i) => i.id)).toEqual(["a", "b"]);
    expect(s.outstandingPayments.map((i) => i.id)).toEqual(["c"]);
    expect(s.depositsInTransitCents).toBe(100_000);
    expect(s.outstandingPaymentsCents).toBe(7_500);
  });

  it("adjusted balance = closing + deposits in transit − outstanding payments", () => {
    const s = summarizeOutstanding(
      [txn("a", "2026-11-13", "income", 100_000), txn("c", "2026-11-20", "expense", 7_500)],
      NOV,
    );
    expect(s.adjustedBankBalanceCents).toBe(233_722 + 100_000 - 7_500);
  });

  it("leaves out entries dated after the statement's last day (inclusive end)", () => {
    const s = summarizeOutstanding(
      [txn("in", "2026-11-30", "income", 100), txn("out", "2026-12-01", "income", 999)],
      NOV,
    );
    expect(s.depositsInTransit.map((i) => i.id)).toEqual(["in"]);
    expect(s.adjustedBankBalanceCents).toBe(233_722 + 100);
  });

  it("flags entries dated before the statement's first day", () => {
    const s = summarizeOutstanding(
      [txn("old", "2026-10-31", "expense", 100), txn("new", "2026-11-01", "expense", 100)],
      NOV,
    );
    expect(s.outstandingPayments.map((i) => [i.id, i.fromEarlierPeriod])).toEqual([
      ["old", true],
      ["new", false],
    ]);
  });

  it("nothing outstanding: empty lists and the closing balance unchanged", () => {
    const s = summarizeOutstanding([], NOV);
    expect(s.depositsInTransit).toEqual([]);
    expect(s.outstandingPayments).toEqual([]);
    expect(s.adjustedBankBalanceCents).toBe(233_722);
  });

  it("blank closing balance: both lists and totals, no adjusted balance (O1)", () => {
    const s = summarizeOutstanding([txn("a", "2026-11-13", "income", 100)], {
      ...NOV,
      closingBalanceCents: null,
    });
    expect(s.depositsInTransitCents).toBe(100);
    expect(s.adjustedBankBalanceCents).toBeNull();
  });
});
