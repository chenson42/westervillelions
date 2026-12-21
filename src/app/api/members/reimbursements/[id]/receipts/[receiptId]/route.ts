/**
 * GET /api/members/reimbursements/[id]/receipts/[receiptId]
 *
 * Server-side receipt proxy for ONE receipt of the submitting member's request.
 * Ownership and "this receipt belongs to this request" are ONE query
 * (resolveReceiptForMember), so "not yours", "no such request", "no such
 * receipt", "another request's receipt" and a malformed id are the identical
 * 404. The storage key never reaches the browser (DECISION-020).
 *
 * Gate: linked member + ownership.
 *
 * Responses: 200 bytes | 401 | 403 | 404 "Not found" | 404 "Receipt file not found"
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveReceiptForMember } from "@/lib/ledger-reimbursement-receipts";
import { getReceiptStorage, receiptResponse } from "@/lib/receipt-storage";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; receiptId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json({ error: "Member account required" }, { status: 403 });
    }

    const { id, receiptId } = await params;
    const receipt = await resolveReceiptForMember(db, {
      reimbursementId: id,
      receiptId,
      memberId: session.user.memberId,
    });
    if (!receipt) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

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
