/**
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/reopen
 *
 * Mistake recovery — reverts a closed session to open. Blocked if a LATER
 * statement period on the same bank account is already closed (standard
 * bank-rec discipline: you can't safely revisit an earlier period once later
 * periods have been finalized on top of the books as they stood at that
 * time). Only reverts rows whose `reconciledSessionId` points at THIS
 * session — the provenance pointer, not a timestamp-match heuristic — so an
 * independent out-of-band edit (the legacy per-row toggle) is never
 * clobbered. Existing match links are NOT deleted.
 *
 * Gate: LEDGER_MANAGE (closing a session is LEDGER_RECORD; reopening a
 * settled audit record is a correction action closer in kind to "manage
 * funds, budgets, entities, opening balances").
 *
 * Response 200: { sessionId, status: 'open', revertedTxnCount }
 * 404 — session not found (or non-UUID id)
 * 409 — `session_not_closed`, `later_month_closed` (blockingSessionId
 *       included), or `try_again`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import { reopenSession } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

/** "Jul 1–Jul 31, 2025" — human period label for the blocking-session error message. */
function formatPeriodLabel(start: string, end: string): string {
  const fmt = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  };
  const endYear = end.split("-")[0];
  return `${fmt(start)}–${fmt(end)}, ${endYear}`;
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(authSession.user.id, FEATURES.LEDGER_MANAGE))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { sessionId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");

    const result = await reopenSession({ sessionId, actorUserId: authSession.user.id });
    switch (result.outcome) {
      case "reopened":
        return NextResponse.json({
          sessionId,
          status: "open",
          revertedTxnCount: result.revertedTxnCount,
        });
      case "not_closed":
        return NextResponse.json(
          { error: "This session is already open", code: "session_not_closed" },
          { status: 409 },
        );
      case "later_month_closed":
        return NextResponse.json(
          {
            error: `Cannot reopen — the session for ${formatPeriodLabel(
              result.blocking.statementPeriodStart,
              result.blocking.statementPeriodEnd,
            )} is already closed. Reopen that session first.`,
            code: "later_month_closed",
            blockingSessionId: result.blocking.id,
          },
          { status: 409 },
        );
      case "not_found":
      case "try_again":
        return sessionRefusal(result.outcome);
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  } catch (error) {
    console.error("Error reopening reconciliation session:", error);
    return NextResponse.json(
      { error: "Failed to reopen reconciliation session" },
      { status: 500 },
    );
  }
}
