/**
 * Suggested matches and the match picker's order (DECISION-136). Pure and
 * client-safe: no database, framework or component import.
 *
 * One function produces the suggestion list for the page and again for the
 * confirm write. The browser never calls suggestMatches(): it lacks the other
 * sessions' rows. It calls orderForPicker() only.
 */

import { checkNumberKey, checkNumbersMatch } from "@/lib/ledger";
import { daysBetweenUTC } from "@/lib/reconciliation";

/** An entry may be dated this far before / after the bank row. */
export const CANDIDATE_DAYS_BEFORE = 180;
export const CANDIDATE_DAYS_AFTER = 10;
/** A suggestion is ticked for the treasurer only inside this narrower window. */
export const PRETICK_DAYS_BEFORE = 30;
export const PRETICK_DAYS_AFTER = 3;

/** A stored bank row with no match. LedgerBankLine is assignable. */
export type SuggestRow = {
  id: string;
  sessionId: string;
  postingDate: string; // "YYYY-MM-DD"
  amountCents: number; // signed
  checkOrSlipNumber: string | null;
  inStatementPeriod: boolean;
  notInLatest: boolean;
};

/** A posted, unreconciled, unmatched entry on the account. */
export type SuggestEntry = {
  id: string;
  txnDate: string; // "YYYY-MM-DD"
  flow: string; // "expense" is negative, anything else positive
  amountCents: number; // positive, as stored
  checkNumber: string | null;
  sweepLegTxnId: string | null;
  sweepBatchSize: number; // copies in its batch; 0 when not a copy
};

export type Suggestion = {
  bankLineId: string;
  transactionId: string;
  basis: "check_number" | "amount";
  daysBefore: number; // posting date minus entry date; negative = entry is later
  preTicked: boolean;
};

const signedCents = (e: Pick<SuggestEntry, "flow" | "amountCents">) =>
  e.flow === "expense" ? -e.amountCents : e.amountCents;

/** Signed totals of the unmatched sweep groups with two or more members. */
export function sweepBatchTotals(entries: readonly SuggestEntry[]): number[] {
  const byLeg = new Map<string, { count: number; total: number }>();
  for (const e of entries) {
    const legId = e.sweepLegTxnId;
    if (!legId) continue;
    const g = byLeg.get(legId) ?? { count: 0, total: 0 };
    byLeg.set(legId, { count: g.count + 1, total: g.total + signedCents(e) });
  }
  return [...byLeg.values()].filter((g) => g.count > 1).map((g) => g.total);
}

export function suggestMatches(input: {
  sessionId: string; // only rows of this session are emitted
  rows: readonly SuggestRow[]; // every unmatched row of the account, all sessions
  entries: readonly SuggestEntry[]; // the whole candidate pool, not windowed
}): Suggestion[] {
  const { sessionId, rows, entries } = input;
  const kept = rows.filter((r) => r.inStatementPeriod && !r.notInLatest && r.amountCents !== 0);

  const byCents = new Map<number, SuggestEntry[]>();
  for (const e of entries) {
    const cents = signedCents(e);
    const list = byCents.get(cents);
    if (list) list.push(e);
    else byCents.set(cents, [e]);
  }

  const claimants = new Map<string, number>();
  const found = kept.map((row) => {
    // Check numbers mean nothing on a credit (they are deposit-slip numbers).
    const rowCheck = row.amountCents < 0 ? checkNumberKey(row.checkOrSlipNumber) : null;
    let candidates = (byCents.get(row.amountCents) ?? []).filter((e) => {
      const days = daysBetweenUTC(e.txnDate, row.postingDate);
      if (days > CANDIDATE_DAYS_BEFORE || days < -CANDIDATE_DAYS_AFTER) return false;
      const entryCheck = checkNumberKey(e.checkNumber);
      return rowCheck === null || entryCheck === null || rowCheck === entryCheck;
    });
    if (rowCheck !== null) {
      const exact = candidates.filter((e) => checkNumberKey(e.checkNumber) === rowCheck);
      if (exact.length > 0) candidates = exact;
    }
    for (const e of candidates) claimants.set(e.id, (claimants.get(e.id) ?? 0) + 1);
    return { row, candidates };
  });

  // Sweep exclusions apply only here, after claimants are counted, so blocking a
  // row never frees its entry for another. Totals come from the unwindowed pool:
  // a copy carries its gift date, which can be long before the sweep.
  const batchTotals = new Set(sweepBatchTotals(entries));
  const out: { postingDate: string; suggestion: Suggestion }[] = [];
  for (const { row, candidates } of found) {
    if (row.sessionId !== sessionId || candidates.length !== 1) continue;
    const entry = candidates[0];
    if (claimants.get(entry.id) !== 1) continue;
    if (batchTotals.has(row.amountCents)) continue;
    if (entry.sweepLegTxnId && entry.sweepBatchSize !== 1) continue;

    const daysBefore = daysBetweenUTC(entry.txnDate, row.postingDate);
    const basis =
      row.amountCents < 0 && checkNumbersMatch(row.checkOrSlipNumber, entry.checkNumber)
        ? "check_number"
        : "amount";
    out.push({
      postingDate: row.postingDate,
      suggestion: {
        bankLineId: row.id,
        transactionId: entry.id,
        basis,
        daysBefore,
        preTicked:
          basis === "check_number" ||
          (daysBefore <= PRETICK_DAYS_BEFORE && daysBefore >= -PRETICK_DAYS_AFTER),
      },
    });
  }

  return out
    .sort(
      (a, b) =>
        a.postingDate.localeCompare(b.postingDate) ||
        a.suggestion.bankLineId.localeCompare(b.suggestion.bankLineId),
    )
    .map((o) => o.suggestion);
}

export type PickerEntry = Pick<
  SuggestEntry,
  "id" | "txnDate" | "flow" | "amountCents" | "checkNumber"
>;

export type PickerOrder<T> = {
  sameAmount: T[];
  rest: T[];
  checkMatchIds: ReadonlySet<string>;
};

/**
 * Likeliest first for one bank row: entries for its signed amount (no date
 * window), then everything else in the order given. Nothing is dropped.
 */
export function orderForPicker<T extends PickerEntry>(
  row: Pick<SuggestRow, "postingDate" | "amountCents" | "checkOrSlipNumber">,
  entries: readonly T[],
): PickerOrder<T> {
  const sameAmount: T[] = [];
  const rest: T[] = [];
  for (const e of entries) {
    (signedCents(e) === row.amountCents ? sameAmount : rest).push(e);
  }

  const checkMatchIds = new Set(
    row.amountCents < 0
      ? sameAmount
          .filter((e) => checkNumbersMatch(row.checkOrSlipNumber, e.checkNumber))
          .map((e) => e.id)
      : [],
  );
  const distance = (e: T) => Math.abs(daysBetweenUTC(e.txnDate, row.postingDate));
  sameAmount.sort(
    (a, b) =>
      Number(checkMatchIds.has(b.id)) - Number(checkMatchIds.has(a.id)) ||
      distance(a) - distance(b) ||
      a.txnDate.localeCompare(b.txnDate) ||
      a.id.localeCompare(b.id),
  );

  return { sameAmount, rest, checkMatchIds };
}
