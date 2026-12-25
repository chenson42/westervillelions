/**
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/close
 *
 * HARD gate, no override (2026-07-21 user decision). The conditions are the one
 * list in closeBlockers() (reconciliation-close.ts): both balances entered, an
 * upload made after the period ended, every in-period row matched with entries
 * that still sum to it, every matched entry posted and on this account, and a
 * zero tie-out. closeSession() evaluates them under the session and entry locks
 * in the same transaction that reconciles (DECISION-135).
 *
 * On success every matched transaction gets `reconciled = true`,
 * `reconciledAt`, `reconciledSessionId`, and the session flips to 'closed'.
 *
 * Gate: LEDGER_RECORD
 *
 * Response 200: CloseSessionResponse
 * 400 — CloseBlockedBody: `close_blocked` with every blocker; `error` is the
 *       first one's sentence
 * 404 — session not found (or non-UUID id)
 * 409 — `session_not_open` (already closed) | `try_again`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import {
  SESSION_NOT_OPEN_REFUSAL,
  type CloseBlockedBody,
  type CloseSessionResponse,
} from "@/lib/reconciliation";
import { closeBlockerMessage } from "@/lib/reconciliation-close";
import { closeSession } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(authSession.user.id, FEATURES.LEDGER_RECORD))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { sessionId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");

    const result = await closeSession({ sessionId, actorUserId: authSession.user.id });
    switch (result.outcome) {
      case "closed":
        return NextResponse.json({
          sessionId,
          status: "closed",
          clearedCount: result.clearedCount,
        } satisfies CloseSessionResponse);
      case "blocked":
        return NextResponse.json(
          {
            error: closeBlockerMessage(result.blockers[0]),
            code: "close_blocked",
            blockers: result.blockers,
          } satisfies CloseBlockedBody,
          { status: 400 },
        );
      case "not_open":
        return NextResponse.json(
          { ...SESSION_NOT_OPEN_REFUSAL, error: "This session is already closed" },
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
    console.error("Error closing reconciliation session:", error);
    return NextResponse.json(
      { error: "Failed to close reconciliation session" },
      { status: 500 },
    );
  }
}
