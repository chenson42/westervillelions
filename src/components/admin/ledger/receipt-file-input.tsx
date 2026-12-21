"use client";

import { useRef, useState } from "react";
import {
  RECEIPT_MAX_FILE_BYTES,
  ReceiptPrepareError,
  isAbortError,
  prepareReceiptFile,
  uploadReceipt,
} from "@/lib/receipt-upload-client";

interface ReceiptFileInputProps {
  /** Upload route for the picked file. Required so a consumer can never post to another surface's route by accident. */
  uploadUrl: string;
  /** Phone camera hint. Unset by default; the transaction form passes "environment". */
  capture?: "environment" | "user";
  /** Called once a file has been resized (if applicable) and uploaded successfully. */
  onUploaded: (result: { key: string; displayName: string }) => void;
  /** Optional "back out of replace mode" affordance — rendered as a small link below the input. */
  onCancel?: () => void;
  disabled?: boolean;
  /** Unique suffix so multiple instances (e.g., create dialog + edit dialog) don't collide on id. */
  idSuffix?: string;
}

// "preparing" covers native decode, the WASM chunk fetch/decode (HEIC only),
// and the post-WASM resize — none of that is network upload yet. "uploading"
// starts only once the fetch to the upload route actually begins.
type Status = "idle" | "preparing" | "uploading" | "error";

/**
 * File picker for attaching a receipt to an expense transaction.
 *
 * Uploads happen as soon as a file is selected — not deferred to the
 * transaction form's Save button — so the parent form always holds an
 * already-minted opaque storage key by the time it submits (mirrors the
 * reimbursement precedent's two-step upload-then-attach ordering, DECISION-020).
 *
 * If the upload fails, the error is shown inline here and the parent is never
 * notified — the transaction save is never blocked by a receipt-upload
 * failure (Phase 1 Flow A). The admin can retry, or save without a receipt
 * and attach one later via edit.
 *
 * Server-side magic-byte validation and the 10 MB cap in the upload route are
 * authoritative regardless of what happens here.
 */
export default function ReceiptFileInput({
  uploadUrl,
  capture,
  onUploaded,
  onCancel,
  disabled,
  idSuffix = "",
}: ReceiptFileInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;

    if (file.size > RECEIPT_MAX_FILE_BYTES) {
      setStatus("error");
      setError("File must be 10 MB or smaller.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setStatus("preparing");
    setError(null);

    try {
      let prepared;
      try {
        prepared = await prepareReceiptFile(file);
      } catch (prepErr) {
        setStatus("error");
        setError(
          prepErr instanceof ReceiptPrepareError
            ? prepErr.message
            : "Could not prepare the photo. Try a different file.",
        );
        return;
      }

      setStatus("uploading");
      const { key } = await uploadReceipt(uploadUrl, prepared.blob, prepared.displayName);
      setStatus("idle");
      onUploaded({ key, displayName: prepared.displayName });
    } catch (err) {
      if (isAbortError(err)) return;
      setStatus("error");
      setError(
        err instanceof Error
          ? err.message
          : "Could not upload the receipt. You can save the transaction without one and attach it later.",
      );
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const inputId = `receipt-file-input${idSuffix}`;
  const hintId = `${inputId}-hint`;

  return (
    <div>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.heic,.heif"
        capture={capture}
        onChange={handleChange}
        disabled={disabled || status === "preparing" || status === "uploading"}
        className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-lions-blue file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-lions-blue-dark file:transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue rounded-lg"
        aria-describedby={hintId}
      />
      <p id={hintId} className="mt-1 text-xs text-gray-400">
        {status === "preparing"
          ? "Preparing photo…"
          : status === "uploading"
          ? "Uploading receipt…"
          : "PDF, JPEG, PNG, or HEIC. Photos are shrunk automatically; a PDF must be under 4 MB."}
      </p>
      {status === "error" && error && (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="mt-2 text-xs font-medium text-gray-500 hover:text-gray-700 transition focus:outline-none focus:ring-2 focus:ring-gray-300 rounded px-1 py-0.5"
        >
          Cancel
        </button>
      )}
    </div>
  );
}
