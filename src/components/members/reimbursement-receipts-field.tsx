"use client";

import { useEffect, useReducer, useRef } from "react";
import {
  isAbortError,
  prepareReceiptFile,
  ReceiptPrepareError,
  uploadReceipt,
} from "@/lib/receipt-upload-client";
import { MAX_RECEIPTS_PER_REQUEST } from "@/lib/reimbursement-receipts";
import {
  EMPTY_QUEUE,
  OVERFLOW_MESSAGE,
  formatFileSize,
  nextToUpload,
  queueReducer,
  readyKeysInOrder,
  statusText,
  submitState,
  type QueueEntry,
} from "./reimbursement-receipt-queue-logic";

export const MEMBER_RECEIPT_UPLOAD_URL = "/api/members/reimbursements/upload";

export interface ReceiptsFieldState {
  keys: string[];
  canSubmit: boolean;
  blockingMessage: string | null;
  count: number;
}

interface ReimbursementReceiptsFieldProps {
  disabled?: boolean;
  onChange: (state: ReceiptsFieldState) => void;
  /** Bump to empty the queue (after a successful submit). */
  resetSignal: number;
}

let counter = 0;
function newLocalId(): string {
  counter += 1;
  return `receipt-${Date.now()}-${counter}`;
}

/**
 * Multi-file receipt attach list. Each file is shrunk or converted in the
 * browser and uploaded as soon as it is picked, one at a time. The parent form
 * only ever receives opaque keys (DECISION-020). Removing a file here deletes
 * nothing on the server; an unsubmitted upload is an accepted orphan (B-230).
 */
export default function ReimbursementReceiptsField({
  disabled,
  onChange,
  resetSignal,
}: ReimbursementReceiptsFieldProps) {
  const [state, dispatch] = useReducer(queueReducer, EMPTY_QUEUE);
  const inputRef = useRef<HTMLInputElement>(null);
  const files = useRef(new Map<string, File>());
  const controllers = useRef(new Map<string, AbortController>());
  const removed = useRef(new Set<string>());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Report to the parent whenever the queue changes.
  useEffect(() => {
    const { canSubmit, reason } = submitState(state);
    onChangeRef.current({
      keys: readyKeysInOrder(state),
      canSubmit,
      blockingMessage: reason,
      count: state.entries.length,
    });
  }, [state]);

  // Sequential worker: one file at a time.
  useEffect(() => {
    const next = nextToUpload(state);
    if (!next) return;
    const file = files.current.get(next.localId);
    if (!file) {
      dispatch({ type: "remove", localId: next.localId });
      return;
    }
    const controller = new AbortController();
    controllers.current.set(next.localId, controller);
    dispatch({ type: "start", localId: next.localId });

    (async () => {
      try {
        const prepared = await prepareReceiptFile(file);
        if (controller.signal.aborted) return;
        dispatch({ type: "uploading", localId: next.localId });
        const { key } = await uploadReceipt(
          MEMBER_RECEIPT_UPLOAD_URL,
          prepared.blob,
          prepared.displayName,
          controller.signal,
        );
        if (controller.signal.aborted || removed.current.has(next.localId)) return;
        dispatch({ type: "uploaded", localId: next.localId, key });
      } catch (err) {
        if (isAbortError(err) || controller.signal.aborted) return;
        dispatch({
          type: "failed",
          localId: next.localId,
          message:
            err instanceof Error
              ? err.message
              : "Could not upload this receipt. Try again.",
          // A HEIC that cannot be converted will not work on a second try.
          retryable: !(err instanceof ReceiptPrepareError),
        });
      } finally {
        controllers.current.delete(next.localId);
      }
    })();
  }, [state]);

  // Parent asked for a fresh form.
  const lastReset = useRef(resetSignal);
  useEffect(() => {
    if (lastReset.current === resetSignal) return;
    lastReset.current = resetSignal;
    controllers.current.forEach((c) => c.abort());
    files.current.clear();
    dispatch({ type: "reset" });
  }, [resetSignal]);

  // Abort anything in flight if the form goes away.
  useEffect(() => {
    const live = controllers.current;
    return () => live.forEach((c) => c.abort());
  }, []);

  function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    const adds = picked.map((f) => {
      const localId = newLocalId();
      files.current.set(localId, f);
      return { localId, name: f.name || "receipt", size: f.size };
    });
    dispatch({ type: "add", files: adds });
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleRemove(entry: QueueEntry) {
    removed.current.add(entry.localId);
    controllers.current.get(entry.localId)?.abort();
    files.current.delete(entry.localId);
    dispatch({ type: "remove", localId: entry.localId });
  }

  const full = state.entries.length >= MAX_RECEIPTS_PER_REQUEST;

  return (
    <div>
      <label htmlFor="reimb-receipts" className="block text-sm font-medium text-gray-700 mb-1">
        Receipts{" "}
        <span className="text-gray-400 font-normal text-xs">
          (required, up to {MAX_RECEIPTS_PER_REQUEST})
        </span>
      </label>
      <input
        id="reimb-receipts"
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.jpg,.jpeg,.png,.heic,.heif"
        onChange={handlePick}
        disabled={disabled || full}
        aria-describedby="reimb-receipts-hint"
        className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-lions-blue file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-lions-blue-dark file:transition disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-lions-blue rounded-lg"
      />
      <p id="reimb-receipts-hint" className="mt-1 text-xs text-gray-400">
        PDF, JPEG, PNG or HEIC. Photos are shrunk automatically; a PDF must be under 4 MB. You can
        choose several at once or add another one later.
      </p>

      {state.overflow > 0 && (
        <p className="mt-2 text-xs text-red-600" role="alert">
          {OVERFLOW_MESSAGE}
        </p>
      )}

      <div aria-live="polite" className="mt-3">
        {state.entries.length === 0 ? (
          <div className="bg-gray-50 rounded-2xl p-4 text-center text-sm text-gray-500">
            No receipts attached yet.
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-gray-500 mb-2">
              {state.entries.length} of {MAX_RECEIPTS_PER_REQUEST} receipts
            </p>
            <ul className="space-y-2">
              {state.entries.map((entry) => (
                <li
                  key={entry.localId}
                  className="rounded-2xl border border-gray-200 bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{entry.name}</p>
                      <p className="text-xs text-gray-500">
                        {formatFileSize(entry.size)} &middot;{" "}
                        <span
                          className={
                            entry.status === "ready"
                              ? "font-semibold text-green-700"
                              : entry.status === "error"
                                ? "font-semibold text-red-600"
                                : ""
                          }
                        >
                          {statusText(entry.status)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {entry.status === "error" && entry.retryable && (
                        <button
                          type="button"
                          onClick={() => dispatch({ type: "retry", localId: entry.localId })}
                          className="min-h-[44px] min-w-[44px] rounded-lg border-2 border-lions-blue px-3 text-sm font-semibold text-lions-blue hover:bg-lions-blue/5 transition focus:outline-none focus:ring-2 focus:ring-lions-blue"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemove(entry)}
                        disabled={disabled}
                        aria-label={`Remove ${entry.name}`}
                        className="min-h-[44px] min-w-[44px] rounded-lg px-3 text-sm font-medium text-gray-600 hover:text-red-600 hover:bg-red-50 transition focus:outline-none focus:ring-2 focus:ring-lions-blue disabled:opacity-60"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  {entry.status === "error" && entry.error && (
                    <p className="mt-1 text-xs text-red-600" role="alert">
                      {entry.error}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
