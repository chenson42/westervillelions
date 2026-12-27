/** F1-F10 (DECISION-136): fund and category prefill. Invented data only. */
import { describe, it, expect } from "vitest";
import {
  descriptionKey,
  isPrefillSkipped,
  planPrefills,
  prefillSince,
  type PrefillHistoryRow,
  type PrefillTarget,
} from "./reconciliation-prefill";

const hist = (over: Partial<PrefillHistoryRow> = {}): PrefillHistoryRow => ({
  bankLineId: "h1",
  postingDate: "2001-02-05",
  amountCents: -2_500,
  description: "ACME UTILITY 111",
  rawType: "ACH_DEBIT",
  matchedAt: new Date("2001-03-01T00:00:00Z"),
  fundId: "admin",
  categoryId: "utilities",
  transferGroupId: null,
  sweepLegTxnId: null,
  ...over,
});

const target = (over: Partial<PrefillTarget> = {}): PrefillTarget => ({
  id: "t1",
  postingDate: "2001-03-05",
  amountCents: -2_600,
  description: "Acme Utility 222",
  rawType: "ACH_DEBIT",
  inStatementPeriod: true,
  matchedTransactionIds: [],
  ...over,
});

const funds = [
  { id: "admin", kind: "admin" },
  { id: "activity", kind: "activity" },
];
const categories = [
  { id: "utilities", fundKind: "admin", flow: "expense" },
  { id: "supplies", fundKind: "admin", flow: "expense" },
  { id: "dues", fundKind: "admin", flow: "income" },
  { id: "projects", fundKind: "activity", flow: "expense" },
];

const plan = (history: PrefillHistoryRow[], t: PrefillTarget = target()) =>
  planPrefills({ targets: [t], history, funds, categories })[t.id];

const FULL = { fundId: "admin", categoryId: "utilities", fromDate: "2001-02-05" };

describe("descriptionKey and skipping", () => {
  it("F1: letters-only words, order and repeats kept", () => {
    expect(descriptionKey("Acme Utility 12345 web id: 9x8y")).toBe("ACME UTILITY WEB ID");
    expect(descriptionKey("pay-pal  pay")).toBe("PAY PAL PAY");
    expect(descriptionKey("123 456")).toBe("");
  });

  it.each([
    [{ rawType: "CHECK_PAID", description: "anything" }, true],
    [{ rawType: null, description: "check 12" }, true],
    [{ rawType: null, description: "Deposit slip" }, true],
    [{ rawType: "CHECK_DEPOSIT", description: "REMOTE ONLINE DEPOSIT" }, false],
  ])("F2: %o skipped is %s", (r, skipped) => {
    expect(isPrefillSkipped(r)).toBe(skipped);
  });
});

describe("planPrefills", () => {
  it("fills fund and category from the last similar row", () => {
    expect(plan([hist()])).toEqual(FULL);
  });

  it("F3: empty keys never match each other", () => {
    expect(plan([hist({ description: "111" })], target({ description: "222" }))).toBeUndefined();
  });

  it("F4: debit and credit history are separate", () => {
    expect(plan([hist({ amountCents: 2_500 })])).toBeUndefined();
  });

  it("F5: the newest row on or before the target wins", () => {
    const history = [
      hist({ categoryId: "supplies", postingDate: "2001-01-05", bankLineId: "old" }),
      hist(),
      hist({ categoryId: "supplies", postingDate: "2001-03-06", bankLineId: "later" }),
    ];
    expect(plan(history)).toEqual(FULL);
  });

  it("F5: on the same date the latest match wins", () => {
    const history = [
      hist({ bankLineId: "a", matchedAt: new Date("2001-03-02T00:00:00Z") }),
      hist({ bankLineId: "b", categoryId: "supplies" }),
    ];
    expect(plan(history)?.categoryId).toBe("utilities");
  });

  it("F6: several entries count only when they agree", () => {
    expect(plan([hist(), hist()])).toEqual(FULL);
    expect(plan([hist(), hist({ categoryId: "supplies" })])).toBeUndefined();
    expect(plan([hist(), hist({ fundId: "activity" })])).toBeUndefined();
    expect(plan([hist(), hist({ categoryId: null })])).toBeUndefined();
  });

  it.each([{ transferGroupId: "g" }, { sweepLegTxnId: "l" }])(
    "F7: an entry with %o is no source",
    (over) => {
      expect(plan([hist(over)])).toBeUndefined();
    },
  );

  it("F8: an unknown fund gives nothing", () => {
    expect(plan([hist({ fundId: "gone" })])).toBeUndefined();
  });

  it.each([null, "gone", "projects", "dues"])(
    "F8: category %s leaves the fund only, with no reach back",
    (categoryId) => {
      const older = hist({ bankLineId: "old", postingDate: "2001-01-05" });
      expect(plan([older, hist({ categoryId })])).toEqual({ ...FULL, categoryId: null });
    },
  );

  it.each([
    { matchedTransactionIds: ["x"] },
    { inStatementPeriod: false },
    { amountCents: 0 },
    { rawType: "CHECK_PAID" },
  ])("F9: a target with %o gets nothing", (over) => {
    expect(plan([hist(), hist({ bankLineId: "c", amountCents: 1 })], target(over))).toBeUndefined();
  });

  it("F10: history starts on the first of the month, 24 months back", () => {
    expect(prefillSince("2001-03-15")).toBe("1999-03-01");
    expect(prefillSince("2004-02-29")).toBe("2002-02-01");
  });
});
