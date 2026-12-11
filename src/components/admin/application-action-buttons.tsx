"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { ApplicationAction } from "@/lib/membership-applications";

type ApproveAction = Exclude<ApplicationAction, "reject">;

const APPROVE_COPY: Record<ApproveAction, { title: string; confirmLabel: string; body: string }> = {
  approve: {
    title: "Approve as a full member?",
    confirmLabel: "Approve as member",
    body:
      "This creates an active member record, emails them a portal login, adds them to the club email list, and makes them liable for dues. It can't be undone from this page.",
  },
  approve_prospective: {
    title: "Approve as a prospective member?",
    confirmLabel: "Approve as prospective",
    body:
      "This creates a prospective member record and adds them to the club email list. They get no portal login and no dues until you make them active on the Members page. It can't be undone from this page.",
  },
};

export default function ApplicationActionButtons({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  // Covers the whole request, not just the refresh, so a second click can't
  // send a second decision while the first is in flight.
  const [busy, setBusy] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [adminNotes, setAdminNotes] = useState("");
  const [confirming, setConfirming] = useState<ApproveAction | null>(null);

  const disabled = busy || isRefreshing;

  async function handleAction(action: ApplicationAction) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/membership-applications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, adminNotes: adminNotes || undefined }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Action failed");
        if (res.status === 409) startTransition(() => router.refresh());
        return;
      }

      if (action === "approve") {
        toast.success("Approved as a member. Member record created and login emailed.");
      } else if (action === "approve_prospective") {
        toast.success("Approved as prospective. Added to the club email list.");
      } else {
        toast.success("Application rejected.");
      }
      startTransition(() => router.refresh());
    } catch {
      toast.error("Action failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const copy = confirming ? APPROVE_COPY[confirming] : null;

  return (
    <div className="space-y-3">
      {showRejectForm ? (
        <div className="space-y-2">
          <textarea
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            placeholder="Notes (optional)"
            rows={3}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-red-400 focus:border-transparent"
          />
          <div className="flex gap-2">
            <button
              onClick={() => handleAction("reject")}
              disabled={disabled}
              className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 transition disabled:opacity-60"
            >
              {disabled ? "Rejecting..." : "Confirm Reject"}
            </button>
            <button
              onClick={() => setShowRejectForm(false)}
              disabled={disabled}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 hover:bg-gray-50 transition disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row md:flex-col">
          <button
            onClick={() => setConfirming("approve")}
            disabled={disabled}
            className="flex-1 bg-green-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-green-700 transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue"
          >
            {disabled ? "Working..." : "Approve"}
          </button>
          <button
            onClick={() => setConfirming("approve_prospective")}
            disabled={disabled}
            title="Adds them to the club email list without portal login or dues billing until inducted."
            className="flex-1 border-2 border-lions-blue text-lions-blue px-4 py-2 rounded-lg text-sm font-medium hover:bg-lions-blue/5 transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue"
          >
            {disabled ? "Working..." : "Approve as Prospective"}
          </button>
          <button
            onClick={() => setShowRejectForm(true)}
            disabled={disabled}
            className="flex-1 bg-red-50 text-red-700 border border-red-200 px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-100 transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue"
          >
            Reject
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={copy?.title ?? ""}
        description={
          <>
            <p className="font-medium text-gray-900">{name}</p>
            <p className="mt-2">{copy?.body}</p>
          </>
        }
        confirmLabel={copy?.confirmLabel}
        confirmDisabled={disabled}
        onConfirm={() => {
          const action = confirming;
          setConfirming(null);
          if (action) void handleAction(action);
        }}
      />
    </div>
  );
}
