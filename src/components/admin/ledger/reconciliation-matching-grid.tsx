"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type {
  BankLineWithMatch,
  CandidateTransactionRow,
  MatchedTransactionRow,
} from "@/lib/reconciliation-queries";
import type { LedgerFund, LedgerCategory } from "@/lib/db/schema";
import {
  formatBankDollars,
  isRemovableLine,
  type OutOfPeriodStatus,
  type ReconErrorBody,
  type RemoveLineResponse,
} from "@/lib/reconciliation";
import { formatCalendarDate } from "@/lib/format-date";
import { monthDayLabel, monthYearLabel } from "./reconciliation-bank-status";
import ReconciliationMatchPicker from "./reconciliation-match-picker";
import ReconciliationCreateFromBankLineDialog from "./reconciliation-create-from-bank-line-dialog";
import CorrectReimbursementDialog from "./correct-reimbursement-dialog";
import type { CreateFromBankLineCandidate } from "@/lib/ledger-reimbursement-correction";
import type { Suggestion } from "@/lib/reconciliation-suggest";
import type { BankLinePrefill } from "@/lib/reconciliation-prefill";
import ReconciliationSuggestionsPanel, {
  ConfirmResultNotice,
} from "./reconciliation-suggestions-panel";
import { joinSuggestions } from "./reconciliation-suggestions-logic";
import { useReconciliationSuggestions } from "./use-reconciliation-suggestions";

