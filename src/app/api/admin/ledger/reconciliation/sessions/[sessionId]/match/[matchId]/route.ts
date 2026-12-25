/**
 * DELETE /api/admin/ledger/reconciliation/sessions/[sessionId]/match/[matchId]
 *
 * "Unmatch." Removes a match row, returning the bank line and transaction to
 * unmatched state. Only reachable while the session is open — unmatching on a
 * closed session requires reopening first, since the transaction's
 * `reconciled` flag was already finalized by close and unmatching alone would
 * not revert it.
 *
 * Gate: LEDGER_RECORD
 *
 * Response 200: { deleted: true }
 * 404 — session or match not found (or a non-UUID id)
 * 409 — `session_not_open` | `try_again`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import { unmatch } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../../route-shared";

function matchNotFound() {
  return NextResponse.json({ error: "Match not found" }, { status: 404 });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string; matchId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(authSession.user.id, FEATURES.LEDGER_RECORD))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { sessionId, matchId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");
    if (!isUuid(matchId)) return matchNotFound();

    const result = await unmatch({ sessionId, matchId });
    switch (result.outcome) {
      case "unmatched":
        return NextResponse.json({ deleted: true });
      case "match_not_found":
        return matchNotFound();
      case "not_found":
      case "not_open":
      case "try_again":
        return sessionRefusal(result.outcome);
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  } catch (error) {
    console.error("Error unmatching bank line:", error);
    return NextResponse.json({ error: "Failed to unmatch bank line" }, { status: 500 });
  }
}
