/**
 * GET /api/admin/ledger/reconciliation/sessions/[sessionId]
 *
 * Session detail: metadata, every bank line (with its match state, if any),
 * candidate posted transactions for manual matching against this account,
 * and a computed tie-out summary. Powers the
 * `/admin/ledger/reconciliation/[sessionId]` detail page.
 *
 * Gate: LEDGER_VIEW
 *
 * Response 200:
 * {
 *   session: { id, bankAccountId, bankAccountName, bankAccountType, entityId,
 *              entitySlug, statementPeriodStart, statementPeriodEnd,
 *              openingBalanceCents, closingBalanceCents, status, uploadedAt,
 *              csvFilename, csvRowCount, closedAt, reopenedAt },
 *   bankLines: BankLineWithMatch[],
 *   candidateTransactions: CandidateTransactionRow[],
 *   tieOut: { openingBalanceCents, matchedTotalCents, closingBalanceCents,
 *             deltaCents, balanced, unmatchedInPeriodCount },   // deltaCents null while a balance is blank
 *   closeBlockers: CloseBlocker[],   // empty = can close
 * }
 * 404 — session not found (or non-UUID id)
 *
 * PATCH /api/admin/ledger/reconciliation/sessions/[sessionId]
 *
 * Save the statement balances of an open session. Body SaveBalancesBody: an
 * absent key is unchanged, null clears. Gate: LEDGER_RECORD; additionally
 * LEDGER_MANAGE when the session was reopened.
 *
 * 200 — SaveBalancesResponse
 * 400 — `invalid_balance` (bad value, or neither key sent)
 * 403 — `manage_required`
 * 404 — session not found (or non-UUID id)
 * 409 — `session_not_open` | `try_again`
 *
 * DELETE /api/admin/ledger/reconciliation/sessions/[sessionId]
 *
 * Discard an OPEN session: hard-deletes the session, its imported bank lines
 * and its match links in one transaction, and writes one audit row. Never
 * touches ledger_transactions. A closed session is never discardable (reopen
 * first) — the status pin lives inside the DELETE statement
 * (see discardOpenSession()).
 *
 * Gate: LEDGER_RECORD; additionally LEDGER_MANAGE when the session was
 * previously reopened.
 *
 * 200 — { sessionId, discarded: true, bankLineCount, matchCount }
 * 401 / 403 — unauthenticated / lacks the gate
 * 404 — session not found (or non-UUID id)
 * 409 — session is closed
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import {
  getReconciliationSessionById,
  getBankLinesForSession,
  getCandidateTransactionsForMatching,
  getTieOutAssembly,
  getMatchedTransactionsForSession,
  discardOpenSession,
} from "@/lib/reconciliation-queries";
import { isUuid } from "@/lib/utils";
import { computeTieOut, type SaveBalancesBody } from "@/lib/reconciliation";
import { closeBlockers } from "@/lib/reconciliation-close";
import { saveBalances } from "@/lib/reconciliation-writes";
import {
  INVALID_BALANCE_REFUSAL,
  isBalanceValue,
  sessionRefusal,
} from "../route-shared";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(authSession.user.id, FEATURES.LEDGER_VIEW))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { sessionId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");

    const reconSession = await getReconciliationSessionById(sessionId);
    if (!reconSession) return sessionRefusal("not_found");

    const [bankLines, candidateTransactions, tieOutAssembly, matches] = await Promise.all([
      getBankLinesForSession(sessionId),
      getCandidateTransactionsForMatching(reconSession.bankAccountId),
      getTieOutAssembly(sessionId),
      getMatchedTransactionsForSession(sessionId),
    ]);

    const tieOut = computeTieOut({
      openingBalanceCents: reconSession.openingBalanceCents,
      closingBalanceCents: reconSession.closingBalanceCents,
      matchedLineAmountsCents: tieOutAssembly.matchedLineAmountsCents,
      unmatchedInPeriodCount: tieOutAssembly.unmatchedInPeriodBankLineIds.length,
    });

    return NextResponse.json({
      session: reconSession,
      bankLines,
      candidateTransactions,
      tieOut,
      closeBlockers: closeBlockers({ session: reconSession, lines: bankLines, matches }),
    });
  } catch (error) {
    console.error("Error fetching reconciliation session:", error);
    return NextResponse.json(
      { error: "Failed to fetch reconciliation session" },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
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

    const { sessionId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");

    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    const patch: SaveBalancesBody = {};
    for (const key of ["openingBalanceCents", "closingBalanceCents"] as const) {
      const value = body[key];
      if (value === undefined) continue;
      if (!isBalanceValue(value)) {
        return NextResponse.json(INVALID_BALANCE_REFUSAL, { status: 400 });
      }
      patch[key] = value;
    }
    if (Object.keys(patch).length === 0) {
      return NextResponse.json(INVALID_BALANCE_REFUSAL, { status: 400 });
    }

    const result = await saveBalances({ sessionId, actorUserId: userId, canManage, patch });
    switch (result.outcome) {
      case "saved":
        return NextResponse.json(result.result);
      case "manage_required":
        return NextResponse.json(
          {
            error: "Only a ledger manager can change balances on a month that was reopened.",
            code: "manage_required",
          },
          { status: 403 },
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
    console.error("Error saving reconciliation balances:", error);
    return NextResponse.json({ error: "Failed to save balances" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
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

    const { sessionId } = await params;
    if (!isUuid(sessionId)) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const result = await discardOpenSession({ sessionId, actorUserId: userId, canManage });
    switch (result.outcome) {
      case "discarded":
        return NextResponse.json({
          sessionId: result.sessionId,
          discarded: true,
          bankLineCount: result.bankLineCount,
          matchCount: result.matchCount,
        });
      case "not_found":
        return NextResponse.json({ error: "Session not found" }, { status: 404 });
      case "not_open":
        return NextResponse.json(
          { error: "This session is closed — reopen it before discarding it." },
          { status: 409 },
        );
      case "requires_manage":
        return NextResponse.json(
          { error: "Only a ledger manager can discard a session that was reopened." },
          { status: 403 },
        );
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  } catch (error) {
    console.error("Error discarding reconciliation session:", error);
    return NextResponse.json(
      { error: "Failed to discard reconciliation session" },
      { status: 500 },
    );
  }
}
