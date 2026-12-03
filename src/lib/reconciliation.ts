/**
 * Bank Reconciliation inc2 — pure functions, no DB access, no Next.js import.
 *
 * Mirrors ledger.ts's role as the pure-function/business-logic layer for The
 * Ledger: hand-rolled Chase CSV activity-export parsing (header validation,
 * row normalization, dedupe-key derivation), tie-out arithmetic, and
 * period-overlap/gap validation for reconciliation sessions. See
 * docs/work-log/2026-07-21-ledger-reconciliation-sessions.md (Phase 3 design)
 * and docs/decisions.md DECISION-036.
 *
 * No new npm dependency for CSV parsing (architect's Phase 2 ruling) — a
 * Chase activity export is a small, deterministic, 6-column CSV; club-scale
 * row counts (dozens to low hundreds per statement period) don't justify a
 * streaming parser or a third-party CSV library.
 *
 * All money values are integer cents. Unlike ledger_transactions'
 * positive-only + flow model, ledger_bank_lines.amountCents is SIGNED —
 * Chase's own convention (positive = credit, negative = debit) — since a
 * staged bank line has no flow semantics of its own until matched to a book
 * row (design doc "Edge Cases").
 */

// ---------------------------------------------------------------------------
// CSV line splitting (RFC4180-minimal: handles quoted fields with embedded
// commas/quotes; Chase's own export rarely needs this, but it's cheap
// insurance against a Description field that happens to contain a comma).
// ---------------------------------------------------------------------------

/**
 * Splits one CSV line into its raw cell values. Handles double-quoted fields
 * (with embedded commas, and `""` as an escaped literal quote) per RFC4180.
 * Does not trim cells — callers trim as needed.
 */
export function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];

    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++; // skip the escaped quote
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      continue;
    }
    if (char === ",") {
      cells.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current);
  return cells;
}

// ---------------------------------------------------------------------------
// validateChaseCsvHeader
// ---------------------------------------------------------------------------

export type CanonicalChaseColumn =
  | "postingDate"
  | "description"
  | "amount"
  | "type"
  | "balance"
  | "checkOrSlipNumber";

export type ChaseCsvColumnIndex = Record<CanonicalChaseColumn, number>;

/** Human display labels — used both for header lookup and the named error. */
const CHASE_COLUMN_LABELS: Record<CanonicalChaseColumn, string> = {
  postingDate: "Posting Date",
  description: "Description",
  amount: "Amount",
  type: "Type",
  balance: "Balance",
  checkOrSlipNumber: "Check or Slip #",
};

// Iteration order determines which column is named first when multiple are
// missing — Posting Date is checked first since it's the most fundamental
// column for a bank statement row.
const CHASE_COLUMN_ORDER: CanonicalChaseColumn[] = [
  "postingDate",
  "description",
  "amount",
  "type",
  "balance",
  "checkOrSlipNumber",
];

function normalizeHeaderCell(cell: string): string {
  return cell.trim().toLowerCase();
}

export type ChaseCsvHeaderValidation =
  | { valid: true; columnIndex: ChaseCsvColumnIndex }
  | { valid: false; error: string };

/**
 * Validates a Chase activity-export header row against the six expected
 * columns (Posting Date, Description, Amount, Type, Balance, Check or Slip
 * #). Order-independent (name-keyed lookup) and case/whitespace-tolerant.
 *
 * On failure, names the SPECIFIC missing column in a human error, per Flow
 * A's example: "This file doesn't look like a Chase activity export —
 * missing a Posting Date column." Never a generic "invalid file" message.
 */
export function validateChaseCsvHeader(headerRow: string[]): ChaseCsvHeaderValidation {
  const normalized = headerRow.map(normalizeHeaderCell);
  const columnIndex = {} as ChaseCsvColumnIndex;

  for (const col of CHASE_COLUMN_ORDER) {
    const label = CHASE_COLUMN_LABELS[col];
    const idx = normalized.indexOf(normalizeHeaderCell(label));
    if (idx === -1) {
      return {
        valid: false,
        error: `This file doesn't look like a Chase activity export — missing a ${label} column`,
      };
    }
    columnIndex[col] = idx;
  }

  return { valid: true, columnIndex };
}