function Badge({ tone, children }: { tone: "gray" | "amber" | "red"; children: React.ReactNode }) {
  const tones = {
    gray: "bg-gray-100 border-gray-200 text-gray-700",
    amber: "bg-amber-50 border-amber-200 text-amber-800",
    red: "bg-red-50 border-red-200 text-red-800",
  };
  return (
    <span
      className={`inline-flex items-center rounded-lg border text-xs font-semibold px-2 py-0.5 ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function OutOfPeriodBadge({ status }: { status: OutOfPeriodStatus | undefined }) {
  const red = <Badge tone="red">Not in any reconciled month</Badge>;
  if (!status) return red;
  switch (status.kind) {
    case "reconciled":
      return <Badge tone="gray">Matched in {monthYearLabel(status.periodStart)}</Badge>;
    case "unmatched_elsewhere":
      return <Badge tone="amber">Unmatched in {monthYearLabel(status.periodStart)}</Badge>;
    case "belongs_to":
      return <Badge tone="gray">Belongs to {monthYearLabel(status.monthStart)}</Badge>;
    case "in_no_period":
      return red;
    default: {
      const unhandled: never = status;
      return unhandled;
    }
  }
}

/** The body of the "Remove this bank row?" confirmation. */
export function removeRowDescription(row: {
  postingDate: string;
  amountCents: number;
  matchCount: number;
}): string {
  const entries =
    row.matchCount === 0
      ? ""
      : row.matchCount === 1
        ? " Its 1 matched ledger entry goes back to unmatched."
        : ` Its ${row.matchCount} matched ledger entries go back to unmatched.`;
  return `This deletes the ${monthDayLabel(row.postingDate)} row for ${formatBankDollars(row.amountCents)} from this session.${entries} No ledger entry is changed or deleted. If the bank reworded or re-dated this item, match the existing entry to the new row; do not create a second entry. If the row is real, uploading a file that has it brings it back.`;
}

function formatDollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

/** Same signed convention as the match picker's own `signedAmount()` and the
 *  server's exact-sum re-check — expense negative, income positive. */
function signedAmount(txn: { flow: string; amountCents: number }): number {
  return txn.flow === "expense" ? -txn.amountCents : txn.amountCents;
}

interface ReconciliationMatchingGridProps {
  sessionId: string;
  bankLines: BankLineWithMatch[];
  candidateTransactions: CandidateTransactionRow[];
  /** Every matched transaction across the session, one row per match —
   *  grouped below by bankLineId to render each matched line's expandable
   *  "Matched · N" list and to source each row's own matchId for its
   *  per-row Unmatch action (DECISION-051). A legacy 1:1 match is simply a
   *  group of length 1 — no special-casing needed. */
  matchedTransactions: MatchedTransactionRow[];
  funds: LedgerFund[];
  categories: LedgerCategory[];
  isOpen: boolean;
  canRecord: boolean;
  /** The session's bank account: preselected when a candidate's missing account
   *  is added from "Use that entry instead" (B-108). */
  bankAccountId: string;
  /** Out-of-period line id → where its copy lives (getOutOfPeriodStatuses).
   *  Those rows are display-only here: no Match / Create (the routes 409). */
  outOfPeriodStatuses: Record<string, OutOfPeriodStatus>;
  /** Open, can record, and (never reopened or can manage). */
  canRemove: boolean;
  /** Matched rows whose entries no longer add up to the row. */
  mismatchLineIds: string[];
  /** Clear pairs to confirm (DECISION-136). Empty unless open and can record. */
  suggestions: Suggestion[];
  /** Bank line id → fund and category a new entry starts with. */
  prefills: Record<string, BankLinePrefill>;
}

/**
 * In-period bank-line table with inline Match / Unmatch / Create-transaction
 * actions, plus a visually distinct, clearly-labeled collapsed section for
 * out-of-period lines (never mixed into the primary grid — Phase 1 Pass 4:
 * out-of-period rows are flagged, never silently dropped or silently
 * included in this session's tie-out/close gate).
 *
 * A matched line — whether a single 1:1 pick or a batch of N — renders as
 * "Matched · N", expandable to the underlying transaction list with a
 * per-row Unmatch action. v1 is per-row unmatch only: correcting a wrong
 * pick inside a batch means unmatching every row down to zero, then
 * re-opening the picker to select the corrected full set fresh (architect
 * §4 / DECISION-051) — a bank line with any match at all is "claimed" and
 * won't reopen the picker until it has zero matches again.
 *
 * Read-only (no action column) once the session is closed or the viewer
 * lacks LEDGER_RECORD.
 */
export default function ReconciliationMatchingGrid({
  sessionId,
  bankLines,
  candidateTransactions,
  matchedTransactions,
  funds,
  categories,
  isOpen,
  canRecord,
  bankAccountId,
  outOfPeriodStatuses,
  canRemove,
  mismatchLineIds,
  suggestions,
  prefills,
}: ReconciliationMatchingGridProps) {
  const router = useRouter();
  const [matchPickerLine, setMatchPickerLine] = useState<BankLineWithMatch | null>(null);
  const [matchPickerQuery, setMatchPickerQuery] = useState("");
  const [createLine, setCreateLine] = useState<BankLineWithMatch | null>(null);
  // "Use that entry instead": the paid reimbursement to repair (it has no bank
  // account), and the bank line to match it against once it is repaired.
  const [repair, setRepair] = useState<{ transactionId: string; line: BankLineWithMatch } | null>(
    null,
  );
  const repairSavedRef = useRef(false);
  const [unmatchTarget, setUnmatchTarget] = useState<{
    matchId: string;
    bankLineId: string;
    transactionId: string;
    label: string;
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<BankLineWithMatch | null>(null);
  const [showOutOfPeriod, setShowOutOfPeriod] = useState(false);
  const [expandedLineIds, setExpandedLineIds] = useState<Set<string>>(new Set());

  const inPeriod = bankLines.filter((l) => l.inStatementPeriod);
  const outOfPeriod = bankLines.filter((l) => !l.inStatementPeriod);

  const matchesByBankLineId = new Map<string, MatchedTransactionRow[]>();
  for (const m of matchedTransactions) {
    const arr = matchesByBankLineId.get(m.bankLineId) ?? [];
    arr.push(m);
    matchesByBankLineId.set(m.bankLineId, arr);
  }

  const canAct = isOpen && canRecord;

  const suggestionRows = canAct
    ? joinSuggestions(suggestions, bankLines, candidateTransactions)
    : [];
  const { choices, choose, confirm, busy, notice, dismissNotice, confirmedCleanly } =
    useReconciliationSuggestions(sessionId, suggestionRows);
  // A clean confirm that emptied the panel took the focused button with it.
  const linesHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (busy || !confirmedCleanly.current) return;
    confirmedCleanly.current = false;
    if (suggestionRows.length === 0) linesHeadingRef.current?.focus();
  }, [busy, suggestionRows.length, confirmedCleanly]);

  function openPicker(line: BankLineWithMatch, query = "") {
    setMatchPickerQuery(query);
    setMatchPickerLine(line);
  }

  function handleUseCandidate(line: BankLineWithMatch, candidate: CreateFromBankLineCandidate) {
    setCreateLine(null);
    if (candidate.needsBankAccount) {
      repairSavedRef.current = false;
      setRepair({ transactionId: candidate.transactionId, line });
    } else {
      // Already on this account: it is in the picker's list; filter to its amount.
      openPicker(line, (Math.abs(candidate.amountCents) / 100).toFixed(2));
    }
  }

  function toggleExpanded(lineId: string) {
    setExpandedLineIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });
  }

  async function handleUnmatch() {
    if (!unmatchTarget) return;
    try {
      const res = await fetch(
        `/api/admin/ledger/reconciliation/sessions/${sessionId}/match/${unmatchTarget.matchId}`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to unmatch this transaction.");
      }
      toast.success("Unmatched.");
      // If the pair is suggested again it comes back unticked, with a mark.
      choose([unmatchTarget], "unmatched");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not unmatch this transaction. Try again."
      );
      router.refresh();
    } finally {
      setUnmatchTarget(null);
    }
  }

  async function handleRemove() {
    const line = removeTarget;
    if (!line) return;
    setRemoveTarget(null);
    try {
      const res = await fetch(
        `/api/admin/ledger/reconciliation/sessions/${sessionId}/bank-lines/${line.id}`,
        { method: "DELETE" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error((data as Partial<ReconErrorBody>).error || "Could not remove this row. Try again.");
      } else {
        const n = (data as RemoveLineResponse).unmatchedCount;
        toast.success(
          n > 0
            ? `Row removed. ${n} ledger ${n === 1 ? "entry is" : "entries are"} unmatched again.`
            : "Row removed.",
        );
      }
    } catch {
      toast.error("Could not remove this row. Try again.");
    }
    router.refresh();
  }

  /** `outside`: the out-of-period section — status says where the copy lives,
   *  and there is no Match / Create (the server refuses both, 409). */
  function renderTable(lines: BankLineWithMatch[], outside = false) {
    const colSpan = canAct ? 6 : 5;
    return (
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="relative overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Date
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Description
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Check/Slip #
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Amount
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Status
                </th>
                {canAct && (
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {lines.map((line) => {
                const matched = line.matchedTransactionIds.length > 0;
                const lineMatches = matchesByBankLineId.get(line.id) ?? [];
                const expanded = expandedLineIds.has(line.id);
                return (
                  <Fragment key={line.id}>
                    <tr>
                      <td className="px-4 py-3 text-sm text-gray-700 whitespace-nowrap">
                        {formatCalendarDate(line.postingDate)}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 max-w-[20rem]">
                        <div className="truncate">{line.description}</div>
                        {mismatchLineIds.includes(line.id) && (
                          <p className="mt-1 min-w-[12rem] text-xs font-medium text-red-600">
                            Entries no longer add up to this row; unmatch and match again
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 tabular-nums whitespace-nowrap">
                        {line.checkOrSlipNumber ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-sm font-semibold tabular-nums text-right whitespace-nowrap">
                        {formatDollars(line.amountCents)}
                      </td>
                      <td className="px-4 py-3 text-sm whitespace-nowrap">
                        {matched ? (
                          <button
                            type="button"
                            onClick={() => toggleExpanded(line.id)}
                            aria-expanded={expanded}
                            className="inline-flex items-center gap-1 rounded-lg bg-green-50 border border-green-200 text-green-800 text-xs font-semibold px-2 py-0.5 hover:bg-green-100 transition focus:outline-none focus:ring-2 focus:ring-lions-blue"
                          >
                            <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>
                            Matched &middot; {line.matchedTransactionIds.length}
                          </button>
                        ) : outside ? (
                          <OutOfPeriodBadge status={outOfPeriodStatuses[line.id]} />
                        ) : (
                          <span className="inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-2 py-0.5">
                            Unmatched
                          </span>
                        )}
                        {line.notInLatest && (
                          <span className="ml-2">
                            <Badge tone="amber">Not in the latest download</Badge>
                          </span>
                        )}
                      </td>
                      {canAct && (
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                          {!matched && !outside && (
                            <>
                              <button
                                type="button"
                                onClick={() => openPicker(line)}
                                className="text-sm font-semibold text-lions-blue hover:text-lions-blue-dark transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded px-1 py-0.5"
                              >
                                Match
                              </button>
                              <button
                                type="button"
                                onClick={() => setCreateLine(line)}
                                className="text-sm font-semibold text-lions-blue hover:text-lions-blue-dark transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded px-1 py-0.5"
                              >
                                Create transaction
                              </button>
                            </>
                          )}
                          {canRemove &&
                            isRemovableLine({
                              notInLatest: line.notInLatest,
                              inStatementPeriod: line.inStatementPeriod,
                              matched,
                            }) && (
                              <button
                                type="button"
                                onClick={() => setRemoveTarget(line)}
                                aria-label={`Remove the ${monthDayLabel(line.postingDate)} row for ${formatBankDollars(line.amountCents)}`}
                                className="min-h-[44px] min-w-[44px] text-sm font-semibold text-gray-600 hover:text-red-600 transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded px-1"
                              >
                                Remove
                              </button>
                            )}
                        </td>
                      )}
                    </tr>
                    {matched && expanded && (
                      <tr>
                        <td colSpan={colSpan} className="bg-gray-50 px-4 py-3">
                          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-2">
                            Matched transactions
                          </p>
                          <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
                            {lineMatches.map((m) => (
                              <li
                                key={m.matchId}
                                className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="text-sm text-gray-700">
                                  <span className="tabular-nums">{formatCalendarDate(m.txnDate)}</span>
                                  {" · "}
                                  {m.party || m.memo || <span className="text-gray-400">&mdash;</span>}
                                </div>
                                <div className="flex items-center gap-4">
                                  <span className="text-sm font-semibold tabular-nums">
                                    {formatDollars(signedAmount(m))}
                                  </span>
                                  {canAct && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnmatchTarget({
                                          matchId: m.matchId,
                                          bankLineId: line.id,
                                          transactionId: m.id,
                                          label: `${formatCalendarDate(m.txnDate)} · ${
                                            m.party || m.memo || "this transaction"
                                          } (${formatDollars(signedAmount(m))})`,
                                        })
                                      }
                                      className="text-sm font-semibold text-gray-600 hover:text-red-600 transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded px-1 py-0.5"
                                    >
                                      Unmatch
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div>
      <ConfirmResultNotice notice={notice} onDismiss={dismissNotice} />
      <div className="space-y-4">
        <ReconciliationSuggestionsPanel
          rows={suggestionRows}
          choices={choices}
          busy={busy}
          onChoose={choose}
          onConfirm={confirm}
        />
        <div>
          <h2
            ref={linesHeadingRef}
            tabIndex={-1}
            className="text-lg font-semibold text-gray-900 mb-3 rounded focus:outline-none focus:ring-2 focus:ring-lions-blue"
          >
            Bank lines (this statement period)
          </h2>
          {inPeriod.length === 0 ? (
            <div className="bg-gray-50 rounded-2xl p-10 text-center text-gray-500">
              {canAct ? "No bank rows yet. Upload your first download above." : "No bank rows yet."}
            </div>
          ) : (
            renderTable(inPeriod)
          )}
        </div>

        {outOfPeriod.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowOutOfPeriod((v) => !v)}
              className="flex items-center gap-1 text-sm font-semibold text-gray-600 hover:text-gray-900 transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded px-1 py-0.5"
              aria-expanded={showOutOfPeriod}
            >
              <span aria-hidden="true">{showOutOfPeriod ? "▾" : "▸"}</span>
              {showOutOfPeriod ? "Hide" : "Show"} {outOfPeriod.length} row
              {outOfPeriod.length === 1 ? "" : "s"} outside this statement period
            </button>
            {showOutOfPeriod && (
              <div className="mt-3">
                <div className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                  Your bank files include rows from other months. They aren&rsquo;t part of this
                  statement, don&rsquo;t count toward its totals, and can&rsquo;t be matched here.
                  Each row shows where it belongs. &ldquo;Not in any reconciled month&rdquo; means
                  the month it is dated in is already closed (often a late, back-dated bank
                  posting): check it against that month&rsquo;s bank statement.
                </div>
                {renderTable(outOfPeriod, true)}
              </div>
            )}
          </div>
        )}

        {matchPickerLine && (
          <ReconciliationMatchPicker
            sessionId={sessionId}
            bankLine={matchPickerLine}
            candidateTransactions={candidateTransactions}
            open={Boolean(matchPickerLine)}
            onOpenChange={(o) => !o && setMatchPickerLine(null)}
            initialQuery={matchPickerQuery}
            sessionBankAccountId={bankAccountId}
          />
        )}

        {createLine && (
          <ReconciliationCreateFromBankLineDialog
            sessionId={sessionId}
            bankLine={createLine}
            funds={funds}
            categories={categories}
            open={Boolean(createLine)}
            onOpenChange={(o) => !o && setCreateLine(null)}
            onUseCandidate={(c) => handleUseCandidate(createLine, c)}
            prefill={prefills[createLine.id]}
          />
        )}

        {repair && (
          <CorrectReimbursementDialog
            transactionId={repair.transactionId}
            mode="add_bank_account"
            preselectBankAccountId={bankAccountId}
            open
            onSaved={() => {
              repairSavedRef.current = true;
            }}
            onOpenChange={(o) => {
              if (o) return;
              const { line } = repair;
              const saved = repairSavedRef.current;
              setRepair(null);
              // Repaired: it now appears in the picker, filtered to this amount.
              if (saved) openPicker(line, (Math.abs(line.amountCents) / 100).toFixed(2));
            }}
          />
        )}

        <ConfirmDialog
          open={Boolean(unmatchTarget)}
          onOpenChange={(o) => !o && setUnmatchTarget(null)}
          title="Unmatch this transaction?"
          description={
            unmatchTarget
              ? `Removes ${unmatchTarget.label} from this batch. It returns to unmatched — you can re-match at any time. Any other transactions matched to this bank line are unaffected.`
              : "This removes the link between the bank line and the transaction. It returns to unmatched — you can re-match at any time."
          }
          confirmLabel="Unmatch"
          destructive
          onConfirm={handleUnmatch}
        />

        <ConfirmDialog
          open={Boolean(removeTarget)}
          onOpenChange={(o) => !o && setRemoveTarget(null)}
          title="Remove this bank row?"
          description={
            removeTarget
              ? removeRowDescription({
                  postingDate: removeTarget.postingDate,
                  amountCents: removeTarget.amountCents,
                  matchCount: removeTarget.matchedTransactionIds.length,
                })
              : ""
          }
          confirmLabel="Remove row"
          destructive
          onConfirm={handleRemove}
        />
      </div>
    </div>
  );
}
