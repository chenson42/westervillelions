/**
 * DELETE /api/admin/ledger/reconciliation/sessions/[sessionId]/bank-lines/[lineId]
 *
 * Removes a bank row from an open session: a row flagged "not in the latest
 * download", or an unmatched in-period row. Its match links go with it; ledger
 * entries are never touched. One audit row (DECISION-135).
 *
 * Gate: LEDGER_RECORD; additionally LEDGER_MANAGE when the session was reopened.
 *
 * Response 200: RemoveLineResponse
 * 403 — `manage_required`
 * 404 — session not found, or `line_not_found` (also a non-UUID or another
 *       session's row)
 * 409 — `line_matched`, `line_other_month`, `session_not_open`, `try_again`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import { LINE_NOT_FOUND_REFUSAL, type RemoveLineResponse } from "@/lib/reconciliation";
import { removeBankLine } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../../route-shared";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string; lineId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authSession.user.id;
    if (!(await hasFeature(userId, FEATURES.LEDGER_RECORD))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const canManage = await hasFeature(userId, FEATURES.LEDGER_MANAGE);

    const { sessionId, lineId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");
    if (!isUuid(lineId)) {
      return NextResponse.json(LINE_NOT_FOUND_REFUSAL, { status: 404 });
    }

    const result = await removeBankLine({ sessionId, lineId, actorUserId: userId, canManage });
    switch (result.outcome) {
      case "removed":
        return NextResponse.json({
          removed: true,
          unmatchedCount: result.unmatchedCount,
        } satisfies RemoveLineResponse);
      case "line_not_found":
        return NextResponse.json(LINE_NOT_FOUND_REFUSAL, { status: 404 });
      case "manage_required":
        return NextResponse.json(
          {
            error: "Only a ledger manager can remove rows on a month that was reopened.",
            code: "manage_required",
          },
          { status: 403 },
        );
      case "line_matched":
        return NextResponse.json(
          { error: "Unmatch this row before removing it.", code: "line_matched" },
          { status: 409 },
        );
      case "line_other_month":
        return NextResponse.json(
          { error: "Rows from other months can't be removed here.", code: "line_other_month" },
          { status: 409 },
        );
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
    console.error("Error removing bank line:", error);
    return NextResponse.json({ error: "Failed to remove bank row" }, { status: 500 });
  }
}
