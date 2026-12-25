/**
 * Month-long reconciliation uploads (DECISION-135) — pure and client-safe.
 *
 * Whole-file parsing of a Chase activity export (header, posted rows, pending
 * rows) and the merge planner for a repeat upload into an open session.
 *
 * PLANNER INVARIANTS (not style):
 * - Identity is bankLineDedupeKey(row, 0) computed from the stored columns,
 *   never by splitting a stored key.
 * - Compare COUNTS per identity; a new row takes the lowest unused occurrence
 *   index (after a removal the free index is not the last one).
 * - Existing rows are never deleted, re-inserted or rewritten; only the
 *   "not in the latest download" flag changes.
 * - Out-of-period rows are never flagged.
 */

import {
  bankLineDedupeKey,
  parseChaseCsvRow,
  parseChaseDate,
  splitCsvLine,
  validateChaseCsvHeader,
  type ParsedChaseRow,
  type WrongAccountReason,
} from "@/lib/reconciliation";

const EMPTY_FILE_ERROR = "File is empty or not a valid text file";

export type ParseChaseCsvResult =
  | {
      ok: true;
      /** Posted rows only, newest first. */
      rows: ParsedChaseRow[];
      pendingCount: number;
    }
  | { ok: false; error: string };

/**
 * Parses a whole export. The file is normalised to newest-first (Chase's own
 * order); the unbroken run of blank-Balance rows at the newest end is pending
 * and is counted but never parsed, so a blank amount or date there cannot
 * abort the file. If no row has a balance, nothing is pending. A header with no
 * rows is valid.
 */
export function parseChaseCsv(text: string): ParseChaseCsvResult {
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");
  if (lines.length === 0) return { ok: false, error: EMPTY_FILE_ERROR };

  const header = validateChaseCsvHeader(splitCsvLine(lines[0]));
  if (!header.valid) return { ok: false, error: header.error };
  const { columnIndex } = header;

  // Original row numbers travel with the cells: errors name the file's row.
  const data = lines.slice(1).map((line, i) => {
    const cells = splitCsvLine(line);
    return {
      cells,
      rowNumber: i + 1,
      date: parseChaseDate(cells[columnIndex.postingDate] ?? ""),
      hasBalance: (cells[columnIndex.balance] ?? "").trim() !== "",
    };
  });

  const dates = data.map((r) => r.date).filter((d): d is string => d !== null);
  const oldestFirst = dates.length > 1 && dates[0] < dates[dates.length - 1];
  const newestFirst = oldestFirst ? [...data].reverse() : data;

  const firstWithBalance = newestFirst.findIndex((r) => r.hasBalance);
  const pendingCount = firstWithBalance === -1 ? 0 : firstWithBalance;
  const posted = newestFirst.slice(pendingCount);

  // Parse in the file's own order, so the first bad row named is the topmost.
  const parsed = new Map<number, ParsedChaseRow>();
  for (const r of [...posted].sort((a, b) => a.rowNumber - b.rowNumber)) {
    const result = parseChaseCsvRow(r.cells, columnIndex, r.rowNumber);
    if (!result.ok) return { ok: false, error: result.error };
    parsed.set(r.rowNumber, result.row);
  }

  return { ok: true, rows: posted.map((r) => parsed.get(r.rowNumber)!), pendingCount };
}

/** What the planner needs from a stored bank line (a BankLineWithMatch fits). */
export type StoredBankLine = {
  id: string;
  postingDate: string;
  description: string;
  amountCents: number;
  checkOrSlipNumber: string | null;
  dedupeKey: string;
  inStatementPeriod: boolean;
  notInLatest: boolean;
  matchedTransactionIds: string[];
};

export type PlannedBankLine = ParsedChaseRow & {
  inStatementPeriod: boolean;
  dedupeKey: string;
};

export type UploadPlan = {
  inserts: PlannedBankLine[];
  /** notInLatest false -> true */
  flagIds: string[];
  /** notInLatest true -> false */
  unflagIds: string[];
  /** null = leave the session's stored values alone. */
  bankBalance: { cents: number; date: string } | null;
  olderFile: boolean;
  /** The file has rows, none dated inside the period. */
  noneInPeriod: boolean;
  alreadyLoaded: number;
  /** Rows flagged once the plan is applied. */
  flaggedCount: number;
  /** Latest in-period posting date once the plan is applied. */
  loadedThrough: string | null;
};

const identityOf = (row: {
  postingDate: string;
  description: string;
  amountCents: number;
  checkOrSlipNumber: string | null;
}) => bankLineDedupeKey(row, 0);

/** Earliest and latest posting date in the file; null for a file with no rows. */
function dateRange(rows: ParsedChaseRow[]): { min: string; max: string } | null {
  if (rows.length === 0) return null;
  let min = rows[0].postingDate;
  let max = rows[0].postingDate;
  for (const r of rows) {
    if (r.postingDate < min) min = r.postingDate;
    if (r.postingDate > max) max = r.postingDate;
  }
  return { min, max };
}

