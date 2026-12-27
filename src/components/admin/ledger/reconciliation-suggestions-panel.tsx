"use client";

import { useEffect, useRef } from "react";
import { MAX_CONFIRM_PAIRS, formatBankDollars, type SuggestionPair } from "@/lib/reconciliation";
import type { BankLineWithMatch, CandidateTransactionRow } from "@/lib/reconciliation-queries";
import { formatCalendarDate } from "@/lib/format-date";
import {
  checkboxLabel,
  dateWarning,
  isTicked,
  pairKey,
  paymentMethodLabel,
  reasonLine,
  type PairChoices,
  type ResultNotice,
  type SuggestionRow,
} from "./reconciliation-suggestions-logic";

interface ReconciliationSuggestionsPanelProps {
  rows: SuggestionRow<BankLineWithMatch, CandidateTransactionRow>[];
  choices: PairChoices;
  busy: boolean;
  onChoose: (pairs: SuggestionPair[], choice: "ticked" | "unticked") => void;
  onConfirm: () => void;
}

const linkButton =
  "min-h-[44px] rounded-lg px-2 text-sm font-semibold text-lions-blue hover:text-lions-blue-dark hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue";

/**
 * Pairs the server found clear, for the treasurer to check and confirm together.
 * Nothing here is matched yet, so nothing is styled or worded as if it were.
 * One card per pair at every width: no table, no sideways scrolling on a phone.
 * The Match button follows the last pair, so reaching it passes every pair.
 */
export default function ReconciliationSuggestionsPanel({
  rows,
  choices,
  busy,
  onChoose,
  onConfirm,
}: ReconciliationSuggestionsPanelProps) {
  if (rows.length === 0) return null;

  const all = rows.map((r) => r.suggestion);
  const count = all.filter((s) => isTicked(s, choices)).length;
  const overCap = count > MAX_CONFIRM_PAIRS;

  return (
    <section
      aria-labelledby="suggested-matches-heading"
      className="bg-white rounded-2xl shadow-sm overflow-hidden p-4 sm:p-6"
    >
      <h2 id="suggested-matches-heading" className="text-lg font-semibold text-gray-900">
        Suggested matches ({rows.length})
      </h2>
      <p className="mt-1 text-sm text-gray-600">
        Each bank row below has one clear entry. Nothing is matched until you choose Match.
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onChoose(all, "ticked")} className={linkButton}>
          Tick all
        </button>
        <button type="button" disabled={busy} onClick={() => onChoose(all, "unticked")} className={linkButton}>
          Untick all
        </button>
      </div>

      <ul className="mt-2 space-y-3">
        {rows.map(({ suggestion, line, entry }) => {
          const key = pairKey(suggestion);
          const warning = dateWarning(suggestion);
          const unmatched = choices.get(key) === "unmatched";
          const describedBy = [
            `why-${key}`,
            warning ? `warn-${key}` : null,
            unmatched ? `mark-${key}` : null,
          ]
            .filter(Boolean)
            .join(" ");
          const payee = [entry.party, entry.memo].filter(Boolean).join(" · ");
          return (
            <li key={key} className="rounded-2xl border border-gray-200 p-3">
              <div className="flex items-start gap-2">
                <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                  <span className="sr-only">{checkboxLabel(line)}</span>
                  <input
                    type="checkbox"
                    checked={isTicked(suggestion, choices)}
                    disabled={busy}
                    onChange={(e) => onChoose([suggestion], e.target.checked ? "ticked" : "unticked")}
                    aria-describedby={describedBy}
                    className="h-5 w-5 rounded border-gray-300 text-lions-blue focus:outline-none focus:ring-2 focus:ring-lions-blue"
                  />
                </label>
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-bold tabular-nums text-gray-900">
                    {formatBankDollars(line.amountCents)}
                  </p>
                  <p id={`why-${key}`} className="text-sm text-gray-600 [overflow-wrap:anywhere]">
                    {reasonLine(suggestion, line.checkOrSlipNumber)}
                  </p>
                  {warning && (
                    <p id={`warn-${key}`} className="text-sm font-medium text-amber-800">
                      {warning}
                    </p>
                  )}
                  {unmatched && (
                    <p id={`mark-${key}`} className="text-sm font-medium text-amber-800">
                      You unmatched this
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 [overflow-wrap:anywhere]">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Bank</p>
                  <p className="tabular-nums">{formatCalendarDate(line.postingDate)}</p>
                  <p>{line.description}</p>
                  {/* On a credit this value is a deposit-slip number, not a check number. */}
                  {line.amountCents < 0 && line.checkOrSlipNumber && (
                    <p className="tabular-nums">Check {line.checkOrSlipNumber}</p>
                  )}
                </div>
                <div className="min-w-0 rounded-lg bg-gray-50 p-3 text-sm text-gray-700 [overflow-wrap:anywhere]">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Books</p>
                  <p className="tabular-nums">{formatCalendarDate(entry.txnDate)}</p>
                  <p>{payee || "No payee or memo"}</p>
                  {entry.checkNumber && <p className="tabular-nums">Check {entry.checkNumber}</p>}
                  {entry.paymentMethod && !(entry.paymentMethod === "check" && entry.checkNumber) && (
                    <p>{paymentMethodLabel(entry.paymentMethod)}</p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 border-t border-gray-200 pt-3">
        {overCap && (
          <p className="mb-2 text-sm font-medium text-amber-800">
            Tick {MAX_CONFIRM_PAIRS} or fewer at a time.
          </p>
        )}
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy || count === 0 || overCap}
          className="w-full min-h-[44px] rounded-lg bg-lions-blue px-6 py-3 font-semibold text-white transition hover:bg-lions-blue-dark disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue focus:ring-offset-2 sm:w-auto"
        >
          {busy ? "Matching…" : `Match ${count} ticked`}
        </button>
      </div>
    </section>
  );
}

/**
 * What a confirm did when not everything matched. Stays until dismissed. The
 * status wrapper is always in the page so the message is announced.
 */
export function ConfirmResultNotice({
  notice,
  onDismiss,
}: {
  notice: ResultNotice | null;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice) ref.current?.focus();
  }, [notice]);

  return (
    <div role="status">
      {notice && (
        <div
          ref={ref}
          tabIndex={-1}
          className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 focus:outline-none focus:ring-2 focus:ring-lions-blue [overflow-wrap:anywhere]"
        >
          <p className="font-semibold">{notice.headline}</p>
          {notice.items.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {notice.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          )}
          <button type="button" onClick={onDismiss} className={`mt-1 -ml-2 ${linkButton}`}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
