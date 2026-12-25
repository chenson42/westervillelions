import { describe, it, expect } from "vitest";
import {
  splitCsvLine,
  validateChaseCsvHeader,
  parseChaseCsvRow,
  bankLineDedupeKey,
  computeTieOut,
  validatePeriodOverlap,
  computePeriodGapWarning,
  computeSelectionSummary,
  type ChaseCsvColumnIndex,
  classifyOutOfPeriodLines,
  parseBalanceInput,
  formatBankDollars,
  defaultSessionPeriod,
  openingSuggestion,
  loadedThroughDate,
  checkBankBalance,
  isRemovableLine,
} from "./reconciliation";

// Full, correctly-ordered Chase header, used as the base fixture for
// row-parsing tests below.
const FULL_HEADER = ["Posting Date", "Description", "Amount", "Type", "Balance", "Check or Slip #"];

function headerColumnIndex(): ChaseCsvColumnIndex {
  const result = validateChaseCsvHeader(FULL_HEADER);
  if (!result.valid) throw new Error("test fixture header should be valid");
  return result.columnIndex;
}

describe("splitCsvLine", () => {
  it("splits a simple unquoted line", () => {
    expect(splitCsvLine("a,b,c")).toEqual(["a", "b", "c"]);
  });

  it("handles a quoted field containing a comma", () => {
    expect(splitCsvLine('01/02/2025,"Payment, Inc.",-45.00')).toEqual([
      "01/02/2025",
      "Payment, Inc.",
      "-45.00",
    ]);
  });

  it("handles an escaped double-quote inside a quoted field", () => {
    expect(splitCsvLine('a,"say ""hi""",c')).toEqual(["a", 'say "hi"', "c"]);
  });
});

describe("validateChaseCsvHeader", () => {
  it("1. valid full header", () => {
    const result = validateChaseCsvHeader(FULL_HEADER);
    expect(result.valid).toBe(true);
  });

  it("2. missing Posting Date names that column specifically", () => {
    const result = validateChaseCsvHeader(["Description", "Amount", "Type", "Balance", "Check or Slip #"]);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain("Posting Date");
    }
  });

  it("3. missing Check or Slip # names that column specifically", () => {
    const result = validateChaseCsvHeader(["Posting Date", "Description", "Amount", "Type", "Balance"]);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.error).toContain("Check or Slip #");
    }
  });

  it("4. header columns reordered is still valid (order-independent)", () => {
    const result = validateChaseCsvHeader([
      "Check or Slip #",
      "Balance",
      "Type",
      "Amount",
      "Description",
      "Posting Date",
    ]);
    expect(result.valid).toBe(true);
  });

  it("5. whitespace/case variance is still valid (trim + case-insensitive)", () => {
    const result = validateChaseCsvHeader([
      " posting date ",
      "DESCRIPTION",
      "  Amount",
      "type ",
      "Balance",
      "check or slip #",
    ]);
    expect(result.valid).toBe(true);
  });
});

describe("parseChaseCsvRow", () => {
  const columnIndex = headerColumnIndex();

  it("6. debit row, '-45.00' parses to amountCents: -4500", () => {
    const result = parseChaseCsvRow(
      ["01/15/2025", "Check #1234", "-45.00", "CHECK_PAID", "1000.00", "1234"],
      columnIndex,
      1,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.row.amountCents).toBe(-4500);
  });

  it("7. credit row, '1,234.56' parses comma-thousands to amountCents: 123456", () => {
    const result = parseChaseCsvRow(
      ["01/16/2025", "Zeffy Payout", "1,234.56", "ACH_CREDIT", "2234.56", ""],
      columnIndex,
      2,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.row.amountCents).toBe(123456);
  });

  it("8. blank Check or Slip # parses to null, not empty string", () => {
    const result = parseChaseCsvRow(
      ["01/17/2025", "Bank fee", "-5.00", "FEE", "2229.56", ""],
      columnIndex,
      3,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.row.checkOrSlipNumber).toBeNull();
  });

  it('9. Check or Slip # = "DEP" on a credit row is stored verbatim, no rejection', () => {
    const result = parseChaseCsvRow(
      ["01/18/2025", "Deposit", "500.00", "DEPOSIT", "2729.56", "DEP"],
      columnIndex,
      4,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.row.checkOrSlipNumber).toBe("DEP");
  });

  it("10. unparseable Amount ('N/A') returns a named row-level error, not a thrown exception or silent 0", () => {
    const result = parseChaseCsvRow(
      ["01/19/2025", "Mystery row", "N/A", "OTHER", "2729.56", ""],
      columnIndex,
      5,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.rowNumber).toBe(5);
      expect(result.error).toContain("N/A");
      expect(result.error).toContain("Row 5");
    }
  });
});

