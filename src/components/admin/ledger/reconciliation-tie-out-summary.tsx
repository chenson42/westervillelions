"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  formatBankDollars,
  type CloseBlocker,
  type TieOutResult,
} from "@/lib/reconciliation";
import { closeBlockerMessage } from "@/lib/reconciliation-close";

interface ReconciliationTieOutSummaryProps {
  sessionId: string;
  tieOut: TieOutResult;
  isOpen: boolean;
  canRecord: boolean;
  /** Every reason Close is unavailable (closeBlockers()); empty = can close. */
  blockers: CloseBlocker[];
}

/** A balance that is not entered yet is never shown as money. */
function balanceText(cents: number | null): string {
  return cents === null ? "Not entered" : formatBankDollars(cents);
}

/**
 * Running tie-out delta (opening + cleared vs. closing) and the Close button.
 * HARD gate, no override: Close is disabled while closeBlockers() returns
 * anything, each reason is listed, and the server evaluates the same list.
 */
export default function ReconciliationTieOutSummary({
  sessionId,
  tieOut,
  isOpen,
  canRecord,
  blockers,
}: ReconciliationTieOutSummaryProps) {
  const router = useRouter();
  const [closing, setClosing] = useState(false);

  const canClose = blockers.length === 0;

  async function handleClose() {
    setClosing(true);
    try {
      const res = await fetch(
        `/api/admin/ledger/reconciliation/sessions/${sessionId}/close`,
        { method: "POST" },
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        toast.error(data.error ?? "Failed to close session.");
        router.refresh();
        return;
      }

      toast.success(
        `Session closed — ${data.clearedCount} transaction${data.clearedCount === 1 ? "" : "s"} reconciled.`,
      );
      router.refresh();
    } catch {
      toast.error("Could not close the session. Try again.");
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Tie-Out</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-400 mb-1">Opening</p>
          <p className="text-lg font-semibold text-gray-900 tabular-nums">
            {balanceText(tieOut.openingBalanceCents)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-400 mb-1">Cleared activity</p>
          <p className="text-lg font-semibold text-gray-900 tabular-nums">
            {formatBankDollars(tieOut.matchedTotalCents)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-400 mb-1">Statement closing</p>
          <p className="text-lg font-semibold text-gray-900 tabular-nums">
            {balanceText(tieOut.closingBalanceCents)}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-gray-400 mb-1">Delta</p>
          <p
            className={`text-lg font-semibold tabular-nums ${
              tieOut.deltaCents === null
                ? "text-gray-500"
                : tieOut.balanced
                  ? "text-green-700"
                  : "text-amber-700"
            }`}
          >
            {tieOut.deltaCents === null ? "—" : formatBankDollars(tieOut.deltaCents)}
          </p>
        </div>
      </div>

      {tieOut.deltaCents === null ? (
        <p className="text-sm text-gray-600 font-medium mb-4">
          {tieOut.closingBalanceCents === null
            ? "Enter the closing balance when the statement arrives."
            : "Enter the opening balance to check the totals."}
        </p>
      ) : tieOut.balanced ? (
        <p className="text-sm text-green-700 font-medium mb-4">
          Balanced
          {tieOut.unmatchedInPeriodCount > 0
            ? " — but bank lines are still unmatched below."
            : "."}
        </p>
      ) : (
        <p className="text-sm text-amber-700 font-medium mb-4">
          Does not balance yet — match or create the remaining activity below.
        </p>
      )}

      {isOpen && canRecord && (
        <>
          {!canClose && (
            <div className="mb-3 text-sm text-gray-700">
              <p className="font-semibold">Before you can close:</p>
              <ul className="mt-1 list-disc pl-5 space-y-1">
                {blockers.map((b) => (
                  <li key={b.code}>{closeBlockerMessage(b)}</li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            onClick={handleClose}
            disabled={!canClose || closing}
            className="bg-lions-blue text-white px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue-dark transition disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px]"
          >
            {closing ? "Closing…" : "Close session"}
          </button>
        </>
      )}
    </div>
  );
}
