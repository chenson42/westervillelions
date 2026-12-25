"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type {
  ReconErrorBody,
  UploadResponse,
  WrongAccountBody,
  WrongAccountReason,
} from "@/lib/reconciliation";
import { monthDayLabel } from "./reconciliation-bank-status";

// Mirrors the upload route's cap exactly — this is a client-side UX nicety
// (fail fast before spending an upload round-trip), never the authoritative
// check. The route re-enforces 2MB server-side regardless.
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

const UPLOAD_FAILED = "Could not upload the file. Try again.";

/** What an upload did, in sentences. `periodLabel` is "March 2001". */
export function uploadResultText(r: UploadResponse, periodLabel: string): string {
  const parts: string[] = [];
  if (r.rowsInFile === 0 && r.pendingNotLoaded === 0) {
    parts.push("No transactions in this file.");
  } else if (r.added === 0) {
    parts.push(
      r.loadedThrough
        ? `No new rows. Loaded through ${monthDayLabel(r.loadedThrough)}.`
        : "No new rows.",
    );
  } else {
    parts.push(
      `${r.added} new row${r.added === 1 ? "" : "s"} added, ${r.alreadyLoaded} already loaded.`,
    );
  }
  if (r.markedNotInFile > 0) {
    parts.push(
      r.markedNotInFile === 1
        ? "1 row is marked Not in the latest download."
        : `${r.markedNotInFile} rows are marked Not in the latest download.`,
    );
  }
  if (r.pendingNotLoaded > 0) {
    parts.push(
      r.pendingNotLoaded === 1
        ? "1 pending row was not loaded. It loads once the bank posts it."
        : `${r.pendingNotLoaded} pending rows were not loaded. They load once the bank posts them.`,
    );
  }
  if (r.olderFile) {
    parts.push("This file ends before what is already loaded, so it does not count as the latest download.");
  }
  if (r.noneInPeriod) {
    parts.push(`None of the rows in this file are dated in ${periodLabel}.`);
  }
  return parts.join(" ");
}

export function wrongAccountDescription(
  reason: WrongAccountReason,
  accountName: string,
  last4: string | null,
): string {
  const account = last4 ? `${accountName} (…${last4})` : accountName;
  return reason === "account_digits"
    ? `The file name is for a different account than ${account}. Load it only if you are sure this is the right file.`
    : `None of the rows already loaded for these dates are in this file. It may be for a different account than ${account}. Load it only if you are sure this is the right file.`;
}

interface ReconciliationCsvUploadProps {
  sessionId: string;
  accountName: string;
  accountLast4: string | null;
  /** "March 2001" */
  periodLabel: string;
}

/**
 * Upload the latest bank download, as often as the user likes: only new rows
 * are added (DECISION-135). A file that looks like another account is held
 * until the user confirms, then the same File is re-posted.
 *
 * Surfaces the upload route's named header/parse errors verbatim.
 */
export default function ReconciliationCsvUpload({
  sessionId,
  accountName,
  accountLast4,
  periodLabel,
}: ReconciliationCsvUploadProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [held, setHeld] = useState<{ file: File; reason: WrongAccountReason } | null>(null);

  async function upload(file: File, confirmAccount: boolean) {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (confirmAccount) formData.append("confirmAccount", "true");

      const res = await fetch(
        `/api/admin/ledger/reconciliation/sessions/${sessionId}/upload`,
        { method: "POST", body: formData },
      );
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const body = data as Partial<ReconErrorBody>;
        if (body.code === "wrong_account_suspected") {
          setHeld({ file, reason: (data as WrongAccountBody).reason });
          return;
        }
        setError(body.error || UPLOAD_FAILED);
        if (body.code === "session_not_open") router.refresh();
        return;
      }

      const text = uploadResultText(data as UploadResponse, periodLabel);
      setResult(text);
      toast.success(text);
      router.refresh();
    } catch {
      setError(UPLOAD_FAILED);
    } finally {
      setUploading(false);
    }
  }

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    // Cleared at once, so the same file can be chosen again after a cancel or error.
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setError(null);
    setResult(null);

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError("File is too large (max 2MB).");
      return;
    }
    await upload(file, false);
  }

  const inputId = `csv-upload-${sessionId}`;

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-1">Upload latest activity</h2>
      <p className="text-sm text-gray-500 mb-4">
        In Chase, download this account&rsquo;s activity as a CSV and choose that file here.
        Upload as often as you like; only new rows are added.
      </p>
      <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
        Bank activity CSV file
      </label>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        onChange={handleChange}
        disabled={uploading}
        aria-describedby={`${inputId}-hint`}
        className="block w-full min-h-[44px] text-sm text-gray-700 file:mr-4 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-lions-blue file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-lions-blue-dark file:transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue rounded-lg"
      />
      <p id={`${inputId}-hint`} className="mt-1 text-xs text-gray-400">
        {uploading ? "Reading the file…" : "CSV export, up to 2MB."}
      </p>
      {result && (
        <p className="mt-2 text-sm text-gray-700" role="status">
          {result}
        </p>
      )}
      {error && (
        <p className="mt-2 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={held !== null}
        onOpenChange={(o) => !o && setHeld(null)}
        title="This file looks like a different account"
        description={
          held ? wrongAccountDescription(held.reason, accountName, accountLast4) : ""
        }
        confirmLabel="Load it anyway"
        destructive
        onConfirm={() => {
          if (held) void upload(held.file, true);
        }}
      />
    </div>
  );
}