describe("bankLineDedupeKey", () => {
  it("11. same inputs produce the same key (determinism)", () => {
    const row = {
      postingDate: "2025-01-15",
      description: "Check #1234",
      amountCents: -4500,
      checkOrSlipNumber: "1234",
    };
    expect(bankLineDedupeKey(row)).toBe(bankLineDedupeKey({ ...row }));
  });

  it("12. differing checkOrSlipNumber (null vs 'DEP') with identical date/description/amount produces different keys", () => {
    const base = {
      postingDate: "2025-01-18",
      description: "Deposit",
      amountCents: 50000,
    };
    const keyA = bankLineDedupeKey({ ...base, checkOrSlipNumber: null });
    const keyB = bankLineDedupeKey({ ...base, checkOrSlipNumber: "DEP" });
    expect(keyA).not.toBe(keyB);
  });

  it("13. identical date/description/amount/check rows get distinct keys by occurrenceIndex (five same-day 'REMOTE ONLINE DEPOSIT # 1' lines)", () => {
    const row = {
      postingDate: "2025-08-07",
      description: "REMOTE ONLINE DEPOSIT # 1",
      amountCents: 10000,
      checkOrSlipNumber: null,
    };
    const keys = [0, 1, 2, 3, 4].map((i) => bankLineDedupeKey(row, i));
    expect(new Set(keys).size).toBe(5);
  });

  it("14. occurrenceIndex defaults to 0, matching the retry-of-the-same-upload case", () => {
    const row = {
      postingDate: "2025-01-18",
      description: "Deposit",
      amountCents: 50000,
      checkOrSlipNumber: null,
    };
    expect(bankLineDedupeKey(row)).toBe(bankLineDedupeKey(row, 0));
  });
});

describe("computeTieOut", () => {
  it("13. exact balance is balanced with zero delta", () => {
    const result = computeTieOut({
      openingBalanceCents: 100000,
      closingBalanceCents: 105000,
      matchedLineAmountsCents: [10000, -5000],
    });
    expect(result.balanced).toBe(true);
    expect(result.deltaCents).toBe(0);
  });

  it("14. off by one cent is unbalanced, deltaCents: 1 (positive = stated closing exceeds computed)", () => {
    const result = computeTieOut({
      openingBalanceCents: 100000,
      closingBalanceCents: 105001,
      matchedLineAmountsCents: [10000, -5000],
    });
    expect(result.balanced).toBe(false);
    expect(result.deltaCents).toBe(1);
  });

  it("15. zero matched lines, opening === closing is balanced (no cleared activity this period)", () => {
    const result = computeTieOut({
      openingBalanceCents: 250000,
      closingBalanceCents: 250000,
      matchedLineAmountsCents: [],
    });
    expect(result.balanced).toBe(true);
    expect(result.deltaCents).toBe(0);
  });
});

describe("validatePeriodOverlap", () => {
  it("16. back-to-back periods (existing.end === new.start - 1 day) do not overlap", () => {
    const result = validatePeriodOverlap(
      { start: "2025-07-01", end: "2025-07-31" },
      [{ id: "s1", start: "2025-06-01", end: "2025-06-30" }],
    );
    expect(result.overlap).toBe(false);
  });

  it("17. new period fully inside an existing session's period overlaps, names the conflicting period", () => {
    const result = validatePeriodOverlap(
      { start: "2025-07-10", end: "2025-07-15" },
      [{ id: "s1", start: "2025-07-01", end: "2025-07-31" }],
    );
    expect(result.overlap).toBe(true);
    if (result.overlap) {
      expect(result.conflictingSessionId).toBe("s1");
      expect(result.conflictingPeriod).toEqual({ start: "2025-07-01", end: "2025-07-31" });
    }
  });

  it("18. partial overlap (new starts inside, ends after, an existing period) overlaps", () => {
    const result = validatePeriodOverlap(
      { start: "2025-07-20", end: "2025-08-10" },
      [{ id: "s1", start: "2025-07-01", end: "2025-07-31" }],
    );
    expect(result.overlap).toBe(true);
  });

  it("19. boundary case: new.start === existing.end (shared single day) is an overlap", () => {
    const result = validatePeriodOverlap(
      { start: "2025-07-31", end: "2025-08-31" },
      [{ id: "s1", start: "2025-07-01", end: "2025-07-31" }],
    );
    expect(result.overlap).toBe(true);
  });
});

