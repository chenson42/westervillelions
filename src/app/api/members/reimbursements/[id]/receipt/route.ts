/**
 * GET /api/members/reimbursements/[id]/receipt
 *
 * Server-side receipt proxy for the submitting member: the FIRST receipt of the
 * request (kept so old links, bookmarks and a single-receipt "View receipt" keep
 * working; a request with several receipts opens each through
 * /receipts/[receiptId]). Returns 404 (not 403) for IDs belonging to other
 * members, to prevent existence leaking.
 *
 * The underlying storage key is NEVER sent to the browser (DECISION-020).
 *
 * Gate: ownership (submittedByMemberId = session.user.memberId), enforced inside
 * the one resolver query.
 *
 * Responses:
 *   200  bytes streamed with Content-Type and Content-Disposition: inline
 *   401  not authenticated
 *   403  no member account linked
 *   404  "Not found" (not yours / no such request / malformed id / no receipt),
 *        or "Receipt file not found" (ownership passed, storage lost the file)
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveFirstReceipt } from "@/lib/ledger-reimbursement-receipts";
import { getReceiptStorage, receiptResponse } from "@/lib/receipt-storage";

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
    const receipt = await resolveFirstReceipt(db, {
      reimbursementId: id,
      memberId: session.user.memberId,
    });
    if (!receipt) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Read bytes from storage — never send the key to the browser
    const stored = await getReceiptStorage().read(receipt.key);
    if (!stored) {
      return NextResponse.json({ error: "Receipt file not found" }, { status: 404 });
    }

    return receiptResponse(stored);
  } catch (error) {
    console.error("Error streaming member receipt:", error);
    return NextResponse.json({ error: "Failed to retrieve receipt" }, { status: 500 });
  }
}
