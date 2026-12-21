/**
 * Contract carrier for reimbursement receipts (DECISION-132).
 *
 * Client-safe: imports nothing from the database or receipt storage, so both
 * Server and Client Components may import it. It exports the request/response
 * types and the pure helpers the UI branches on; removing or widening a member
 * breaks `tsc` in every consumer. Storage keys never appear in any type here:
 * the browser sees `{ id, displayName, sortOrder, available }` only (DECISION-020).
 */

/** Most receipts one request may carry (design D13). */
export const MAX_RECEIPTS_PER_REQUEST = 20;

/**
 * One receipt of a request, as the browser sees it. `id` is null ONLY for the
 * synthetic one-release fallback built from the legacy column (it appears
 * alone and is served only by the `/receipt` route). `available` is false when
 * storage no longer holds the bytes ("File not found").
 */
export interface ReceiptRef {
  id: string | null;
  displayName: string;
  sortOrder: number;
  available: boolean;
}

/** A row plus its receipts, as the list and detail routes return it. */
export type WithReceipts<T> = T & { receipts: ReceiptRef[]; receiptCount: number };

export interface SubmitReimbursementRequest {
  amountCents: number;
  description: string;
  receiptStorageKeys: string[];
  beneficiaryCause?: string;
}

export interface SubmitReimbursementResponse {
  id: string;
  receiptCount: number;
}

export interface PatchReimbursementRequest {
  amountCents?: number;
  description?: string;
  beneficiaryCause?: string | null;
  receiptStorageKeys?: string[];
}

export type ReceiptCellKind = "none" | "single" | "multiple";

export function receiptCellKind(refs: readonly ReceiptRef[]): ReceiptCellKind {
  if (refs.length === 0) return "none";
  return refs.length === 1 ? "single" : "multiple";
}

/** Last segment of an opaque key (`receipts/<uuid>/<name>`), "receipt" if empty. */
export function receiptDisplayName(key: string): string {
  const last = key.split("/").pop() ?? "";
  return last.trim() === "" ? "receipt" : last;
}

/** "Receipt 2 of 10, lunch.jpg" (index is zero-based). */
export function receiptLabel(index: number, total: number, ref: Pick<ReceiptRef, "displayName">): string {
  return `Receipt ${index + 1} of ${total}, ${ref.displayName}`;
}

/** "1 receipt attached" / "10 receipts attached". */
export function receiptCountLabel(n: number): string {
  return n === 1 ? "1 receipt attached" : `${n} receipts attached`;
}

/** Plain-text line for emails: "Receipts: 3 attached". */
export function receiptsEmailLine(n: number): string {
  return `Receipts: ${n} attached`;
}

/**
 * Where to open a receipt. One ref (including the synthetic id-null one) uses
 * `/receipt`; several use `/receipts/<id>`. `base` is
 * `/api/members/reimbursements/<id>` or `/api/admin/ledger/reimbursements/<id>`.
 */
export function receiptHref(base: string, refs: readonly ReceiptRef[], index: number): string {
  if (refs.length === 1) return `${base}/receipt`;
  return `${base}/receipts/${refs[index].id}`;
}