describe("computePeriodGapWarning", () => {
  it("20. new.start === priorPeriodEnd + 1 day returns null (perfectly contiguous)", () => {
    expect(computePeriodGapWarning("2025-07-01", "2025-06-30")).toBeNull();
  });

  it("21. new.start more than one day after priorPeriodEnd returns a warning naming the gap length", () => {
    const warning = computePeriodGapWarning("2025-08-01", "2025-06-30");
    expect(warning).not.toBeNull();
    expect(warning).toContain("31-day gap");
  });

  it("22. priorPeriodEnd === null (first-ever session for this account) returns null", () => {
    expect(computePeriodGapWarning("2025-07-01", null)).toBeNull();
  });
});

describe("computeSelectionSummary", () => {
  it("23. a batch of income rows summing exactly to a credit bank line is balanced", () => {
    const result = computeSelectionSummary(
      [
        { flow: "income", amountCents: 57600 },
        { flow: "income", amountCents: 12000 },
      ],
      69600,
    );
    expect(result.selectedSumCents).toBe(69600);
    expect(result.deltaCents).toBe(0);
    expect(result.balanced).toBe(true);
  });

  it("24. short by a cent yields a positive deltaCents and is not balanced", () => {
    const result = computeSelectionSummary([{ flow: "income", amountCents: 69599 }], 69600);
    expect(result.deltaCents).toBe(1);
    expect(result.balanced).toBe(false);
  });

  it("25. over by a cent yields a negative deltaCents and is not balanced", () => {
    const result = computeSelectionSummary([{ flow: "income", amountCents: 69601 }], 69600);
    expect(result.deltaCents).toBe(-1);
    expect(result.balanced).toBe(false);
  });

  it("26. a batch of expense rows sums (signed negative) exactly to a debit bank line", () => {
    const result = computeSelectionSummary(
      [
        { flow: "expense", amountCents: 4000 },
        { flow: "expense", amountCents: 2500 },
      ],
      -6500,
    );
    expect(result.selectedSumCents).toBe(-6500);
    expect(result.balanced).toBe(true);
  });

  it("27. an empty selection against a non-zero bank line is unbalanced with the full amount as delta", () => {
    const result = computeSelectionSummary([], 69600);
    expect(result.selectedSumCents).toBe(0);
    expect(result.deltaCents).toBe(69600);
    expect(result.balanced).toBe(false);
  });

  it("28. a heterogeneous income+expense batch nets correctly against a credit line", () => {
    const result = computeSelectionSummary(
      [
        { flow: "income", amountCents: 10000 },
        { flow: "expense", amountCents: 2000 },
      ],
      8000,
    );
    expect(result.selectedSumCents).toBe(8000);
    expect(result.balanced).toBe(true);
  });
});

describe("classifyOutOfPeriodLines (2026-12-03)", () => {
  const CLOSED = [{ start: "2026-09-01", end: "2026-09-30" }];
  const line = (id: string, over: Partial<{ postingDate: string; description: string; amountCents: number; checkOrSlipNumber: string | null }> = {}) => ({
    id,
    postingDate: "2026-09-21",
    description: "REMOTE ONLINE DEPOSIT #          1",
    amountCents: 12_000,
    checkOrSlipNumber: "1",
    ...over,
  });
  const copy = (id: string, matched: boolean, periodStart = "2026-09-01", over = {}) => ({
    ...line(id, over),
    sessionId: `s-${periodStart}`,
    periodStart,
    matched,
  });

  it("a matched in-period copy elsewhere is reconciled in that month", () => {
    const r = classifyOutOfPeriodLines([line("a")], [copy("x", true)], CLOSED);
    expect(r.get("a")).toEqual({ kind: "reconciled", periodStart: "2026-09-01", sessionId: "s-2026-09-01" });
  });

  it("an unmatched copy elsewhere is unmatched_elsewhere", () => {
    expect(classifyOutOfPeriodLines([line("a")], [copy("x", false)], CLOSED).get("a")?.kind).toBe("unmatched_elsewhere");
  });

  it("no copy in any period is in_no_period (the late back-dated posting)", () => {
    expect(classifyOutOfPeriodLines([line("a")], [], CLOSED).get("a")).toEqual({ kind: "in_no_period" });
  });

  it("ignores the occurrence index and description case/spacing at the ends", () => {
    const r = classifyOutOfPeriodLines([line("a", { description: "  remote online deposit #          1 " })], [copy("x", true)], CLOSED);
    expect(r.get("a")?.kind).toBe("reconciled");
  });

  it("pairs identical rows one-to-one, matched copies first; the extra copy is in_no_period", () => {
    const r = classifyOutOfPeriodLines(
      [line("a"), line("b"), line("c")],
      [copy("x", false), copy("y", true)],
      CLOSED,
    );
    expect([r.get("a")?.kind, r.get("b")?.kind, r.get("c")?.kind]).toEqual([
      "reconciled",
      "unmatched_elsewhere",
      "in_no_period",
    ]);
  });

  it("a different amount, date or check number is not a copy", () => {
    const r = classifyOutOfPeriodLines(
      [line("a"), line("b"), line("c")],
      [copy("x", true, "2026-09-01", { amountCents: 12_001 }), copy("y", true, "2026-09-01", { postingDate: "2026-09-22" }), copy("z", true, "2026-09-01", { checkOrSlipNumber: null })],
      CLOSED,
    );
    expect([...r.values()].every((s) => s.kind === "in_no_period")).toBe(true);
  });
});

