/**
 * Small pure vocabulary that survived the removal of the Approvals screen
 * (DECISION-130). The file name is historical; it is not renamed to avoid churn.
 *
 * Kept because live code still imports it:
 *   - BOARD_MINUTE_MAX_LEN (budget approvals; itemized sweeps carry no minute since DECISION-133);
 *   - classifyDecisionGroup() (void of a sweep batch);
 *   - displayDeciderName() (void of a batch, and the large-payment notice).
 *
 * NO database import, ever: client components import from here.
 */

/**
 * Longest board-minute reference any ledger write accepts. Defined here, once
 * (B-195): the budget-approvals route (and any other ledger write that takes a
 * minute) imports it, and a scan fails a second
 * `const BOARD_MINUTE_MAX_LEN` anywhere in non-test `src`.
 */
export const BOARD_MINUTE_MAX_LEN = 500;

// ---------------------------------------------------------------------------
// Decision groups (B-172 Increment 2a, ruling A5). A board decision targets a
// single row, a Transfer/Sweep pair (two legs sharing a transfer_group_id), or
// an itemized sweep batch (one expense leg plus N income copies that point at
// the leg through sweep_leg_txn_id). classifyDecisionGroup() is the ONE place
// that tells them apart, used by void of a sweep batch on the rows
// lockDecisionGroup() returned.
// ---------------------------------------------------------------------------

/** The columns the classifier reads; any row type carrying them is accepted. */
export interface DecisionGroupRow {
  id: string;
  flow: string;
  transferGroupId: string | null;
  sweptFromTxnId?: string | null;
  sweepLegTxnId?: string | null;
}

const present = (v: string | null | undefined): v is string => v !== null && v !== undefined;

/** Why a locked set is not one of the three legitimate shapes. */
export type DecisionGroupFaultReason = "count" | "shape" | "target_is_copy";

export type DecisionGroup<R extends DecisionGroupRow> =
  | { kind: "single"; target: R; rows: R[] }
  | { kind: "pair"; target: R; rows: R[] }
  | { kind: "sweep_batch"; target: R; leg: R; copies: R[]; rows: R[] }
  | { kind: "fault"; reason: DecisionGroupFaultReason };

/**
 * Pure classification of the rows locked for `targetId`. `rows` is the full set
 * lockDecisionGroup() returned. The target must be in `rows` (callers answer
 * 404 first); if it is not, the result is a `shape` fault.
 *
 * - target carries `sweepLegTxnId`: a copy -> fault `target_is_copy` (a batch is
 *   decided from its leg; a copy id is a caller mistake, not a pending state).
 * - target is the expense leg of N >= 1 copies: `sweep_batch`, provided the set
 *   is exactly the leg plus copies that all point at it, and the leg itself
 *   carries no pointer and is an expense.
 * - no copies, a transfer group: `pair` iff exactly two rows share the group
 *   and neither carries a sweep pointer. A leg with no copies is a one-row
 *   group, hence fault `count`.
 * - no copies, no group: `single` iff the set is exactly the target.
 */
export function classifyDecisionGroup<R extends DecisionGroupRow>(
  targetId: string,
  rows: readonly R[],
): DecisionGroup<R> {
  const target = rows.find((r) => r.id === targetId);
  if (!target) return { kind: "fault", reason: "shape" };
  if (present(target.sweepLegTxnId)) return { kind: "fault", reason: "target_is_copy" };

  const copies = rows.filter((r) => r.sweepLegTxnId === target.id);
  const all = [...rows];

  if (copies.length > 0) {
    if (target.flow !== "expense" || present(target.sweptFromTxnId)) {
      return { kind: "fault", reason: "shape" };
    }
    // Everything locked must be the leg or one of its copies.
    if (rows.length !== copies.length + 1) return { kind: "fault", reason: "shape" };
    if (copies.some((c) => c.flow !== "income" || !present(c.sweptFromTxnId))) {
      return { kind: "fault", reason: "shape" };
    }
    return { kind: "sweep_batch", target, leg: target, copies, rows: all };
  }

  // No copies: a sweep pointer anywhere in the set is a malformed row.
  if (rows.some((r) => present(r.sweptFromTxnId) || present(r.sweepLegTxnId))) {
    return { kind: "fault", reason: "shape" };
  }
  if (target.transferGroupId) {
    if (rows.length !== 2) return { kind: "fault", reason: "count" };
    if (rows.some((r) => r.transferGroupId !== target.transferGroupId)) {
      return { kind: "fault", reason: "shape" };
    }
    return { kind: "pair", target, rows: all };
  }
  if (rows.length !== 1) return { kind: "fault", reason: "count" };
  return { kind: "single", target, rows: all };
}

/**
 * A name safe to show to other approvers: trimmed, or null for empty/blank
 * input or anything containing "@" (an email address stored as a display name).
 */
export function displayDeciderName(name: string | null | undefined): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes("@")) return null;
  return trimmed;
}