// ---------------------------------------------------------------------------
// parseChaseCsvRow
// ---------------------------------------------------------------------------

/** Parses a signed dollar-amount string ("-45.00", "1,234.56", "$12.00")
 *  into integer cents. Returns null when the value cannot be parsed as a
 *  valid amount (never throws, never silently returns 0). */
function parseSignedDollarsToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const noCommas = trimmed.replace(/,/g, "");
  const cleaned = noCommas.replace(/^\$/, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

/** Parses a Chase Posting Date cell (typically "MM/DD/YYYY"; ISO
 *  "YYYY-MM-DD" also accepted) into a "YYYY-MM-DD" string. Returns null on
 *  an unparseable value. */
function parseChaseDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  const mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (mdy) {
    const [, mm, dd, yyyy] = mdy;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  return null;
}

export type ParsedChaseRow = {
  /** "YYYY-MM-DD" */
  postingDate: string;
  description: string;
  /** SIGNED — positive = credit, negative = debit (Chase's own convention). */
  amountCents: number;
  /** Chase's raw "Type" column (e.g. "ACH_DEBIT"), or null when blank. */
  rawType: string | null;
  /** Chase's raw "Check or Slip #" column, verbatim — meaning depends on
   *  sign (deposit-slip-vs-check-number split, DECISION-036). null when
   *  blank, never "". */
  checkOrSlipNumber: string | null;
  /** Chase's running balance — display-only, never used in tie-out math. */
  balanceCents: number | null;
};

export type ParseChaseCsvRowResult =
  | { ok: true; row: ParsedChaseRow }
  | { ok: false; rowNumber: number; error: string };

/**
 * Parses one Chase CSV data row (already split into cells) using the column
 * index produced by validateChaseCsvHeader(). A row-level parse failure
 * (e.g. an unparseable Amount) returns a named error identifying the row
 * number and the bad value — never a thrown exception, never a silently
 * substituted 0.
 *
 * @param cells        Raw CSV cell values for this row (same order as the file's header row).
 * @param columnIndex  Canonical-column → cell-index map from validateChaseCsvHeader().
 * @param rowNumber     1-indexed data-row number (for error messages — excludes the header row).
 */
export function parseChaseCsvRow(
  cells: string[],
  columnIndex: ChaseCsvColumnIndex,
  rowNumber: number,
): ParseChaseCsvRowResult {
  const get = (col: CanonicalChaseColumn) => (cells[columnIndex[col]] ?? "").trim();

  const rawPostingDate = get("postingDate");
  const postingDate = parseChaseDate(rawPostingDate);
  if (postingDate === null) {
    return {
      ok: false,
      rowNumber,
      error: `Row ${rowNumber}: could not parse Posting Date value "${rawPostingDate}"`,
    };
  }

  const description = get("description");

  const rawAmount = get("amount");
  const amountCents = parseSignedDollarsToCents(rawAmount);
  if (amountCents === null) {
    return {
      ok: false,
      rowNumber,
      error: `Row ${rowNumber}: could not parse Amount value "${rawAmount}"`,
    };
  }

  const rawType = get("type");
  const rawBalance = get("balance");
  // Balance is display-only — an unparseable/blank value degrades to null,
  // never blocks the row (unlike Amount, which is load-bearing for tie-out).
  const balanceCents = rawBalance === "" ? null : parseSignedDollarsToCents(rawBalance);

  const rawCheckOrSlip = get("checkOrSlipNumber");

  return {
    ok: true,
    row: {
      postingDate,
      description,
      amountCents,
      rawType: rawType === "" ? null : rawType,
      checkOrSlipNumber: rawCheckOrSlip === "" ? null : rawCheckOrSlip,
      balanceCents,
    },
  };
}

// ---------------------------------------------------------------------------
// bankLineDedupeKey
// ---------------------------------------------------------------------------

/**
 * Deterministic dedupe key for a parsed bank line — date + description +
 * signed amount + check/slip number + occurrence index. Backs the
 * `(session_id, dedupe_key)` unique constraint, whose job is idempotency
 * against a retried upload of the SAME file (a network retry re-parses the
 * same rows in the same order and lands on the same keys, so the second
 * insert attempt no-ops cleanly) — not collapsing distinct transactions.
 *
 * `occurrenceIndex` (0 for the row's first appearance in the file, 1 for
 * its second, …) is load-bearing: Chase's export has no per-transaction ID,
 * and same-day batch activity like multiple "REMOTE ONLINE DEPOSIT # 1"
 * lines can share an identical date/description/amount/check-number with no
 * other distinguishing field. Without the occurrence index those genuinely
 * distinct deposits would collide on the same key and the unique
 * constraint would silently drop every one after the first — real money
 * missing from the reconciliation, not a caught duplicate.
 *
 * checkOrSlipNumber is folded in as "" when null so that two lines
 * identical in every other respect but differing only by check/slip number
 * (e.g. null vs "DEP") never collapse into the same key.
 */
export function bankLineDedupeKey(row: {
  postingDate: string;
  description: string;
  amountCents: number;
  checkOrSlipNumber: string | null;
}, occurrenceIndex = 0): string {
  const desc = row.description.trim().toLowerCase();
  const check = row.checkOrSlipNumber ?? "";
  return `${row.postingDate}|${desc}|${row.amountCents}|${check}|${occurrenceIndex}`;
}

// ---------------------------------------------------------------------------
// computeTieOut
// ---------------------------------------------------------------------------

export type TieOutParams = {
  openingBalanceCents: number;
  closingBalanceCents: number;
  /** Signed amountCents of every matched, in-period bank line. */
  matchedLineAmountsCents: number[];
  /** Count of in-period bank lines with no match yet — passed through
   *  unchanged into the result for the detail-page tie-out summary. Defaults
   *  to 0 (a caller computing arithmetic-only, e.g. the close route's gate,
   *  can omit it — that gate checks "every in-period line matched" as its
   *  own separate condition, not via this field). */
  unmatchedInPeriodCount?: number;
};

export type TieOutResult = {
  openingBalanceCents: number;
  matchedTotalCents: number;
  closingBalanceCents: number;
  /** closingBalanceCents − (openingBalanceCents + matchedTotalCents).
   *  Positive delta = the stated closing balance EXCEEDS the computed
   *  cleared total (more money than the matched activity accounts for).
   *  Zero delta = balanced. */
  deltaCents: number;
  balanced: boolean;
  unmatchedInPeriodCount: number;
};

/**
 * Computes the reconciliation tie-out: opening balance + net matched,
 * in-period bank-line activity, compared against the stated closing balance.
 *
 * Used both by the close route's hard gate (any non-zero delta blocks close
 * — per the user's 2026-07-21 decision, no discrepancy-note override exists)
 * and by the session detail page's running tie-out summary.
 */
export function computeTieOut(params: TieOutParams): TieOutResult {
  const matchedTotalCents = params.matchedLineAmountsCents.reduce((sum, c) => sum + c, 0);
  const computedCents = params.openingBalanceCents + matchedTotalCents;
  const deltaCents = params.closingBalanceCents - computedCents;

  return {
    openingBalanceCents: params.openingBalanceCents,
    matchedTotalCents,
    closingBalanceCents: params.closingBalanceCents,
    deltaCents,
    balanced: deltaCents === 0,
    unmatchedInPeriodCount: params.unmatchedInPeriodCount ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Date arithmetic helpers (UTC-safe — operates on "YYYY-MM-DD" date-only
// strings, never on naive-timestamp-as-local-time, per the project's known
// naive-timestamp-as-UTC bug class).
// ---------------------------------------------------------------------------

function daysBetweenUTC(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split("-").map(Number);
  const [ty, tm, td] = toDate.split("-").map(Number);
  const fromUTC = Date.UTC(fy, fm - 1, fd);
  const toUTC = Date.UTC(ty, tm - 1, td);
  return Math.round((toUTC - fromUTC) / (1000 * 60 * 60 * 24));
}

// ---------------------------------------------------------------------------
// validatePeriodOverlap
// ---------------------------------------------------------------------------

export type PeriodRange = { start: string; end: string };
export type ExistingSessionPeriod = PeriodRange & { id: string };

export type PeriodOverlapResult =
  | { overlap: false }
  | { overlap: true; conflictingSessionId: string; conflictingPeriod: PeriodRange };

/**
 * Hard-block overlap check for session creation: does `newPeriod` share even
 * one calendar day with any existing session's period on the same bank
 * account? Boundaries are INCLUSIVE — a single shared day counts as overlap,
 * since one bank-statement day can't belong to two sessions on the same
 * account. Checked against sessions of ANY status (open or closed) — a
 * closed session's claimed days are just as unavailable as an open one's.
 *
 * "YYYY-MM-DD" strings compare correctly with plain string `<=`/`<`
 * operators (lexicographic order matches chronological order for this
 * fixed-width format).
 *
 * @param newPeriod         The period being requested for a new session.
 * @param existingSessions  Every existing session (any status) for the same bank account.
 */
export function validatePeriodOverlap(
  newPeriod: PeriodRange,
  existingSessions: ExistingSessionPeriod[],
): PeriodOverlapResult {
  for (const existing of existingSessions) {
    if (newPeriod.start <= existing.end && existing.start <= newPeriod.end) {
      return {
        overlap: true,
        conflictingSessionId: existing.id,
        conflictingPeriod: { start: existing.start, end: existing.end },
      };
    }
  }
  return { overlap: false };
}

// ---------------------------------------------------------------------------
// computePeriodGapWarning
// ---------------------------------------------------------------------------

/**
 * Soft, non-blocking gap check: does the new session's period start exactly
 * one day after the most recent existing session's period end for this
 * account? If not, returns a warning string naming the gap length — the
 * caller still allows session creation to succeed (a gap is often
 * legitimate: a month with no statement, or working the historical backlog
 * out of strict order).
 *
 * @param newStart        The new session's statementPeriodStart ("YYYY-MM-DD").
 * @param priorPeriodEnd  The most recent existing session's statementPeriodEnd
 *                        for this account ("YYYY-MM-DD"), or null when this is
 *                        the first-ever session for the account (nothing to
 *                        compare against — always returns null in that case).
 */
export function computePeriodGapWarning(
  newStart: string,
  priorPeriodEnd: string | null,
): string | null {
  if (priorPeriodEnd === null) return null;

  const gapDays = daysBetweenUTC(priorPeriodEnd, newStart) - 1;
  if (gapDays <= 0) return null;

  return (
    `Prior session for this account closed ${priorPeriodEnd}; this period starts ${newStart}, ` +
    `leaving a ${gapDays}-day gap. Continue if that's expected.`
  );
}

// ---------------------------------------------------------------------------
// computeSelectionSummary (batch match picker — DECISION-051)
// ---------------------------------------------------------------------------

export type SelectionCandidate = { flow: string; amountCents: number };

export type SelectionSummary = {
  selectedSumCents: number;
  bankLineAmountCents: number;
  /** bankLineAmountCents - selectedSumCents. Positive = selection is short;
   *  negative = selection is over. Zero = balanced. Mirrors the sign
   *  convention of the server's own exact-sum re-check (match/route.ts). */
  deltaCents: number;
  balanced: boolean;
};

/**
 * The match picker's running "selected sum vs. bank-line amount" indicator
 * (Phase 1 Flow 1 / DECISION-051): sums a set of candidate transactions using
 * the same signed convention the picker displays with (expense contributes
 * negative, income positive — `signedAmount()` in
 * reconciliation-match-picker.tsx), so a debit bank line's negative
 * `amountCents` only balances against a set of expense rows and a credit
 * line against income rows. Pure/no I/O so this exact math is unit-testable
 * hermetically and mirrors — but does not replace — the server's own
 * step-8 re-check in match/route.ts, which never trusts this client-side
 * value.
 */
export function computeSelectionSummary(
  selected: SelectionCandidate[],
  bankLineAmountCents: number,
): SelectionSummary {
  const selectedSumCents = selected.reduce(
    (sum, t) => sum + (t.flow === "expense" ? -t.amountCents : t.amountCents),
    0,
  );
  const deltaCents = bankLineAmountCents - selectedSumCents;
  return {
    selectedSumCents,
    bankLineAmountCents,
    deltaCents,
    balanced: deltaCents === 0,
  };
}

// ---------------------------------------------------------------------------
// classifyOutOfPeriodLines (2026-12-03)
// ---------------------------------------------------------------------------

/**
 * Where an out-of-period bank line belongs. A Chase export usually spans far
 * more than one statement period, so every session stores many rows that are
 * really copies of lines another session owns. They are excluded from this
 * session's tie-out and must never be matched or turned into a transaction
 * here (the match and create routes refuse them with 409 out_of_period): a
 * Create on a copy would enter the same money twice.
 *
 * - `reconciled`:   a copy is in another session's period and is matched.
 * - `unmatched_elsewhere`: a copy is in another session's period, not matched.
 * - `in_no_period`: no session holds this line in its period. This is a real
 *   gap (a late, back-dated posting the owning month's file did not contain),
 *   to be recorded through the app.
 */
export type OutOfPeriodStatus =
  | { kind: "reconciled"; periodStart: string; sessionId: string }
  | { kind: "unmatched_elsewhere"; periodStart: string; sessionId: string }
  | { kind: "in_no_period" };

type ClassifyLine = {
  id: string;
  postingDate: string;
  description: string;
  amountCents: number;
  checkOrSlipNumber: string | null;
};

/** An in-period line of ANOTHER session on the same bank account. */
export type InPeriodCopy = ClassifyLine & {
  sessionId: string;
  periodStart: string;
  matched: boolean;
};

/**
 * Pairs each out-of-period line with an in-period copy elsewhere, compared on
 * the dedupe key WITHOUT the occurrence index (that index depends on how many
 * identical rows each file held, so it differs between exports). Identical
 * rows are paired one-to-one: the first out-of-period copy takes a matched
 * in-period copy first, then an unmatched one; extra copies are in_no_period.
 */
export function classifyOutOfPeriodLines(
  outOfPeriod: ClassifyLine[],
  inPeriodElsewhere: InPeriodCopy[],
): Map<string, OutOfPeriodStatus> {
  const pool = new Map<string, InPeriodCopy[]>();
  for (const c of inPeriodElsewhere) {
    const key = bankLineDedupeKey(c, 0);
    const arr = pool.get(key) ?? [];
    arr.push(c);
    pool.set(key, arr);
  }
  for (const arr of pool.values()) {
    // matched first, then by period, then id: deterministic pairing.
    arr.sort(
      (a, b) =>
        Number(b.matched) - Number(a.matched) ||
        a.periodStart.localeCompare(b.periodStart) ||
        a.id.localeCompare(b.id),
    );
  }

  const ordered = [...outOfPeriod].sort(
    (a, b) => a.postingDate.localeCompare(b.postingDate) || a.id.localeCompare(b.id),
  );
  const result = new Map<string, OutOfPeriodStatus>();
  for (const line of ordered) {
    const copy = pool.get(bankLineDedupeKey(line, 0))?.shift();
    if (!copy) {
      result.set(line.id, { kind: "in_no_period" });
    } else {
      result.set(line.id, {
        kind: copy.matched ? "reconciled" : "unmatched_elsewhere",
        periodStart: copy.periodStart,
        sessionId: copy.sessionId,
      });
    }
  }
  return result;
}

/** The one refusal for a match or create on an out-of-period bank line. */
export const OUT_OF_PERIOD_REFUSAL = {
  code: "out_of_period",
  error:
    "This bank row is outside this statement period. Match or record it in the reconciliation for its own month.",
} as const;
