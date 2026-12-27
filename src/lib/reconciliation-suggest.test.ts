/**
 * S1-S16, P1-P5 (DECISION-136): the suggestion rule and the picker order.
 * Invented data only.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import {
  orderForPicker,
  suggestMatches,
  sweepBatchTotals,
  type SuggestEntry,
  type SuggestRow,
} from "./reconciliation-suggest";
import { groupSweepCandidates } from "@/components/admin/ledger/reconciliation-sweep-groups";

const row = (over: Partial<SuggestRow> = {}): SuggestRow => ({
  id: "r1",
  sessionId: "S",
  postingDate: "2001-08-15",
  amountCents: -2_500,
  checkOrSlipNumber: null,
  inStatementPeriod: true,
  notInLatest: false,
  ...over,
});

/** An entry that fits the default row, dated `daysBefore` before 2001-08-15. */
const entry = (over: Partial<SuggestEntry> = {}): SuggestEntry => ({
  id: "e1",
  txnDate: "2001-08-11",
  flow: "expense",
  amountCents: 2_500,
  checkNumber: null,
  sweepLegTxnId: null,
  sweepBatchSize: 0,
  ...over,
});

const before = (days: number) =>
  new Date(Date.UTC(2001, 7, 15 - days)).toISOString().slice(0, 10);

const run = (rows: SuggestRow[], entries: SuggestEntry[]) =>
  suggestMatches({ sessionId: "S", rows, entries });
const pairs = (rows: SuggestRow[], entries: SuggestEntry[]) =>
  run(rows, entries).map((s) => `${s.bankLineId}:${s.transactionId}`);

/** A sweep copy: income on a credit row. */
const copy = (id: string, amountCents: number, over: Partial<SuggestEntry> = {}) =>
  entry({ id, flow: "income", amountCents, sweepLegTxnId: "leg", sweepBatchSize: 2, ...over });
const credit = (id: string, amountCents: number) => row({ id, amountCents });

