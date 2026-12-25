import { describe, it, expect } from "vitest";
import {
  parseChaseCsv,
  planUpload,
  suspectWrongAccount,
  type StoredBankLine,
  type UploadPlan,
} from "./reconciliation-upload";
import { bankLineDedupeKey, type ParsedChaseRow } from "./reconciliation";

// Every row here is invented. Never paste a real bank download into a test.
const HEADER = "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #";
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n");
const line = (date: string, desc: string, amount: string, balance: string, check = "") =>
  `X,${date},${desc},${amount},TYPE,${balance},${check}`;

function parsed(text: string) {
  const r = parseChaseCsv(text);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("parseChaseCsv", () => {
  it("U1 counts leading blank-balance rows and does not return them", () => {
    const r = parsed(
      csv(
        line("03/10/2001", "PENDING A", "-15.00", ""),
        line("03/10/2001", "PENDING B", "60.00", ""),
        line("03/08/2001", "POSTED", "25.00", "1085.00"),
      ),
    );
    expect(r.pendingCount).toBe(2);
    expect(r.rows.map((x) => x.description)).toEqual(["POSTED"]);
  });

  it("U2 keeps a blank balance in the middle of the file", () => {
    const r = parsed(
      csv(
        line("03/08/2001", "NEW", "25.00", "1085.00"),
        line("03/05/2001", "MIDDLE", "-40.00", ""),
        line("03/03/2001", "OLD", "100.00", "1100.00"),
      ),
    );
    expect(r.pendingCount).toBe(0);
    expect(r.rows.map((x) => x.description)).toEqual(["NEW", "MIDDLE", "OLD"]);
    expect(r.rows[1].balanceCents).toBeNull();
  });

  it("U3 skips a pending row with a blank amount or date", () => {
    const r = parsed(
      csv(
        line("", "NO DATE", "-1.00", ""),
        line("03/10/2001", "NO AMOUNT", "", ""),
        line("03/08/2001", "POSTED", "25.00", "1085.00"),
      ),
    );
    expect(r.pendingCount).toBe(2);
    expect(r.rows).toHaveLength(1);
  });

  it("U4 treats a same-day row above the newest posted row as pending", () => {
    const r = parsed(
      csv(
        line("03/08/2001", "PENDING", "-5.00", ""),
        line("03/08/2001", "POSTED", "25.00", "1085.00"),
      ),
    );
    expect(r.pendingCount).toBe(1);
    expect(r.rows.map((x) => x.description)).toEqual(["POSTED"]);
  });

  it("U5 normalises an oldest-first file to newest-first", () => {
    const r = parsed(
      csv(
        line("03/03/2001", "OLD", "100.00", "1100.00"),
        line("03/08/2001", "NEW", "25.00", "1125.00"),
        line("03/10/2001", "PENDING", "-5.00", ""),
      ),
    );
    expect(r.pendingCount).toBe(1);
    expect(r.rows.map((x) => x.description)).toEqual(["NEW", "OLD"]);
  });

  it("U6 treats nothing as pending when no row has a balance", () => {
    const r = parsed(csv(line("03/10/2001", "A", "-5.00", ""), line("03/08/2001", "B", "25.00", "")));
    expect(r.pendingCount).toBe(0);
    expect(r.rows).toHaveLength(2);
  });

  it("U7 accepts a header-only file and names each failure", () => {
    expect(parsed(HEADER)).toEqual({ ok: true, rows: [], pendingCount: 0 });
    expect(parseChaseCsv("")).toEqual({ ok: false, error: "File is empty or not a valid text file" });
    expect(parseChaseCsv(" \n\n")).toEqual({ ok: false, error: "File is empty or not a valid text file" });
    const badHeader = parseChaseCsv("Description,Amount\nA,1.00");
    expect(badHeader.ok === false && badHeader.error).toContain("Posting Date");
    const badRow = parseChaseCsv(
      csv(line("03/08/2001", "OK", "25.00", "1.00"), line("03/07/2001", "BAD", "N/A", "1.00")),
    );
    expect(badRow.ok === false && badRow.error).toContain("Row 2");
  });
});

const row = (
  postingDate: string,
  description: string,
  amountCents: number,
  balanceCents: number | null = null,
): ParsedChaseRow => ({
  postingDate,
  description,
  amountCents,
  rawType: null,
  checkOrSlipNumber: null,
  balanceCents,
});

let seq = 0;
function stored(r: ParsedChaseRow, over: Partial<StoredBankLine> & { index?: number } = {}): StoredBankLine {
  const { index = 0, ...rest } = over;
  return {
    id: `line-${++seq}`,
    postingDate: r.postingDate,
    description: r.description,
    amountCents: r.amountCents,
    checkOrSlipNumber: r.checkOrSlipNumber,
    dedupeKey: bankLineDedupeKey(r, index),
    inStatementPeriod: r.postingDate >= "2001-03-01" && r.postingDate <= "2001-03-31",
    notInLatest: false,
    matchedTransactionIds: [],
    ...rest,
  };
}

const plan = (s: StoredBankLine[], rows: ParsedChaseRow[]): UploadPlan =>
  planUpload({ stored: s, rows, periodStart: "2001-03-01", periodEnd: "2001-03-31" });

/** The store after a plan, as the write applies it. */
function apply(s: StoredBankLine[], p: UploadPlan): StoredBankLine[] {
  return [
    ...s.map((l) =>
      p.flagIds.includes(l.id)
        ? { ...l, notInLatest: true }
        : p.unflagIds.includes(l.id)
          ? { ...l, notInLatest: false }
          : l,
    ),
    ...p.inserts.map((n) => stored(n, { dedupeKey: n.dedupeKey, inStatementPeriod: n.inStatementPeriod })),
  ];
}

const dep = (balance: number | null = null) => row("2001-03-08", "DEPOSIT", 1000, balance);

describe("planUpload", () => {
  it("P1 gives a first upload occurrence indices from 0", () => {
    const p = plan([], [dep(), dep(), row("2001-02-27", "EARLIER", 5)]);
    expect(p.inserts.map((l) => l.dedupeKey)).toEqual([
      bankLineDedupeKey(dep(), 0),
      bankLineDedupeKey(dep(), 1),
      bankLineDedupeKey(row("2001-02-27", "EARLIER", 5), 0),
    ]);
    expect(p.inserts.map((l) => l.inStatementPeriod)).toEqual([true, true, false]);
    expect(p.loadedThrough).toBe("2001-03-08");
    expect(p.noneInPeriod).toBe(false);
  });

  it("P2 the same file twice adds and flags nothing", () => {
    const file = [dep(), row("2001-03-03", "OTHER", -200)];
    const s = apply([], plan([], file));
    const p = plan(s, file);
    expect(p.inserts).toEqual([]);
    expect(p.flagIds).toEqual([]);
    expect(p.unflagIds).toEqual([]);
    expect(p.alreadyLoaded).toBe(2);
  });

  it("P3 N identical rows stay N, and N+1 adds exactly one", () => {
    const s = apply([], plan([], [dep(), dep(), dep()]));
    expect(plan(s, [dep(), dep(), dep()]).inserts).toEqual([]);
    const p = plan(s, [dep(), dep(), dep(), dep()]);
    expect(p.inserts.map((l) => l.dedupeKey)).toEqual([bankLineDedupeKey(dep(), 3)]);
    expect(p.alreadyLoaded).toBe(3);
  });

  it("P4 takes the lowest free index after a removal", () => {
    const s = [stored(dep(), { index: 0 }), stored(dep(), { index: 2 })];
    const p = plan(s, [dep(), dep(), dep(), dep()]);
    expect(p.inserts.map((l) => l.dedupeKey)).toEqual([
      bankLineDedupeKey(dep(), 1),
      bankLineDedupeKey(dep(), 3),
    ]);
  });

  it("P5 flags an absent row, then unflags it when it returns", () => {
    const a = row("2001-03-03", "A", 100);
    const b = row("2001-03-05", "B", 200);
    const c = row("2001-03-08", "C", 300);
    const s = apply([], plan([], [c, b, a]));
    const first = plan(s, [c, a]);
    expect(first.flagIds).toEqual([s.find((l) => l.description === "B")!.id]);
    expect(first.flaggedCount).toBe(1);
    const flagged = apply(s, first);
    expect(plan(flagged, [c, a]).flaggedCount).toBe(1);
    const back = plan(flagged, [c, b, a]);
    expect(back.unflagIds).toEqual(first.flagIds);
    expect(back.flaggedCount).toBe(0);
    expect(back.inserts).toEqual([]);
  });

  it("P6 never flags outside the file's date range or outside the period", () => {
    const s = [
      stored(row("2001-03-02", "BEFORE RANGE", 1)),
      stored(row("2001-02-20", "OTHER MONTH", 2)),
      stored(row("2001-03-09", "INSIDE", 3)),
    ];
    const p = plan(s, [row("2001-03-10", "NEW", 4), row("2001-02-15", "OLD", 5), row("2001-03-09", "INSIDE", 3)]);
    // Range 02-15..03-10 covers OTHER MONTH (out of period) and BEFORE RANGE.
    expect(p.flagIds).toEqual([s[0].id]);
    const narrow = plan(s, [row("2001-03-10", "NEW", 4), row("2001-03-09", "INSIDE", 3)]);
    expect(narrow.flagIds).toEqual([]);
  });

  it("P7 an older file adds rows, changes no flags and keeps the bank balance", () => {
    const s = [
      stored(row("2001-03-05", "GONE", 1)),
      stored(row("2001-03-20", "LATEST", 2)),
      stored(row("2001-03-06", "FLAGGED", 3), { notInLatest: true }),
    ];
    const p = plan(s, [row("2001-03-06", "FLAGGED", 3, 500), row("2001-03-04", "ADDED", 4, 400)]);
    expect(p.olderFile).toBe(true);
    expect(p.inserts.map((l) => l.description)).toEqual(["ADDED"]);
    expect(p.flagIds).toEqual([]);
    expect(p.unflagIds).toEqual([]);
    expect(p.flaggedCount).toBe(1);
    expect(p.bankBalance).toBeNull();
    expect(p.loadedThrough).toBe("2001-03-20");
  });

  it("P8 flags unmatched copies before matched ones", () => {
    const s = [
      stored(dep(), { index: 0 }),
      stored(dep(), { index: 1, matchedTransactionIds: ["t"] }),
      stored(dep(), { index: 2 }),
    ];
    expect(plan(s, [dep(), dep()]).flagIds).toEqual([s[2].id]);
    expect(plan(s, [dep()]).flagIds).toEqual([s[2].id, s[0].id]);
  });

  it("P9 a reworded matched legacy pending row: old flagged, new inserted", () => {
    const s = [stored(row("2001-03-08", "PENDING WORDING", -2500), { matchedTransactionIds: ["t"] })];
    const p = plan(s, [row("2001-03-09", "POSTED WORDING", -2500, 900), row("2001-03-03", "OLDER", 1, 3400)]);
    expect(p.flagIds).toEqual([s[0].id]);
    expect(p.inserts.map((l) => l.description)).toEqual(["POSTED WORDING", "OLDER"]);
  });

  it("P10 identity ignores description case", () => {
    const s = [stored(row("2001-03-08", "Deposit", 1000))];
    const p = plan(s, [row("2001-03-08", "DEPOSIT", 1000)]);
    expect(p.inserts).toEqual([]);
    expect(p.flagIds).toEqual([]);
  });

  it("P11 takes the bank balance from the newest in-period row in file order", () => {
    const rows = [
      row("2001-04-02", "NEXT MONTH", 1, 9999),
      row("2001-03-09", "SECOND OF DAY", 1, 1200),
      row("2001-03-09", "FIRST OF DAY", 1, 1100),
    ];
    expect(plan([], rows).bankBalance).toEqual({ cents: 1200, date: "2001-03-09" });
    expect(plan([], [row("2001-03-09", "A", 1, null), row("2001-03-08", "B", 1, 5)]).bankBalance).toBeNull();
    const outside = plan([], [row("2001-04-02", "NEXT MONTH", 1, 9999)]);
    expect(outside.bankBalance).toBeNull();
    expect(outside.noneInPeriod).toBe(true);
  });

  it("an empty file plans nothing", () => {
    const s = [stored(dep())];
    const p = plan(s, []);
    expect(p).toMatchObject({
      inserts: [],
      flagIds: [],
      unflagIds: [],
      bankBalance: null,
      olderFile: false,
      noneInPeriod: false,
      loadedThrough: "2001-03-08",
    });
  });
});

describe("suspectWrongAccount", () => {
  const base = { accountLast4: "0000", rows: [dep()], stored: [] as StoredBankLine[] };

  it("W1 compares the file name's account digits", () => {
    expect(suspectWrongAccount({ ...base, filename: "Chase1111_Activity_20010315.CSV" })).toBe("account_digits");
    expect(suspectWrongAccount({ ...base, filename: "chase0000_activity_20010315.csv" })).toBeNull();
    expect(suspectWrongAccount({ ...base, filename: "march.csv" })).toBeNull();
    expect(
      suspectWrongAccount({ ...base, accountLast4: null, filename: "Chase1111_Activity_20010315.CSV" }),
    ).toBeNull();
  });

  it("W2 suspects a file sharing no row with what is loaded for its dates", () => {
    const s = [stored(row("2001-03-08", "LOADED", 5))];
    const filename = "march.csv";
    expect(suspectWrongAccount({ ...base, filename, stored: s })).toBe("no_overlap");
    expect(
      suspectWrongAccount({ ...base, filename, stored: s, rows: [dep(), row("2001-03-08", "loaded", 5)] }),
    ).toBeNull();
    expect(
      suspectWrongAccount({ ...base, filename, stored: s, rows: [row("2001-03-20", "LATER", 1)] }),
    ).toBeNull();
    expect(suspectWrongAccount({ ...base, filename, stored: s, rows: [] })).toBeNull();
  });
});
