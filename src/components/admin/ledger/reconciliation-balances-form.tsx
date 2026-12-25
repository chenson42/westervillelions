"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  formatBankDollars,
  parseBalanceInput,
  type ReconErrorBody,
  type SaveBalancesBody,
} from "@/lib/reconciliation";
import { monthNameLabel } from "./reconciliation-bank-status";

export const BALANCE_INPUT_ERROR = "Enter a number like 1234.56, or leave it blank.";

type Stored = { openingBalanceCents: number | null; closingBalanceCents: number | null };

/** A stored balance as field text; blank stays blank, never "0.00". */
export function centsToInput(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

/**
 * The PATCH body for the fields the user edited (null = untouched) and that
 * differ from what is stored. A cleared field sends null; "0" sends 0.
 */
export function changedBalances(
  stored: Stored,
  edited: { opening: string | null; closing: string | null },
): { ok: true; patch: SaveBalancesBody } | { ok: false } {
  const patch: SaveBalancesBody = {};
  const fields = [
    ["openingBalanceCents", edited.opening],
    ["closingBalanceCents", edited.closing],
  ] as const;
  for (const [key, raw] of fields) {
    if (raw === null) continue;
    const parsed = parseBalanceInput(raw);
    if (!parsed.ok) return { ok: false };
    if (parsed.cents !== stored[key]) patch[key] = parsed.cents;
  }
  return { ok: true, patch };
}

interface ReconciliationBalancesFormProps extends Stored {
  sessionId: string;
  /** The prior month's closing balance, when it is entered. */
  suggestion: { cents: number; priorPeriodStart: string } | null;
  isOpen: boolean;
  canRecord: boolean;
  /** A reopened month and a viewer who cannot manage the Ledger. */
  locked: boolean;
}

/**
 * The prior-month notice (any viewer) and the statement-balances form (open
 * session, can record). Balances may stay blank until the statement arrives.
 */
export default function ReconciliationBalancesForm({
  sessionId,
  openingBalanceCents,
  closingBalanceCents,
  suggestion,
  isOpen,
  canRecord,
  locked,
}: ReconciliationBalancesFormProps) {
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showNotice = suggestion !== null && suggestion.cents !== openingBalanceCents;
  const showForm = isOpen && canRecord;
  if (!showNotice && !showForm) return null;

  async function save(patch: SaveBalancesBody): Promise<boolean> {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/ledger/reconciliation/sessions/${sessionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as Partial<ReconErrorBody>;
        const message = data.error || "Could not save the balances. Try again.";
        setError(message);
        toast.error(message);
        router.refresh();
        return false;
      }
      toast.success("Balances saved.");
      router.refresh();
      return true;
    } catch {
      setError("Could not save the balances. Try again.");
      toast.error("Could not save the balances. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const result = changedBalances(
      { openingBalanceCents, closingBalanceCents },
      { opening, closing },
    );
    if (!result.ok) {
      setError(BALANCE_INPUT_ERROR);
      return;
    }
    if (Object.keys(result.patch).length === 0) {
      setError(null);
      toast.info("Nothing to save.");
      return;
    }
    await save(result.patch);
  }

  async function handleUseSuggestion() {
    if (!suggestion) return;
    // Drop any typed opening so the field shows the saved value.
    if (await save({ openingBalanceCents: suggestion.cents })) setOpening(null);
  }

  const inputClass =
    "block w-full min-h-[44px] rounded-lg border border-gray-300 py-2 px-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue disabled:bg-gray-50 disabled:text-gray-500";

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden p-6 space-y-4">
      {showNotice && (
        <div
          role="note"
          className="flex flex-col gap-2 rounded-lg border border-lions-gold bg-amber-50 p-3 text-sm text-gray-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            {openingBalanceCents === null
              ? `${monthNameLabel(suggestion.priorPeriodStart)} closed at ${formatBankDollars(suggestion.cents)}.`
              : `Opening ${formatBankDollars(openingBalanceCents)} does not match ${monthNameLabel(suggestion.priorPeriodStart)}'s closing ${formatBankDollars(suggestion.cents)}.`}
          </p>
          {showForm && !locked && (
            <button
              type="button"
              onClick={handleUseSuggestion}
              disabled={saving}
              className="shrink-0 min-h-[44px] border-2 border-lions-blue text-lions-blue px-4 py-2 rounded-lg text-sm font-semibold hover:bg-lions-blue/5 transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue"
            >
              Use {formatBankDollars(suggestion.cents)}
            </button>
          )}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} noValidate className="space-y-3">
          <h2 className="text-lg font-semibold text-gray-900">Statement balances</h2>
          {locked && (
            <p className="text-sm text-gray-600">
              Only a ledger manager can change balances on a month that was reopened.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rb-opening" className="block text-sm font-medium text-gray-700 mb-1">
                Opening balance ($)
              </label>
              <input
                id="rb-opening"
                type="text"
                value={opening ?? centsToInput(openingBalanceCents)}
                onChange={(e) => setOpening(e.target.value)}
                disabled={locked}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="rb-closing" className="block text-sm font-medium text-gray-700 mb-1">
                Closing balance ($)
              </label>
              <input
                id="rb-closing"
                type="text"
                value={closing ?? centsToInput(closingBalanceCents)}
                onChange={(e) => setClosing(e.target.value)}
                disabled={locked}
                aria-describedby="rb-closing-hint"
                className={inputClass}
              />
              <p id="rb-closing-hint" className="mt-1 text-xs text-gray-500">
                Enter when the statement arrives.
              </p>
            </div>
          </div>
          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={locked || saving}
            className="min-h-[44px] bg-lions-blue text-white px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue-dark transition disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-lions-blue"
          >
            {saving ? "Saving…" : "Save balances"}
          </button>
        </form>
      )}
    </div>
  );
}
