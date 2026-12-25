/**
 * The one list of conditions for closing a reconciliation session
 * (DECISION-135) — pure and client-safe. Used by the session page (the reason
 * under the Close button), the detail GET and the close write, which evaluates
 * it on values read under lock. There is no override.
 */

import { easternDateString } from "@/lib/eastern-date";
import { formatCalendarDate } from "@/lib/format-date";
import { computeTieOut, formatBankDollars, type CloseBlocker } from "@/lib/reconciliation";

export type { CloseBlocker };

export type CloseSessionFacts = {
  bankAccountId: string;
  statementPeriodEnd: string;
  openingBalanceCents: number | null;
  closingBalanceCents: number | null;
  uploadedAt: Date | null;
};

export type CloseLine = { id: string; amountCents: number; inStatementPeriod: boolean };

export type CloseMatch = {
  bankLineId: string;
  /** The ledger transaction's id. */
  id: string;
  flow: string;
  amountCents: number;
  status: string;
  bankAccountId: string | null;
};

function matchesByLine(matches: CloseMatch[]): Map<string, CloseMatch[]> {
  const byLine = new Map<string, CloseMatch[]>();
  for (const m of matches) {
    const group = byLine.get(m.bankLineId);
    if (group) group.push(m);
    else byLine.set(m.bankLineId, [m]);
  }
  return byLine;
}

/** Matched in-period rows whose entries no longer add up, signed, to the row
 *  (an entry was edited or deleted after it was matched). */
export function linesWithEntriesMismatch(lines: CloseLine[], matches: CloseMatch[]): string[] {
  const byLine = matchesByLine(matches);
  return lines
    .filter((line) => {
      const entries = byLine.get(line.id);
      if (!line.inStatementPeriod || !entries) return false;
      const sum = entries.reduce(
        (total, e) => total + (e.flow === "expense" ? -e.amountCents : e.amountCents),
        0,
      );
      return sum !== line.amountCents;
    })
    .map((line) => line.id);
}

/**
 * Every reason the session cannot close, in the CloseBlocker union's order;
 * empty means it can. "Not in the latest download" flags never block.
 */
export function closeBlockers(i: {
  session: CloseSessionFacts;
  lines: CloseLine[];
  matches: CloseMatch[];
}): CloseBlocker[] {
  const { session, lines, matches } = i;
  const blockers: CloseBlocker[] = [];

  const missing: ("opening" | "closing")[] = [];
  if (session.openingBalanceCents === null) missing.push("opening");
  if (session.closingBalanceCents === null) missing.push("closing");
  if (missing.length > 0) blockers.push({ code: "balance_missing", missing });

  // A download made after the period ended, by the Eastern calendar.
  if (
    session.uploadedAt === null ||
    easternDateString(session.uploadedAt) <= session.statementPeriodEnd
  ) {
    blockers.push({ code: "upload_not_after_period_end", periodEnd: session.statementPeriodEnd });
  }

  const byLine = matchesByLine(matches);
  const inPeriod = lines.filter((l) => l.inStatementPeriod);

  const unmatched = inPeriod.filter((l) => !byLine.has(l.id)).map((l) => l.id);
  if (unmatched.length > 0) blockers.push({ code: "unmatched_lines", bankLineIds: unmatched });

  const mismatched = linesWithEntriesMismatch(lines, matches);
  if (mismatched.length > 0) blockers.push({ code: "entries_mismatch", bankLineIds: mismatched });

  // Posted and same-account checks cover every match, in period or not.
  const notPosted = [...new Set(matches.filter((m) => m.status !== "posted").map((m) => m.id))];
  if (notPosted.length > 0) {
    blockers.push({ code: "transaction_not_posted", transactionIds: notPosted });
  }
  const moved = [
    ...new Set(
      matches.filter((m) => m.bankAccountId !== session.bankAccountId).map((m) => m.id),
    ),
  ];
  if (moved.length > 0) {
    blockers.push({ code: "transaction_account_mismatch", transactionIds: moved });
  }

  const { deltaCents } = computeTieOut({
    openingBalanceCents: session.openingBalanceCents,
    closingBalanceCents: session.closingBalanceCents,
    matchedLineAmountsCents: inPeriod.filter((l) => byLine.has(l.id)).map((l) => l.amountCents),
  });
  if (deltaCents !== null && deltaCents !== 0) {
    blockers.push({ code: "out_of_balance", deltaCents });
  }

  return blockers;
}

/** The sentence shown under the Close button and returned by the close route. */
export function closeBlockerMessage(b: CloseBlocker): string {
  switch (b.code) {
    case "balance_missing":
      if (b.missing.length > 1) return "Enter the statement opening and closing balances.";
      return b.missing[0] === "opening"
        ? "Enter the statement opening balance."
        : "Enter the statement closing balance.";
    case "upload_not_after_period_end":
      return `Upload a download made after ${formatCalendarDate(b.periodEnd, "long")}, so nothing from the end of the month is missed.`;
    case "unmatched_lines":
      return b.bankLineIds.length === 1
        ? "1 bank row is still unmatched."
        : `${b.bankLineIds.length} bank rows are still unmatched.`;
    case "entries_mismatch":
      return b.bankLineIds.length === 1
        ? "1 matched row no longer adds up. Unmatch it and match again."
        : `${b.bankLineIds.length} matched rows no longer add up. Unmatch them and match again.`;
    case "transaction_not_posted":
      return "A matched ledger entry is no longer posted. Unmatch it before closing.";
    case "transaction_account_mismatch":
      return "A matched ledger entry is now on a different bank account. Unmatch it before closing.";
    case "out_of_balance":
      return `Does not balance: off by ${formatBankDollars(Math.abs(b.deltaCents))}.`;
    default: {
      const unhandled: never = b;
      return unhandled;
    }
  }
}
