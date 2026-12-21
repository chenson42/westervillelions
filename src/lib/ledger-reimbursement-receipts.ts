/**
 * The ONE reader/writer of a reimbursement request's receipts (DECISION-132).
 *
 * Server-only (imports the database). It is the only module, besides
 * `db/schema.ts`, that touches `ledger_reimbursement_receipts` or the
 * deprecated `ledger_reimbursements.receipt_storage_key` column (a source scan
 * holds that). Storage keys never leave it: list functions return `ReceiptRef`
 * (id, display name, order, availability) and the resolvers return a key only to
 * the byte-streaming proxy routes.
 *
 * One-release compatibility (R6 / D5, removed by B-229 together with the column):
 *   - reads: a request with ZERO receipt rows shows its legacy key as one
 *     synthetic receipt (`id: null`), so a row written by old code between the
 *     migration and the cutover is still visible;
 *   - writes: create and replace set the legacy column to the first key, so a
 *     code rollback still finds a receipt;
 *   - the fingerprint of a zero-row request is `legacy:<key>`.
 * Lock order for every receipt-set writer and for pay: the request row first,
 * then its children (R7).
 */

import { and, asc, eq, inArray } from "drizzle-orm";
import type { db } from "@/lib/db";
import { ledgerReimbursementReceipts, ledgerReimbursements } from "@/lib/db/schema";
import { getReceiptStorage } from "@/lib/receipt-storage";
import { receiptDisplayName, type ReceiptRef } from "@/lib/reimbursement-receipts";
import { isUuid } from "@/lib/utils";

/** `db` or a transaction handle, for reads. */
export type ReceiptReader = Pick<typeof db, "select">;
/** The transaction handle `db.transaction` passes. */
export type ReceiptTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Database = Pick<typeof db, "transaction">;

// ---------------------------------------------------------------------------
// Lists (no keys leave this module)
// ---------------------------------------------------------------------------

/**
 * Receipts of many requests in one rows query (plus one legacy select over only
 * the requests with zero rows, plus ONE `existingKeys()` call). Never N+1.
 * `existingKeys` failing leaves every ref `available` (fail-open: a storage
 * hiccup must never hide a receipt; the proxy still 404s with its own text).
 */
export async function listReceiptsForRequests(
  exec: ReceiptReader,
  ids: readonly string[],
): Promise<Map<string, ReceiptRef[]>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, ReceiptRef[]>();
  if (unique.length === 0) return out;

  const rows = await exec
    .select({
      reimbursementId: ledgerReimbursementReceipts.reimbursementId,
      id: ledgerReimbursementReceipts.id,
      storageKey: ledgerReimbursementReceipts.storageKey,
      sortOrder: ledgerReimbursementReceipts.sortOrder,
    })
    .from(ledgerReimbursementReceipts)
    .where(inArray(ledgerReimbursementReceipts.reimbursementId, unique))
    .orderBy(asc(ledgerReimbursementReceipts.sortOrder), asc(ledgerReimbursementReceipts.id));

  type Entry = { id: string | null; key: string; sortOrder: number };
  const byRequest = new Map<string, Entry[]>();
  for (const r of rows) {
    const list = byRequest.get(r.reimbursementId) ?? [];
    list.push({ id: r.id, key: r.storageKey, sortOrder: r.sortOrder });
    byRequest.set(r.reimbursementId, list);
  }

  // Synthetic fallback (one release): requests with no receipt rows.
  const missing = unique.filter((id) => !byRequest.has(id));
  if (missing.length > 0) {
    const legacy = await exec
      .select({ id: ledgerReimbursements.id, key: ledgerReimbursements.receiptStorageKey })
      .from(ledgerReimbursements)
      .where(inArray(ledgerReimbursements.id, missing));
    for (const l of legacy) {
      if (l.key) byRequest.set(l.id, [{ id: null, key: l.key, sortOrder: 0 }]);
    }
  }

  const allKeys = [...byRequest.values()].flat().map((e) => e.key);
  let existing: Set<string> | null = null;
  if (allKeys.length > 0) {
    try {
      existing = await getReceiptStorage().existingKeys(allKeys);
    } catch {
      existing = null; // fail-open
    }
  }

  for (const [reqId, entries] of byRequest) {
    out.set(
      reqId,
      entries.map((e) => ({
        id: e.id,
        displayName: receiptDisplayName(e.key),
        sortOrder: e.sortOrder,
        available: existing === null ? true : existing.has(e.key),
      })),
    );
  }
  return out;
}

