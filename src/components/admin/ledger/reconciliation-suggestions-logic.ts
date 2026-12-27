/**
 * Pure rules for the suggested-matches panel (DECISION-136): what is ticked, what
 * each pair says and how a confirm is reported. The list itself comes from the
 * server (suggestMatches); nothing here decides what is suggested.
 */

import {
  formatBankDollars,
  type ConfirmSkipReason,
  type ConfirmSuggestionsResponse,
  type SuggestionPair,
} from "@/lib/reconciliation";
import type { Suggestion } from "@/lib/reconciliation-suggest";
import { formatCalendarDate } from "@/lib/format-date";

const PAYMENT_METHOD_NAMES: Record<string, string> = {
  check: "Check",
  cash: "Cash",
  zeffy: "Zeffy",
  debit_card: "Debit Card",
  bill_pay: "Bill Pay",
  other: "Other",
};

/** The reconciliation screens' names for a payment method. */
export const PAYMENT_METHOD_OPTIONS = Object.entries(PAYMENT_METHOD_NAMES);

export function paymentMethodLabel(method: string): string {
  return (
    PAYMENT_METHOD_NAMES[method] ??
    method
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}

/** Only what the treasurer changed is stored; everything else takes its default. */
export type PairChoice = "ticked" | "unticked" | "unmatched";
export type PairChoices = ReadonlyMap<string, PairChoice>;

export function pairKey(p: SuggestionPair): string {
  return `${p.bankLineId}:${p.transactionId}`;
}

export function isTicked(s: Suggestion, choices: PairChoices): boolean {
  const choice = choices.get(pairKey(s));
  return choice ? choice === "ticked" : s.preTicked;
}

/** Ids only: the server takes nothing else. */
export function tickedPairs(
  suggestions: readonly Suggestion[],
  choices: PairChoices,
): SuggestionPair[] {
  return suggestions
    .filter((s) => isTicked(s, choices))
    .map((s) => ({ bankLineId: s.bankLineId, transactionId: s.transactionId }));
}

/** A suggestion with the bank row and entry it names, both already on the page. */
export type SuggestionRow<L, E> = { suggestion: Suggestion; line: L; entry: E };

/** A pair whose row or entry is not on the page is left out. */
export function joinSuggestions<L extends { id: string }, E extends { id: string }>(
  suggestions: readonly Suggestion[],
  lines: readonly L[],
  entries: readonly E[],
): SuggestionRow<L, E>[] {
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const entryById = new Map(entries.map((e) => [e.id, e]));
  return suggestions.flatMap((suggestion) => {
    const line = lineById.get(suggestion.bankLineId);
    const entry = entryById.get(suggestion.transactionId);
    return line && entry ? [{ suggestion, line, entry }] : [];
  });
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function reasonLine(s: Suggestion, checkNumber: string | null): string {
  if (s.basis === "check_number") return `Check number ${checkNumber ?? ""} matches.`;
  const when =
    s.daysBefore === 0
      ? "the same day"
      : s.daysBefore > 0
        ? `${days(s.daysBefore)} earlier`
        : `${days(-s.daysBefore)} later`;
  return `One unmatched entry fits this amount, dated ${when}.`;
}

/** Why a pair is listed unticked; null when it is ticked by default. */
export function dateWarning(s: Suggestion): string | null {
  if (s.preTicked) return null;
  const gap = `${days(Math.abs(s.daysBefore))} ${s.daysBefore >= 0 ? "before" : "after"}`;
  return `Entry is dated ${gap} the bank row. Check it before ticking.`;
}

/** "$25.00, bank row of Mar 8, 2001". Captured at submit: a skipped row may be gone. */
export function pairLabel(line: { amountCents: number; postingDate: string }): string {
  return `${formatBankDollars(line.amountCents)}, bank row of ${formatCalendarDate(line.postingDate)}`;
}

export function checkboxLabel(line: { amountCents: number; postingDate: string }): string {
  return `Match the ${formatCalendarDate(line.postingDate)} bank row for ${formatBankDollars(line.amountCents)}`;
}

/** `already_this_pair` is a success that happened earlier, so it has no line. */
const SKIP_REASON_TEXT: Record<Exclude<ConfirmSkipReason, "already_this_pair">, string> = {
  row_gone: "that bank row is no longer there",
  row_already_matched: "that row is already matched",
  entry_unavailable: "that entry is already matched elsewhere, or was changed or deleted",
  no_longer_clear: "no longer a clear match; use Match on that row",
};

export type ResultNotice = { headline: string; items: string[] };

const were = (n: number) => (n === 1 ? "was" : "were");

export function confirmNotice(
  r: ConfirmSuggestionsResponse,
  label: (p: SuggestionPair) => string,
): { toast: string | null; notice: ResultNotice | null } {
  const items: string[] = [];
  let already = 0;
  for (const s of r.skipped) {
    if (s.reason === "already_this_pair") already += 1;
    else items.push(`${label(s)}: ${SKIP_REASON_TEXT[s.reason]}.`);
  }
  const matched = r.matched.length;
  const alreadyText = already > 0 ? `${already} ${were(already)} already matched.` : null;

  if (items.length === 0) {
    if (matched === 0) return { toast: "Those rows were already matched.", notice: null };
    return { toast: [`Matched ${matched}.`, alreadyText].filter(Boolean).join(" "), notice: null };
  }
  const headline = [
    matched > 0 ? `Matched ${matched}.` : "Nothing was matched.",
    alreadyText,
    `${items.length} ${were(items.length)} not matched:`,
  ]
    .filter(Boolean)
    .join(" ");
  return { toast: null, notice: { headline, items } };
}

export const SESSION_GONE_MESSAGE = "This reconciliation is no longer open. Nothing was matched.";
export const NO_PERMISSION_MESSAGE = "You do not have permission to match. Nothing was matched.";
export const UNKNOWN_FAILURE_MESSAGE =
  "Could not confirm the matches. Reload the page to see what was matched before trying again.";

/** A refused or failed confirm. `sessionGone` means the page is out of date. */
export function confirmFailure(
  status: number,
  body: { code?: string; error?: string },
): { message: string; sessionGone: boolean } {
  if (status === 404 || (status === 409 && body.code === "session_not_open")) {
    return { message: SESSION_GONE_MESSAGE, sessionGone: true };
  }
  if (status === 409 && body.error) return { message: body.error, sessionGone: false };
  if (status === 401 || status === 403) {
    return { message: NO_PERMISSION_MESSAGE, sessionGone: false };
  }
  return { message: UNKNOWN_FAILURE_MESSAGE, sessionGone: false };
}
