/**
 * The one lock helper for a decision group. Since DECISION-130 it serves void of
 * a sweep batch only (approve, reject and co-sign are gone). The board-decision
 * predicates were removed with their last consumers.
 *
 * No runtime `db` import (the executor type in lockDecisionGroup() is
 * `import type`): importable from anywhere server-side.
 */

import { asc, eq, or, sql } from "drizzle-orm";
import type { db } from "@/lib/db";
import { ledgerTransactions, type LedgerTransaction } from "@/lib/db/schema";

export type GroupLockMode = "update" | "share";

/** `db` or a transaction handle; a type-only import keeps this file db-free at runtime (T10). */
type LockExecutor = Pick<typeof db, "select">;

/**
 * Locks a decision target and everything that is decided with it in ONE
 * statement, `ORDER BY id` so two concurrent group operations cannot deadlock:
 *   - a Transfer/Sweep pair: the target and its partner (same transfer group);
 *   - an itemized sweep batch (B-172 Increment 2a): the leg and every copy that
 *     points at it through `sweep_leg_txn_id`;
 *   - anything else: just the target (the group subselect is NULL and
 *     `transfer_group_id = NULL` matches nothing).
 * Called with a COPY id it returns only that copy; classifyDecisionGroup()
 * then reports `target_is_copy`.
 *
 * "update" (void) conflicts with every other lock; "share" has no caller now
 * and is kept to avoid churn.
 */
export async function lockDecisionGroup(
  tx: LockExecutor,
  id: string,
  mode: GroupLockMode,
): Promise<LedgerTransaction[]> {
  const query = tx
    .select()
    .from(ledgerTransactions)
    .where(
      or(
        eq(ledgerTransactions.id, id),
        eq(
          ledgerTransactions.transferGroupId,
          sql`(select transfer_group_id from ledger_transactions where id = ${id})`,
        ),
        eq(ledgerTransactions.sweepLegTxnId, id),
      ),
    )
    .orderBy(asc(ledgerTransactions.id));
  return mode === "update" ? query.for("update") : query.for("share");
}