export async function listReceiptsForRequest(
  exec: ReceiptReader,
  id: string,
): Promise<ReceiptRef[]> {
  return (await listReceiptsForRequests(exec, [id])).get(id) ?? [];
}

// ---------------------------------------------------------------------------
// Resolvers (return a key ONLY to the byte-streaming proxies)
// ---------------------------------------------------------------------------

/**
 * Ownership AND belonging in one query (R5). No row is the single 404 for
 * not yours, nonexistent request, nonexistent receipt, another request's receipt
 * and a malformed id. Ids are UUID-checked first: a non-UUID reaching a uuid
 * column is a 500, which would distinguish the cases.
 */
export async function resolveReceiptForMember(
  exec: ReceiptReader,
  p: { reimbursementId: string; receiptId: string; memberId: string },
): Promise<{ key: string } | null> {
  if (!isUuid(p.reimbursementId) || !isUuid(p.receiptId)) return null;
  const rows = await exec
    .select({ key: ledgerReimbursementReceipts.storageKey })
    .from(ledgerReimbursementReceipts)
    .innerJoin(
      ledgerReimbursements,
      eq(ledgerReimbursements.id, ledgerReimbursementReceipts.reimbursementId),
    )
    .where(
      and(
        eq(ledgerReimbursementReceipts.id, p.receiptId),
        eq(ledgerReimbursementReceipts.reimbursementId, p.reimbursementId),
        eq(ledgerReimbursements.submittedByMemberId, p.memberId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/** Same as the member resolver without the member predicate (belonging stays in the query). */
export async function resolveReceiptForAdmin(
  exec: ReceiptReader,
  p: { reimbursementId: string; receiptId: string },
): Promise<{ key: string } | null> {
  if (!isUuid(p.reimbursementId) || !isUuid(p.receiptId)) return null;
  const rows = await exec
    .select({ key: ledgerReimbursementReceipts.storageKey })
    .from(ledgerReimbursementReceipts)
    .where(
      and(
        eq(ledgerReimbursementReceipts.id, p.receiptId),
        eq(ledgerReimbursementReceipts.reimbursementId, p.reimbursementId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

/**
 * The first receipt of a request (lowest sort_order, then id), falling back to
 * the legacy column when the request has no rows. `memberId` applies the
 * ownership predicate. Serves both `/receipt` routes.
 */
export async function resolveFirstReceipt(
  exec: ReceiptReader,
  p: { reimbursementId: string; memberId?: string },
): Promise<{ key: string } | null> {
  if (!isUuid(p.reimbursementId)) return null;
  const owner = p.memberId
    ? [eq(ledgerReimbursements.submittedByMemberId, p.memberId)]
    : [];

  const first = await exec
    .select({ key: ledgerReimbursementReceipts.storageKey })
    .from(ledgerReimbursementReceipts)
    .innerJoin(
      ledgerReimbursements,
      eq(ledgerReimbursements.id, ledgerReimbursementReceipts.reimbursementId),
    )
    .where(and(eq(ledgerReimbursementReceipts.reimbursementId, p.reimbursementId), ...owner))
    .orderBy(asc(ledgerReimbursementReceipts.sortOrder), asc(ledgerReimbursementReceipts.id))
    .limit(1);
  if (first[0]) return first[0];

  const legacy = await exec
    .select({ key: ledgerReimbursements.receiptStorageKey })
    .from(ledgerReimbursements)
    .where(and(eq(ledgerReimbursements.id, p.reimbursementId), ...owner))
    .limit(1);
  const key = legacy[0]?.key;
  return key ? { key } : null;
}

// ---------------------------------------------------------------------------
// Fingerprint and lock (the pay-time pin, R7 / D1)
// ---------------------------------------------------------------------------

/**
 * The ordered receipt ids joined with ",": add, remove, replace and reorder all
 * change it. A zero-row request with a legacy key reads `legacy:<key>`. Reads
 * ids and keys only, never bytes.
 */
export async function getReceiptFingerprint(exec: ReceiptReader, id: string): Promise<string> {
  const rows = await exec
    .select({ id: ledgerReimbursementReceipts.id })
    .from(ledgerReimbursementReceipts)
    .where(eq(ledgerReimbursementReceipts.reimbursementId, id))
    .orderBy(asc(ledgerReimbursementReceipts.sortOrder), asc(ledgerReimbursementReceipts.id));
  if (rows.length > 0) return rows.map((r) => r.id).join(",");

  const legacy = await exec
    .select({ key: ledgerReimbursements.receiptStorageKey })
    .from(ledgerReimbursements)
    .where(eq(ledgerReimbursements.id, id))
    .limit(1);
  const key = legacy[0]?.key;
  return key ? `legacy:${key}` : "";
}

/**
 * `SELECT id, status ... FOR UPDATE`: the one home of the lock order (request
 * row first, then children) for every receipt-set writer and for pay.
 */
export async function lockReimbursementRow(
  tx: ReceiptTx,
  id: string,
): Promise<{ id: string; status: string } | null> {
  const rows = await tx
    .select({ id: ledgerReimbursements.id, status: ledgerReimbursements.status })
    .from(ledgerReimbursements)
    .where(eq(ledgerReimbursements.id, id))
    .for("update");
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------
// Writers
// ---------------------------------------------------------------------------

export interface NewReimbursementValues {
  submittedByMemberId: string;
  submittedByUserId: string;
  amountCents: number;
  description: string;
  beneficiaryCause: string | null;
}

/** Parent + children + legacy first key, one transaction. Emails stay outside. */
export async function createReimbursementWithReceipts(
  database: Database,
  values: NewReimbursementValues,
  keys: readonly string[],
): Promise<{ id: string }> {
  return database.transaction(async (tx) => {
    const [parent] = await tx
      .insert(ledgerReimbursements)
      .values({
        ...values,
        status: "submitted",
        receiptStorageKey: keys[0], // compat dual-write (B-229 removes)
      })
      .returning({ id: ledgerReimbursements.id });
    await tx.insert(ledgerReimbursementReceipts).values(
      keys.map((storageKey, sortOrder) => ({
        reimbursementId: parent.id,
        storageKey,
        sortOrder,
      })),
    );
    return { id: parent.id };
  });
}

export type ReplaceReceiptsResult =
  | { ok: true }
  | { ok: false; reason: "not_found" | "not_submitted" };

/**
 * Replace the whole receipt set (member PATCH). Locks the parent first, writes
 * nothing unless the request is still `submitted`, then delete + insert + parent
 * update (which bumps `updated_at` so the treasurer's `expectedUpdatedAt` check
 * catches the change early). Bytes are never deleted (orphans accepted, B-230).
 */
export async function replaceReimbursementReceipts(
  database: Database,
  p: {
    id: string;
    keys: readonly string[];
    parentSet: Partial<{
      amountCents: number;
      description: string;
      beneficiaryCause: string | null;
    }>;
  },
): Promise<ReplaceReceiptsResult> {
  return database.transaction(async (tx) => {
    const row = await lockReimbursementRow(tx, p.id);
    if (!row) return { ok: false, reason: "not_found" } as const;
    if (row.status !== "submitted") return { ok: false, reason: "not_submitted" } as const;

    await tx
      .delete(ledgerReimbursementReceipts)
      .where(eq(ledgerReimbursementReceipts.reimbursementId, p.id));
    await tx.insert(ledgerReimbursementReceipts).values(
      p.keys.map((storageKey, sortOrder) => ({
        reimbursementId: p.id,
        storageKey,
        sortOrder,
      })),
    );
    await tx
      .update(ledgerReimbursements)
      .set({
        ...p.parentSet,
        receiptStorageKey: p.keys[0], // compat dual-write (B-229 removes)
        updatedAt: new Date(),
      })
      .where(eq(ledgerReimbursements.id, p.id));
    return { ok: true } as const;
  });
}