describe("classifyOutOfPeriodLines: open or unstarted months (R6, DECISION-135)", () => {
  const row = (id: string, postingDate: string) => ({
    id,
    postingDate,
    description: "DEPOSIT",
    amountCents: 500,
    checkOrSlipNumber: null,
  });
  const closed = [{ start: "2001-02-01", end: "2001-02-28" }];

  it("belongs_to its month when no closed period covers the date", () => {
    const r = classifyOutOfPeriodLines([row("a", "2001-04-17")], [], closed);
    expect(r.get("a")).toEqual({ kind: "belongs_to", monthStart: "2001-04-01" });
  });

  it("in_no_period on both boundaries of a closed period", () => {
    const r = classifyOutOfPeriodLines([row("a", "2001-02-01"), row("b", "2001-02-28")], [], closed);
    expect([r.get("a")?.kind, r.get("b")?.kind]).toEqual(["in_no_period", "in_no_period"]);
  });

  it("a copy elsewhere wins over the closed-period test", () => {
    const r = classifyOutOfPeriodLines(
      [row("a", "2001-02-10")],
      [{ ...row("x", "2001-02-10"), sessionId: "s", periodStart: "2001-02-01", matched: false }],
      closed,
    );
    expect(r.get("a")?.kind).toBe("unmatched_elsewhere");
  });
});

describe("computeTieOut with blank balances (R1)", () => {
  it.each([
    [null, 100],
    [100, null],
    [null, null],
  ])("opening %s / closing %s: no delta, not balanced", (opening, closing) => {
    const r = computeTieOut({
      openingBalanceCents: opening,
      closingBalanceCents: closing,
      matchedLineAmountsCents: [],
    });
    expect(r.deltaCents).toBeNull();
    expect(r.balanced).toBe(false);
    expect(r.openingBalanceCents).toBe(opening);
    expect(r.closingBalanceCents).toBe(closing);
  });

  it("0.00 is a value, not a blank", () => {
    const r = computeTieOut({ openingBalanceCents: 0, closingBalanceCents: 0, matchedLineAmountsCents: [] });
    expect(r.balanced).toBe(true);
  });
});

describe("parseBalanceInput and formatBankDollars (R2)", () => {
  it("blank is null, zero stays zero", () => {
    expect(parseBalanceInput("")).toEqual({ ok: true, cents: null });
    expect(parseBalanceInput("   ")).toEqual({ ok: true, cents: null });
    expect(parseBalanceInput("0")).toEqual({ ok: true, cents: 0 });
    expect(parseBalanceInput("0.00")).toEqual({ ok: true, cents: 0 });
  });

  it("reads money text, including a negative and separators", () => {
    expect(parseBalanceInput("-45.10")).toEqual({ ok: true, cents: -4510 });
    expect(parseBalanceInput("$1,234.56")).toEqual({ ok: true, cents: 123456 });
  });

  it("refuses non-numbers, fractions of a cent and values past int4", () => {
    for (const raw of ["abc", "1.234", "1e3", "21474836.48", "-21474836.49"]) {
      expect(parseBalanceInput(raw)).toEqual({ ok: false });
    }
    expect(parseBalanceInput("21474836.47")).toEqual({ ok: true, cents: 2147483647 });
  });

  it("formats signed dollars without separators", () => {
    expect(formatBankDollars(-4500)).toBe("-$45.00");
    expect(formatBankDollars(108500)).toBe("$1085.00");
    expect(formatBankDollars(0)).toBe("$0.00");
  });
});