describe("suggestMatches", () => {
  it("S1: one row, one entry", () => {
    expect(run([row()], [entry()])).toEqual([
      { bankLineId: "r1", transactionId: "e1", basis: "amount", daysBefore: 4, preTicked: true },
    ]);
  });

  it.each([
    [180, 1],
    [181, 0],
    [-10, 1],
    [-11, 0],
  ])("S2: an entry %i days before the row gives %i suggestions", (days, n) => {
    expect(run([row()], [entry({ txnDate: before(days) })])).toHaveLength(n);
  });

  it.each([
    [30, true],
    [31, false],
    [-3, true],
    [-4, false],
  ])("S3: %i days before is pre-ticked: %s", (days, ticked) => {
    expect(run([row()], [entry({ txnDate: before(days) })])[0]).toMatchObject({
      daysBefore: days,
      preTicked: ticked,
    });
  });

  it("S3: a matching check number is ticked however old", () => {
    const out = run(
      [row({ checkOrSlipNumber: "101" })],
      [entry({ txnDate: before(136), checkNumber: "101" })],
    );
    expect(out[0]).toMatchObject({ basis: "check_number", daysBefore: 136, preTicked: true });
  });

  it("S4: two entries for one row, or two rows for one entry, suggest nothing", () => {
    expect(run([row()], [entry(), entry({ id: "e2" })])).toEqual([]);
    expect(run([row(), row({ id: "r2" })], [entry()])).toEqual([]);
  });

  it("S5: another session's row is a rival and is never emitted", () => {
    const april = row({ id: "r2", sessionId: "other", postingDate: "2001-08-16" });
    expect(run([row(), april], [entry()])).toEqual([]);
    expect(run([april], [entry()])).toEqual([]);
  });

  it("S6: the check number narrows several candidates, ignoring leading zeros", () => {
    const entries = [entry({ checkNumber: "101" }), entry({ id: "e2" })];
    expect(pairs([row({ checkOrSlipNumber: "0101" })], entries)).toEqual(["r1:e1"]);
  });

  it("S6: check numbers are ignored on a credit", () => {
    const entries = [
      entry({ flow: "income", checkNumber: "101" }),
      entry({ id: "e2", flow: "income", checkNumber: "999" }),
    ];
    expect(run([credit("r1", 2_500)].map((r) => ({ ...r, checkOrSlipNumber: "101" })), entries)).toEqual([]);
    const out = run([row({ amountCents: 2_500, checkOrSlipNumber: "7" })], [entries[1]]);
    expect(out[0]).toMatchObject({ transactionId: "e2", basis: "amount" });
  });

  it("S7: a conflicting check number is never suggested; a blank one is", () => {
    const r = [row({ checkOrSlipNumber: "101" })];
    expect(run(r, [entry({ checkNumber: "102" })])).toEqual([]);
    expect(pairs(r, [entry()])).toEqual(["r1:e1"]);
  });

  it("S8: a check row's exact entry that also fits a numberless row is not suggested", () => {
    const rows = [row({ checkOrSlipNumber: "101" }), row({ id: "r2" })];
    expect(run(rows, [entry({ checkNumber: "101" })])).toEqual([]);
  });

  it.each([
    ["flagged", { notInLatest: true }],
    ["out of period", { inStatementPeriod: false }],
  ])("S9: a %s row is neither suggested nor a rival", (_n, over) => {
    expect(run([row(over)], [entry()])).toEqual([]);
    expect(pairs([row(), row({ id: "r2", ...over })], [entry()])).toEqual(["r1:e1"]);
  });

  it("S9: a zero row gets nothing", () => {
    expect(run([row({ amountCents: 0 })], [entry({ amountCents: 0 })])).toEqual([]);
  });

  it("S10: an expense never fits a credit of the same size", () => {
    expect(run([row({ amountCents: 2_500 })], [entry()])).toEqual([]);
  });

  it("S11: a batch of two emits no copy, and its total blocks a row without freeing the entry", () => {
    const copies = [copy("c1", 1_000), copy("c2", 1_500)];
    expect(run([credit("r1", 1_000)], copies)).toEqual([]);
    const single = entry({ id: "e9", flow: "income", amountCents: 2_500 });
    expect(run([credit("r1", 2_500)], [...copies, single])).toEqual([]);
    // The blocked row still claims e9, so a second row for it gets nothing either.
    expect(run([credit("r1", 2_500), credit("r2", 2_500)], [...copies, single])).toEqual([]);
  });

  it("S12: a batch with a gift older than the window still blocks its total", () => {
    const entries = [
      copy("c1", 1_000, { txnDate: before(400) }),
      copy("c2", 1_500),
      entry({ id: "e9", flow: "income", amountCents: 2_500 }),
    ];
    expect(run([credit("r1", 2_500)], entries)).toEqual([]);
  });

  it("S13: the last unmatched copy of a larger batch is held back; a batch of one is not", () => {
    expect(run([credit("r1", 1_000)], [copy("c1", 1_000, { sweepBatchSize: 3 })])).toEqual([]);
    expect(pairs([credit("r1", 1_000)], [copy("c1", 1_000, { sweepBatchSize: 1 })])).toEqual([
      "r1:c1",
    ]);
  });

  it("S14: batch totals equal the picker's groups of two or more", () => {
    const entries = [
      copy("c1", 1_000),
      copy("c2", 1_500),
      copy("c3", 700, { sweepLegTxnId: "other" }),
      copy("c4", 800, { sweepLegTxnId: "other" }),
      copy("c5", 900, { sweepLegTxnId: "lone" }),
      entry(),
    ];
    const expected = groupSweepCandidates(entries)
      .filter((g) => g.count > 1)
      .map((g) => g.totalCents);
    expect(sweepBatchTotals(entries).sort()).toEqual(expected.sort());
    expect(expected).toHaveLength(2);
  });

  it("S15: ordered by posting date then line id, whatever the input order", () => {
    const rows = [
      row({ id: "rb", amountCents: -100 }),
      row({ id: "rc", amountCents: -200, postingDate: "2001-08-12" }),
      row({ id: "ra", amountCents: -300 }),
    ];
    const entries = [100, 200, 300].map((c) => entry({ id: `e${c}`, amountCents: c }));
    expect(run(rows, entries).map((s) => s.bankLineId)).toEqual(["rc", "ra", "rb"]);
  });

  it("S16: the module is client-safe", () => {
    const source = readFileSync("src/lib/reconciliation-suggest.ts", "utf8");
    expect(source).not.toMatch(/from "(@\/lib\/db|drizzle-orm|next\/|@\/components)/);
  });
});

describe("orderForPicker", () => {
  const line = { postingDate: "2001-08-15", amountCents: -2_500, checkOrSlipNumber: "101" };
  const ids = (list: { id: string }[]) => list.map((e) => e.id);

  it("P1: check match first, then closeness, date and id", () => {
    const entries = [
      entry({ id: "far", txnDate: "2001-08-01" }),
      entry({ id: "b", txnDate: "2001-08-13" }),
      entry({ id: "a", txnDate: "2001-08-13" }),
      entry({ id: "after", txnDate: "2001-08-17" }),
      entry({ id: "check", txnDate: "2001-01-01", checkNumber: "0101" }),
    ];
    const out = orderForPicker(line, entries);
    expect(ids(out.sameAmount)).toEqual(["check", "a", "b", "after", "far"]);
    expect([...out.checkMatchIds]).toEqual(["check"]);
  });

  it("P2: check numbers are ignored on a credit", () => {
    const out = orderForPicker({ ...line, amountCents: 2_500 }, [
      entry({ id: "old", flow: "income", txnDate: "2001-08-01", checkNumber: "101" }),
      entry({ id: "near", flow: "income", txnDate: "2001-08-14" }),
    ]);
    expect(ids(out.sameAmount)).toEqual(["near", "old"]);
    expect(out.checkMatchIds.size).toBe(0);
  });

  it("P3, P4: the rest keeps the input order and nothing is lost or repeated", () => {
    const entries = [
      entry({ id: "z", amountCents: 1 }),
      entry({ id: "s" }),
      entry({ id: "a", amountCents: 2 }),
      entry({ id: "inc", flow: "income" }),
    ];
    const out = orderForPicker(line, entries);
    expect(ids(out.rest)).toEqual(["z", "a", "inc"]);
    expect(ids([...out.sameAmount, ...out.rest]).sort()).toEqual(["a", "inc", "s", "z"]);
  });

  it("P5: no date window applies", () => {
    const out = orderForPicker(line, [entry({ txnDate: "1990-01-01" })]);
    expect(out.sameAmount).toHaveLength(1);
  });
});
