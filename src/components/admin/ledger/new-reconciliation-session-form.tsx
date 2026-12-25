"use client";

import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import {
  defaultSessionPeriod,
  openingSuggestion,
  parseBalanceInput,
  type CreateSessionBody,
} from "@/lib/reconciliation";
import { easternDateString } from "@/lib/eastern-date";
import type { ReconciliationSessionListRow } from "@/lib/reconciliation-queries";
import { BALANCE_INPUT_ERROR, centsToInput } from "./reconciliation-balances-form";

export interface ReconciliationAccountOption {
  id: string;
  name: string;
  last4: string | null;
  entityId: string;
  entityName: string;
}

interface NewReconciliationSessionFormProps {
  /** Cash-type accounts (Petty Cash, T-20) are already filtered out by the
   *  caller — the server re-enforces this on POST regardless. */
  accounts: ReconciliationAccountOption[];
  /** Every session (unfiltered): proposes the period and opening balance. */
  sessions: ReconciliationSessionListRow[];
}

/**
 * "New session" trigger + dialog + form. Bundles button/dialog/form in one
 * file, mirroring this codebase's existing dialog-composition convention
 * (filing-form-dialog.tsx, fund-manage-dialog.tsx).
 *
 * Server-side validation (overlap 409, cash-account 400, balance/date shape)
 * is authoritative — this form's own checks are a UX nicety, not a trust
 * boundary. A non-blocking gapWarning from a successful create is surfaced as
 * a separate toast, never treated as an error.
 */
export default function NewReconciliationSessionForm({
  accounts,
  sessions,
}: NewReconciliationSessionFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bankAccountId, setBankAccountId] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  /** null until the user types: the field shows the prior month's closing. */
  const [typedOpening, setTypedOpening] = useState<string | null>(null);
  const [closingBalance, setClosingBalance] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [balanceError, setBalanceError] = useState(false);

  const accountSessions = sessions.filter((s) => s.bankAccountId === bankAccountId);
  const suggestion = periodStart ? openingSuggestion(accountSessions, periodStart) : null;
  const openingBalance = typedOpening ?? centsToInput(suggestion?.cents ?? null);

  function chooseAccount(id: string) {
    const latestEnd = sessions
      .filter((s) => s.bankAccountId === id)
      .reduce<string | null>(
        (max, s) => (max === null || s.statementPeriodEnd > max ? s.statementPeriodEnd : max),
        null,
      );
    const range = defaultSessionPeriod(latestEnd, easternDateString(new Date()));
    setBankAccountId(id);
    setPeriodStart(range.start);
    setPeriodEnd(range.end);
  }

  function handleOpenChange(val: boolean) {
    if (val) {
      chooseAccount(accounts[0]?.id ?? "");
      setTypedOpening(null);
      setClosingBalance("");
      setBalanceError(false);
    }
    setOpen(val);
  }

  const groupedByEntity = accounts.reduce<
    Record<string, { entityName: string; accounts: ReconciliationAccountOption[] }>
  >((acc, a) => {
    if (!acc[a.entityId]) acc[a.entityId] = { entityName: a.entityName, accounts: [] };
    acc[a.entityId].accounts.push(a);
    return acc;
  }, {});

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bankAccountId) {
      toast.error("Select a bank account.");
      return;
    }
    if (!periodStart || !periodEnd) {
      toast.error("Enter both a statement start and end date.");
      return;
    }
    if (periodStart > periodEnd) {
      toast.error("Statement start date must be on or before the end date.");
      return;
    }
    const opening = parseBalanceInput(openingBalance);
    const closing = parseBalanceInput(closingBalance);
    if (!opening.ok || !closing.ok) {
      setBalanceError(true);
      return;
    }
    setBalanceError(false);

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/ledger/reconciliation/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId,
          statementPeriodStart: periodStart,
          statementPeriodEnd: periodEnd,
          openingBalanceCents: opening.cents,
          closingBalanceCents: closing.cents,
        } satisfies CreateSessionBody),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // The server's overlap (409) and validation (400) messages are
        // already human-readable ("This period overlaps an existing
        // session (Jul 1–Jul 31, 2025)") — surfaced verbatim, dialog stays
        // open so the admin can adjust the dates.
        throw new Error(data.error || "Failed to create the reconciliation session.");
      }

      toast.success("Reconciliation session created.");
      if (data.gapWarning) {
        toast.warning(data.gapWarning);
      }
      setOpen(false);
      router.push(`/admin/ledger/reconciliation/${data.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not create the session. Try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (accounts.length === 0) {
    return null;
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="bg-lions-blue text-white px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue-dark transition focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px]"
        >
          New session
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg max-h-[90vh] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-xl overflow-y-auto data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Title className="text-lg font-semibold text-gray-900">
            New reconciliation session
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-gray-500">
            Pick the account and month. You can leave the balances blank and enter them when
            the statement arrives. You&rsquo;ll upload the bank activity on the next screen.
          </Dialog.Description>

          <form onSubmit={handleSubmit} className="space-y-4 mt-4">
            <div>
              <label htmlFor="nrs-account" className="block text-sm font-medium text-gray-700 mb-1">
                Bank account
              </label>
              <select
                id="nrs-account"
                value={bankAccountId}
                onChange={(e) => chooseAccount(e.target.value)}
                required
                className="block w-full rounded-lg border border-gray-300 py-2 pl-3 pr-8 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue"
              >
                {Object.values(groupedByEntity).map((group) => (
                  <optgroup key={group.entityName} label={group.entityName}>
                    {group.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.last4 ? ` (…${a.last4})` : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="nrs-start" className="block text-sm font-medium text-gray-700 mb-1">
                  Statement start
                </label>
                <input
                  id="nrs-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  required
                  className="block w-full rounded-lg border border-gray-300 py-2 pl-3 pr-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue"
                />
              </div>
              <div>
                <label htmlFor="nrs-end" className="block text-sm font-medium text-gray-700 mb-1">
                  Statement end
                </label>
                <input
                  id="nrs-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  required
                  className="block w-full rounded-lg border border-gray-300 py-2 pl-3 pr-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="nrs-opening" className="block text-sm font-medium text-gray-700 mb-1">
                  Opening balance ($)
                </label>
                <input
                  id="nrs-opening"
                  type="text"
                  value={openingBalance}
                  onChange={(e) => setTypedOpening(e.target.value)}
                  className="block w-full min-h-[44px] rounded-lg border border-gray-300 py-2 pl-3 pr-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue"
                />
              </div>
              <div>
                <label htmlFor="nrs-closing" className="block text-sm font-medium text-gray-700 mb-1">
                  Closing balance ($)
                </label>
                <input
                  id="nrs-closing"
                  type="text"
                  value={closingBalance}
                  onChange={(e) => setClosingBalance(e.target.value)}
                  aria-describedby="nrs-closing-hint"
                  className="block w-full min-h-[44px] rounded-lg border border-gray-300 py-2 pl-3 pr-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue"
                />
                <p id="nrs-closing-hint" className="mt-1 text-xs text-gray-500">
                  Enter when the statement arrives.
                </p>
              </div>
            </div>
            {balanceError && (
              <p className="text-sm text-red-600" role="alert">
                {BALANCE_INPUT_ERROR}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
              </Dialog.Close>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] bg-lions-blue text-white px-5 py-2 rounded-lg text-sm font-semibold hover:bg-lions-blue-dark transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue"
              >
                {submitting ? "Creating…" : "Create session"}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
