/**
 * GET /api/admin/ledger/reimbursements/[id]/receipts/[receiptId]
 *
 * Server-side proxy for ONE receipt of a reimbursement request (admins).
 * "This receipt belongs to this request" is part of the resolver query, so a
 * valid receipt id read through another request's path, an unknown id and a
 * malformed id are the identical 404. The storage key never reaches the browser
 * (DECISION-020).
 *
 * Gate: LEDGER_VIEW, checked BEFORE any row read (401, 403, then 404).
 *
 * Responses: 200 bytes | 401 | 403 | 404 "Receipt not found" | 404 "Receipt file not found"
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { resolveReceiptForAdmin } from "@/lib/ledger-reimbursement-receipts";
import { getReceiptStorage, receiptResponse } from "@/lib/receipt-storage";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; receiptId: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(session.user.id, FEATURES.LEDGER_VIEW))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id, receiptId } = await params;
    const receipt = await resolveReceiptForAdmin(db, { reimbursementId: id, receiptId });
    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    const stored = await getReceiptStorage().read(receipt.key);
    if (!stored) {
      return NextResponse.json({ error: "Receipt file not found" }, { status: 404 });
    }

    return receiptResponse(stored);
  } catch (error) {
    console.error("Error streaming admin receipt:", error);
    return NextResponse.json({ error: "Failed to retrieve receipt" }, { status: 500 });
  }
}
