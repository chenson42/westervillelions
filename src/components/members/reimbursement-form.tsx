"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { SubmitReimbursementRequest } from "@/lib/reimbursement-receipts";
import ReimbursementReceiptsField, {
  type ReceiptsFieldState,
} from "./reimbursement-receipts-field";

// ------------------------------------------------------------------
// ReimbursementSubmitForm
// ------------------------------------------------------------------

const NO_RECEIPTS: ReceiptsFieldState = {
  keys: [],
  canSubmit: false,
  blockingMessage: "Attach at least one receipt.",
  count: 0,
};

/**
 * Reimbursement request form. Receipts upload as they are picked (inside
 * ReimbursementReceiptsField, one at a time) and the form submits one JSON POST
 * carrying the total and the list of opaque storage keys. The browser never
 * receives a blob URL, only keys (DECISION-020, DECISION-132).
 *
 * A failed submit keeps every uploaded key, so a retry never re-uploads.
 *
 * No fund picker: the treasurer assigns the fund at pay time (R-3).
 */
export function ReimbursementSubmitForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter();

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [cause, setCause] = useState("");
  const [receipts, setReceipts] = useState<ReceiptsFieldState>(NO_RECEIPTS);
  const [resetSignal, setResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Client-side validation
    const amountNum = parseFloat(amount.replace(/[$,]/g, "").trim());
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("Amount must be greater than $0.");
      return;
    }
    if (amountNum > 10_000) {
      toast.error("Reimbursement amount cannot exceed $10,000.");
      return;
    }
    const amountCents = Math.round(amountNum * 100);

    if (!description.trim()) {
      toast.error("Please describe what you are requesting reimbursement for.");
      return;
    }
    if (description.trim().length > 1000) {
      toast.error("Description must be 1000 characters or fewer.");
      return;
    }

    if (receipts.keys.length === 0) {
      toast.error("Attach at least one receipt.");
      return;
    }
    if (!receipts.canSubmit) {
      toast.error(receipts.blockingMessage ?? "Wait for your receipts to finish uploading.");
      return;
    }

    setSubmitting(true);
    try {
      const body: SubmitReimbursementRequest = {
        amountCents,
        description: description.trim(),
        beneficiaryCause: cause.trim() || undefined,
        receiptStorageKeys: receipts.keys,
      };
      const res = await fetch("/api/members/reimbursements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to submit reimbursement request.");
      }

      toast.success("Submitted. The treasurer will review it and you'll get an email when it's paid.");
      // Reset form
      setAmount("");
      setDescription("");
      setCause("");
      setResetSignal((n) => n + 1);
      router.refresh();
      onSuccess?.();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not submit request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const busy = submitting;

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Amount */}
      <div>
        <label htmlFor="reimb-amount" className="block text-sm font-medium text-gray-700 mb-1">
          Amount ($)
        </label>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm select-none">
            $
          </span>
          <input
            id="reimb-amount"
            type="number"
            min="0.01"
            max="10000"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            disabled={busy}
            className="block w-full rounded-lg border border-gray-300 py-2 pl-7 pr-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue disabled:opacity-60"
            placeholder="0.00"
          />
        </div>
        <p className="mt-1 text-xs text-gray-400">Maximum $10,000 per request.</p>
      </div>

      {/* Description */}
      <div>
        <label htmlFor="reimb-description" className="block text-sm font-medium text-gray-700 mb-1">
          What was this expense for?
        </label>
        <textarea
          id="reimb-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={1000}
          required
          disabled={busy}
          placeholder="Describe the expense and the purpose (e.g., supplies for the Rudolph Run event)"
          className="block w-full rounded-lg border border-gray-300 py-2 px-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue disabled:opacity-60 resize-none"
        />
        <p className="mt-1 text-xs text-gray-400">{description.length}/1000 characters</p>
      </div>

      {/* Beneficiary cause (optional) */}
      <div>
        <label htmlFor="reimb-cause" className="block text-sm font-medium text-gray-700 mb-1">
          Related cause or program{" "}
          <span className="text-gray-400 font-normal text-xs">(optional)</span>
        </label>
        <input
          id="reimb-cause"
          type="text"
          value={cause}
          onChange={(e) => setCause(e.target.value)}
          maxLength={200}
          disabled={busy}
          placeholder="e.g., Rudolph Run, Vision Care, Youth Scholarship"
          className="block w-full rounded-lg border border-gray-300 py-2 px-3 text-sm focus:border-lions-blue focus:outline-none focus:ring-1 focus:ring-lions-blue disabled:opacity-60"
        />
      </div>

      {/* Receipts */}
      <ReimbursementReceiptsField
        disabled={busy}
        onChange={setReceipts}
        resetSignal={resetSignal}
      />

      {/* Submit button */}
      <button
        type="submit"
        disabled={busy || !receipts.canSubmit}
        className="w-full bg-lions-blue text-white px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue-dark transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px]"
      >
        {submitting ? "Submitting request…" : "Submit Reimbursement Request"}
      </button>
      {!receipts.canSubmit && receipts.blockingMessage && (
        <p className="-mt-3 text-xs text-gray-500">{receipts.blockingMessage}</p>
      )}
    </form>
  );
}

// ------------------------------------------------------------------
// WithdrawButton — DELETEs a submitted reimbursement via ConfirmDialog
// ------------------------------------------------------------------

interface WithdrawButtonProps {
  reimbursementId: string;
  description: string;
}

export function WithdrawButton({ reimbursementId, description }: WithdrawButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleWithdraw() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/members/reimbursements/${reimbursementId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to withdraw request.");
      }
      toast.success("Reimbursement request withdrawn.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not withdraw request. Try again.");
    } finally {
      setDeleting(false);
      setOpen(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={deleting}
        className="text-sm font-medium text-gray-500 hover:text-red-600 transition focus:outline-none focus:ring-2 focus:ring-gray-300 rounded px-2 py-1 disabled:opacity-60"
      >
        Withdraw
      </button>

      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Withdraw reimbursement request?"
        description={`This will cancel your request for "${description.slice(0, 80)}${description.length > 80 ? "…" : ""}". You can submit a new request at any time.`}
        confirmLabel="Withdraw"
        destructive
        onConfirm={handleWithdraw}
      />
    </>
  );
}