function groupByIdentity<T extends Parameters<typeof identityOf>[0]>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = identityOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/**
 * Plans one upload: which rows to add, which to flag or unflag, and the bank
 * balance to store. `rows` must be newest-first, as parseChaseCsv returns them.
 * A file whose latest date is earlier than what is already loaded adds its new
 * rows, changes no flags and leaves the stored bank balance alone.
 */
export function planUpload(i: {
  stored: StoredBankLine[];
  rows: ParsedChaseRow[];
  periodStart: string;
  periodEnd: string;
}): UploadPlan {
  const { stored, rows, periodStart, periodEnd } = i;
  const inPeriod = (date: string) => date >= periodStart && date <= periodEnd;

  const storedGroups = groupByIdentity(stored);
  const fileGroups = groupByIdentity(rows);

  const loadedBefore = stored
    .filter((l) => l.inStatementPeriod)
    .reduce<string | null>(
      (latest, l) => (latest === null || l.postingDate > latest ? l.postingDate : latest),
      null,
    );
  const range = dateRange(rows);
  const olderFile = range !== null && loadedBefore !== null && range.max < loadedBefore;

  // Inserts: the file's surplus per identity, taking its newest first.
  const usedKeys = new Set(stored.map((l) => l.dedupeKey));
  const inserts: PlannedBankLine[] = [];
  for (const [identity, fileRows] of fileGroups) {
    const surplus = fileRows.length - (storedGroups.get(identity)?.length ?? 0);
    let index = 0;
    for (const row of fileRows.slice(0, Math.max(surplus, 0))) {
      while (usedKeys.has(bankLineDedupeKey(row, index))) index++;
      const dedupeKey = bankLineDedupeKey(row, index);
      usedKeys.add(dedupeKey);
      inserts.push({ ...row, inStatementPeriod: inPeriod(row.postingDate), dedupeKey });
    }
  }

  // Flags: only in-period stored rows dated within the file's own range.
  const flagIds: string[] = [];
  const unflagIds: string[] = [];
  if (range !== null && !olderFile) {
    for (const [identity, group] of storedGroups) {
      const judged = group.filter(
        (l) => l.inStatementPeriod && l.postingDate >= range.min && l.postingDate <= range.max,
      );
      if (judged.length === 0) continue;
      const missing = Math.max(judged.length - (fileGroups.get(identity)?.length ?? 0), 0);
      const ordered = [...judged].sort(
        (a, b) =>
          Number(a.matchedTransactionIds.length > 0) - Number(b.matchedTransactionIds.length > 0) ||
          (a.dedupeKey < b.dedupeKey ? 1 : a.dedupeKey > b.dedupeKey ? -1 : 0),
      );
      ordered.forEach((line, n) => {
        const flag = n < missing;
        if (flag && !line.notInLatest) flagIds.push(line.id);
        if (!flag && line.notInLatest) unflagIds.push(line.id);
      });
    }
  }

  const newestInPeriod = rows.find((r) => inPeriod(r.postingDate));
  const bankBalance =
    !olderFile && newestInPeriod && newestInPeriod.balanceCents !== null
      ? { cents: newestInPeriod.balanceCents, date: newestInPeriod.postingDate }
      : null;

  const loadedThrough = inserts
    .filter((l) => l.inStatementPeriod)
    .reduce<string | null>(
      (latest, l) => (latest === null || l.postingDate > latest ? l.postingDate : latest),
      loadedBefore,
    );

  return {
    inserts,
    flagIds,
    unflagIds,
    bankBalance,
    olderFile,
    noneInPeriod: rows.length > 0 && !rows.some((r) => inPeriod(r.postingDate)),
    alreadyLoaded: rows.length - inserts.length,
    flaggedCount:
      stored.filter((l) => l.notInLatest).length + flagIds.length - unflagIds.length,
    loadedThrough,
  };
}

/**
 * Whether a file looks like another account's. Advice that the upload turns
 * into a confirm, never a hard block: the stored last four has no edit screen
 * and a renamed file carries no digits.
 */
export function suspectWrongAccount(i: {
  filename: string;
  accountLast4: string | null;
  rows: ParsedChaseRow[];
  stored: StoredBankLine[];
}): WrongAccountReason | null {
  const digits = /^chase(\d{4})_activity/i.exec(i.filename)?.[1];
  if (digits && i.accountLast4 && /^\d{4}$/.test(i.accountLast4) && digits !== i.accountLast4) {
    return "account_digits";
  }

  const range = dateRange(i.rows);
  if (range === null) return null;
  const covered = i.stored.filter(
    (l) => l.inStatementPeriod && l.postingDate >= range.min && l.postingDate <= range.max,
  );
  if (covered.length === 0) return null;
  const inFile = new Set(i.rows.map(identityOf));
  return covered.some((l) => inFile.has(identityOf(l))) ? null : "no_overlap";
}
