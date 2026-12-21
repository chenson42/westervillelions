/**
 * Pure state for the member's receipt attach queue (DECISION-132).
 *
 * One entry per picked file, uploaded one at a time (concurrency 1) so ten
 * HEIC conversions never overlap on a phone. No React, no browser APIs: the
 * field component drives this reducer.
 */

import { MAX_RECEIPTS_PER_REQUEST } from "@/lib/reimbursement-receipts";
import { RECEIPT_MAX_FILE_BYTES } from "@/lib/receipt-upload-client";

export type QueueStatus = "queued" | "preparing" | "uploading" | "ready" | "error";

export interface QueueEntry {
  localId: string;
  name: string;
  size: number;
  status: QueueStatus;
  key?: string;
  error?: string;
  retryable: boolean;
}

export interface QueueState {
  entries: QueueEntry[];
  /** How many files the last `add` turned away because of the cap. */
  overflow: number;
}

export const EMPTY_QUEUE: QueueState = { entries: [], overflow: 0 };

export const TOO_BIG_MESSAGE = "That file is over 10 MB. Remove it and attach a smaller one.";
export const OVERFLOW_MESSAGE =
  "You can attach up to 20 receipts per request. Submit these, then start another request.";

export type QueueAction =
  | { type: "add"; files: { localId: string; name: string; size: number }[] }
  | { type: "start"; localId: string }
  | { type: "uploading"; localId: string }
  | { type: "uploaded"; localId: string; key: string }
  | { type: "failed"; localId: string; message: string; retryable: boolean }
  | { type: "retry"; localId: string }
  | { type: "remove"; localId: string }
  | { type: "reset" };

function patch(state: QueueState, localId: string, change: Partial<QueueEntry>): QueueState {
  return {
    ...state,
    entries: state.entries.map((e) => (e.localId === localId ? { ...e, ...change } : e)),
  };
}

export function queueReducer(state: QueueState, action: QueueAction): QueueState {
  switch (action.type) {
    case "add": {
      const room = Math.max(0, MAX_RECEIPTS_PER_REQUEST - state.entries.length);
      const accepted = action.files.slice(0, room);
      const added: QueueEntry[] = accepted.map((f) =>
        f.size > RECEIPT_MAX_FILE_BYTES
          ? {
              localId: f.localId,
              name: f.name,
              size: f.size,
              status: "error",
              error: TOO_BIG_MESSAGE,
              retryable: false,
            }
          : {
              localId: f.localId,
              name: f.name,
              size: f.size,
              status: "queued",
              retryable: true,
            },
      );
      return {
        entries: [...state.entries, ...added],
        overflow: action.files.length - accepted.length,
      };
    }
    case "start":
      return patch(state, action.localId, { status: "preparing", error: undefined });
    case "uploading":
      return patch(state, action.localId, { status: "uploading" });
    case "uploaded":
      return patch(state, action.localId, {
        status: "ready",
        key: action.key,
        error: undefined,
      });
    case "failed":
      return patch(state, action.localId, {
        status: "error",
        error: action.message,
        retryable: action.retryable,
      });
    case "retry": {
      const entry = state.entries.find((e) => e.localId === action.localId);
      if (!entry || entry.status !== "error" || !entry.retryable) return state;
      return patch(state, action.localId, { status: "queued", error: undefined });
    }
    case "remove":
      return { ...state, entries: state.entries.filter((e) => e.localId !== action.localId) };
    case "reset":
      return EMPTY_QUEUE;
  }
}

/** The next file to work on, only when nothing is already in flight. */
export function nextToUpload(state: QueueState): QueueEntry | null {
  const busy = state.entries.some((e) => e.status === "preparing" || e.status === "uploading");
  if (busy) return null;
  return state.entries.find((e) => e.status === "queued") ?? null;
}

/** Keys of ready entries in attach order (not completion order). */
export function readyKeysInOrder(state: QueueState): string[] {
  return state.entries.flatMap((e) => (e.status === "ready" && e.key ? [e.key] : []));
}

export function submitState(state: QueueState): { canSubmit: boolean; reason: string | null } {
  const ready = readyKeysInOrder(state).length;
  if (state.entries.some((e) => e.status === "error")) {
    return {
      canSubmit: false,
      reason: "Retry or remove the receipts that failed before you submit.",
    };
  }
  if (state.entries.some((e) => e.status !== "ready")) {
    return { canSubmit: false, reason: "Wait for your receipts to finish uploading." };
  }
  if (ready === 0) return { canSubmit: false, reason: "Attach at least one receipt." };
  return { canSubmit: true, reason: null };
}

export function statusText(status: QueueStatus): string {
  switch (status) {
    case "queued":
      return "Waiting";
    case "preparing":
      return "Preparing photo";
    case "uploading":
      return "Uploading";
    case "ready":
      return "Ready";
    case "error":
      return "Needs attention";
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
