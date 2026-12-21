/**
 * Request-side parser for a reimbursement's receipt keys (DECISION-132, D5/D8).
 *
 * Pure and server-side: it may import RECEIPT_KEY_REGEX (receipt-storage/index.ts
 * lazily requires the database adapter, so no Client Component may import this).
 * The single legacy `receiptStorageKey` field is accepted for ONE release as a
 * one-element list (a stale browser tab during deploy); B-229 removes that branch.
 */

import { RECEIPT_KEY_REGEX } from "@/lib/receipt-storage";
import { MAX_RECEIPTS_PER_REQUEST } from "@/lib/reimbursement-receipts";

export type ParsedReceiptKeys =
  | { ok: true; keys: string[] | null }
  | { ok: false; error: string };

const NONE = "Attach at least one receipt.";
const TOO_MANY = `You can attach up to ${MAX_RECEIPTS_PER_REQUEST} receipts per request. Submit these, then start another request.`;
const BAD_KEY = "A receipt reference is invalid. Remove it and attach the file again.";
const DUPLICATE = "The same receipt was attached twice. Remove one.";

export function parseReceiptKeysInput(
  body: unknown,
  opts: { required: boolean },
): ParsedReceiptKeys {
  const b = (body ?? {}) as Record<string, unknown>;

  if (b.receiptStorageKeys !== undefined) {
    const arr = b.receiptStorageKeys;
    if (!Array.isArray(arr)) {
      return { ok: false, error: "receiptStorageKeys must be a list" };
    }
    // Length first: an enormous array is rejected before any element is read.
    if (arr.length === 0) return { ok: false, error: NONE };
    if (arr.length > MAX_RECEIPTS_PER_REQUEST) return { ok: false, error: TOO_MANY };
    const seen = new Set<string>();
    for (const k of arr) {
      if (typeof k !== "string" || !RECEIPT_KEY_REGEX.test(k)) {
        return { ok: false, error: BAD_KEY };
      }
      if (seen.has(k)) return { ok: false, error: DUPLICATE };
      seen.add(k);
    }
    return { ok: true, keys: arr as string[] };
  }

  if (b.receiptStorageKey !== undefined) {
    const k = b.receiptStorageKey;
    if (typeof k !== "string") {
      return {
        ok: false,
        error: "receiptStorageKey must be a single key; use receiptStorageKeys for several",
      };
    }
    if (!RECEIPT_KEY_REGEX.test(k)) return { ok: false, error: BAD_KEY };
    return { ok: true, keys: [k] };
  }

  if (opts.required) return { ok: false, error: NONE };
  return { ok: true, keys: null };
}
