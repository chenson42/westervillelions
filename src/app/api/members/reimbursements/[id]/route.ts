/**
 * GET /api/members/reimbursements/[id]
 *
 * Returns the signed-in member's own reimbursement detail.
 * Returns 404 (not 403) for IDs belonging to other members — prevents existence leaking.
 *
 * Gate: ownership (submittedByMemberId = session.user.memberId)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * PATCH /api/members/reimbursements/[id]
 *
 * Edit a submitted-status reimbursement. Locked once the treasurer pays or rejects it.
 *
 * Gate: ownership + status='submitted'
 *
 * Body (PatchReimbursementRequest, all fields optional):
 * {
 *   amountCents?: number;
 *   description?: string;
 *   beneficiaryCause?: string | null;
 *   receiptStorageKeys?: string[];  // REPLACES the whole set (1 to 20); the legacy single
 *                                   // receiptStorageKey is accepted for one release as a one-element list
 * }
 * A PATCH carrying receipt keys runs in one transaction that locks the request row first
 * (so it serialises against pay), replaces the set, applies the other fields and bumps
 * updated_at; every key must exist in storage. A PATCH without keys is the plain
 * status-conditioned UPDATE. A PATCH that would leave zero receipts is 400.
 *
 * Response 200: { id }
 * Response 404: not found / not owned
 * Response 409: already processed (status no longer 'submitted'); the write is
 *   status-conditioned so it cannot race a pay (DECISION-106)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * DELETE /api/members/reimbursements/[id]
 *
 * Withdraws (hard-deletes) a submitted-status reimbursement.
 * Receipt rows cascade with the request; receipt bytes are NOT deleted (accepted orphans, B-230).
 *
 * Gate: ownership + status='submitted'
 *
 * Response 200: { deleted: 1 }
 * Response 404: not found / not owned
 * Response 409: already processed
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ledgerReimbursements } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getReimbursement } from "@/lib/ledger-queries";
import { getReceiptStorage } from "@/lib/receipt-storage";
import { parseReceiptKeysInput } from "@/lib/reimbursement-receipt-input";
import {
  listReceiptsForRequest,
  replaceReimbursementReceipts,
} from "@/lib/ledger-reimbursement-receipts";

const AMOUNT_MAX = 1_000_000;
const DESC_MAX_LEN = 1000;
const CAUSE_MAX_LEN = 200;

// ---------------------------------------------------------------------------
// Ownership helper
// ---------------------------------------------------------------------------

async function getOwnedReimbursement(id: string, memberId: string) {
  const reimb = await getReimbursement(id);
  // Return null (→ 404) if not found OR belongs to another member
  if (!reimb || reimb.submittedByMemberId !== memberId) return null;
  return reimb;
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json({ error: "Member account required" }, { status: 403 });
    }

    const { id } = await params;
    const reimb = await getOwnedReimbursement(id, session.user.memberId);
    if (!reimb) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // The row type carries no storage key; receipts are id/name/order/availability only.
    const receipts = await listReceiptsForRequest(db, id);
    return NextResponse.json({
      reimbursement: { ...reimb, receipts, receiptCount: receipts.length },
    });
  } catch (error) {
    console.error("Error fetching member reimbursement:", error);
    return NextResponse.json({ error: "Failed to fetch reimbursement" }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// PATCH
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json({ error: "Member account required" }, { status: 403 });
    }

    const { id } = await params;
    const reimb = await getOwnedReimbursement(id, session.user.memberId);
    if (!reimb) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (reimb.status !== "submitted") {
      return NextResponse.json(
        { error: "This request was already processed and can no longer be changed" },
        { status: 409 },
      );
    }

    const body = await request.json();
    type UpdatePayload = Partial<{
      amountCents: number;
      description: string;
      beneficiaryCause: string | null;
      updatedAt: Date;
    }>;
    const update: UpdatePayload = { updatedAt: new Date() };

    if (body.amountCents !== undefined) {
      const { amountCents } = body;
      if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0) {
        return NextResponse.json({ error: "amountCents must be a positive integer" }, { status: 400 });
      }
      if (amountCents > AMOUNT_MAX) {
        return NextResponse.json({ error: `amountCents must not exceed ${AMOUNT_MAX}` }, { status: 400 });
      }
      update.amountCents = amountCents;
    }

    if (body.description !== undefined) {
      if (!body.description || typeof body.description !== "string" || !body.description.trim()) {
        return NextResponse.json({ error: "description cannot be empty" }, { status: 400 });
      }
      update.description = body.description.trim().slice(0, DESC_MAX_LEN);
    }

    const parsedKeys = parseReceiptKeysInput(body, { required: false });
    if (!parsedKeys.ok) {
      return NextResponse.json({ error: parsedKeys.error }, { status: 400 });
    }
    const keys = parsedKeys.keys;
    if (keys) {
      // Typo / never-uploaded guard (not a security boundary). Old bytes are never
      // deleted: orphans are accepted (B-230).
      const present = await getReceiptStorage().existingKeys(keys);
      if (keys.some((k) => !present.has(k))) {
        return NextResponse.json(
          { error: "One of your receipts did not finish uploading. Remove it and attach the file again." },
          { status: 400 },
        );
      }
    }

    if (body.beneficiaryCause !== undefined) {
      const raw = body.beneficiaryCause;
      update.beneficiaryCause =
        raw === null ? null : typeof raw === "string" ? raw.trim().slice(0, CAUSE_MAX_LEN) || null : null;
    }

    if (keys) {
      // Receipt-set replace (D7): lock the request row, replace the set and apply
      // the other fields in one transaction; bumps updated_at.
      const { updatedAt: _u, ...parentSet } = update;
      const result = await replaceReimbursementReceipts(db, { id, keys, parentSet });
      if (!result.ok) {
        if (result.reason === "not_found") {
          return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
        return NextResponse.json(
          { error: "This request was already processed and can no longer be changed" },
          { status: 409 },
        );
      }
      return NextResponse.json({ id });
    }

    // Status-conditioned: a member edit that interleaves with a pay must not
    // rewrite the amount on a row that is already paid (DECISION-106).
    const updated = await db
      .update(ledgerReimbursements)
      .set(update)
      .where(
        and(eq(ledgerReimbursements.id, id), eq(ledgerReimbursements.status, "submitted")),
      )
      .returning({ id: ledgerReimbursements.id });

    if (updated.length === 0) {
      return NextResponse.json(
        { error: "This request was already processed and can no longer be changed" },
        { status: 409 },
      );
    }

    return NextResponse.json({ id });
  } catch (error) {
    console.error("Error updating member reimbursement:", error);
    return NextResponse.json({ error: "Failed to update reimbursement" }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// DELETE (withdraw)
// ---------------------------------------------------------------------------

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json({ error: "Member account required" }, { status: 403 });
    }

    const { id } = await params;
    const reimb = await getOwnedReimbursement(id, session.user.memberId);
    if (!reimb) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (reimb.status !== "submitted") {
      return NextResponse.json(
        { error: "This request was already processed and can no longer be withdrawn" },
        { status: 409 },
      );
    }

    // Atomically delete — WHERE status='submitted' guards against a concurrent pay or reject
    const deleted = await db
      .delete(ledgerReimbursements)
      .where(
        and(
          eq(ledgerReimbursements.id, id),
          eq(ledgerReimbursements.status, "submitted"),
        ),
      )
      .returning({ id: ledgerReimbursements.id });

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: "This request was already processed and can no longer be withdrawn" },
        { status: 409 },
      );
    }

    // Note: receipt rows cascade; receipt bytes are NOT deleted (accepted orphans, B-230).
    return NextResponse.json({ deleted: 1 });
  } catch (error) {
    console.error("Error withdrawing member reimbursement:", error);
    return NextResponse.json({ error: "Failed to withdraw reimbursement" }, { status: 500 });
  }
}