describe("defaultSessionPeriod (R3)", () => {
  it("no session yet: the month before today's", () => {
    expect(defaultSessionPeriod(null, "2001-03-15")).toEqual({ start: "2001-02-01", end: "2001-02-28" });
    expect(defaultSessionPeriod(null, "2001-01-15")).toEqual({ start: "2000-12-01", end: "2000-12-31" });
  });

  it("the month after the latest session, across a year end", () => {
    expect(defaultSessionPeriod("2000-12-31", "2001-03-15")).toEqual({ start: "2001-01-01", end: "2001-01-31" });
    expect(defaultSessionPeriod("2001-01-31", "2001-03-15")).toEqual({ start: "2001-02-01", end: "2001-02-28" });
    expect(defaultSessionPeriod("2004-01-31", "2004-03-15")).toEqual({ start: "2004-02-01", end: "2004-02-29" });
  });

  it("never later than today's month", () => {
    expect(defaultSessionPeriod("2001-03-31", "2001-03-15")).toEqual({ start: "2001-03-01", end: "2001-03-31" });
    expect(defaultSessionPeriod("2001-06-30", "2001-03-15")).toEqual({ start: "2001-03-01", end: "2001-03-31" });
  });
});

describe("openingSuggestion (R4)", () => {
  const feb = { statementPeriodStart: "2001-02-01", statementPeriodEnd: "2001-02-28", closingBalanceCents: 100000 };

  it("takes the adjacent prior month's closing", () => {
    expect(openingSuggestion([feb], "2001-03-01")).toEqual({ cents: 100000, priorPeriodStart: "2001-02-01" });
  });

  it("suggests zero when the prior month closed at 0.00", () => {
    expect(openingSuggestion([{ ...feb, closingBalanceCents: 0 }], "2001-03-01")?.cents).toBe(0);
  });

  it("nothing across a gap, or when the prior closing is blank", () => {
    expect(openingSuggestion([feb], "2001-04-01")).toBeNull();
    expect(openingSuggestion([{ ...feb, closingBalanceCents: null }], "2001-03-01")).toBeNull();
    expect(openingSuggestion([], "2001-03-01")).toBeNull();
  });
});

describe("loadedThroughDate and checkBankBalance (R5)", () => {
  const lines = [
    { postingDate: "2001-03-03", amountCents: 10000, inStatementPeriod: true },
    { postingDate: "2001-03-09", amountCents: -1500, inStatementPeriod: true },
    { postingDate: "2001-03-12", amountCents: 700, inStatementPeriod: true },
    { postingDate: "2001-04-02", amountCents: 99, inStatementPeriod: false },
  ];
  const base = { openingBalanceCents: 100000, bankBalanceCents: 108500, bankBalanceDate: "2001-03-09", lines };

  it("loaded through ignores other months", () => {
    expect(loadedThroughDate(lines)).toBe("2001-03-12");
    expect(loadedThroughDate([])).toBeNull();
  });

  it("matches, counting only rows up to the bank balance's date", () => {
    expect(checkBankBalance(base)).toEqual({ state: "matches", date: "2001-03-09", bankCents: 108500 });
  });

  it("differs by bank minus rows", () => {
    expect(checkBankBalance({ ...base, bankBalanceCents: 111000 })).toEqual({
      state: "differs",
      date: "2001-03-09",
      bankCents: 111000,
      differenceCents: 2500,
    });
  });

  it("cannot check without an opening or a bank balance", () => {
    expect(checkBankBalance({ ...base, openingBalanceCents: null })).toEqual({ state: "cannot_check", reason: "no_opening" });
    expect(checkBankBalance({ ...base, bankBalanceCents: null })).toEqual({ state: "cannot_check", reason: "no_bank_balance" });
    expect(checkBankBalance({ ...base, bankBalanceDate: null })).toEqual({ state: "cannot_check", reason: "no_bank_balance" });
  });
});

describe("isRemovableLine (R7)", () => {
  it.each([
    [true, true, true, true],
    [true, true, false, true],
    [false, true, false, true],
    [false, true, true, false],
    [false, false, false, false],
  ])("flagged %s, in period %s, matched %s -> %s", (notInLatest, inStatementPeriod, matched, expected) => {
    expect(isRemovableLine({ notInLatest, inStatementPeriod, matched })).toBe(expected);
  });
});
