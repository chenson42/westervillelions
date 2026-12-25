/**
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/match
 *
 * Matches one staged bank line to a SET of one or more existing posted
 * transactions whose signed amounts sum exactly to the bank line's own
 * signed amount — a general many-to-one match (income or expense
 * transactions alike), with Zeffy's weekly dues batch as the worked example,
 * not a Zeffy-specific mechanism (DECISION-051). A 1-element array is the
 * degenerate single-match case — same code path, no separate "batch" mode.
 * Does NOT touch `reconciled`/`reconciledAt` — those flip only at session
 * close, in a batch (architect's Ruling 3).
 *
 * Gate: LEDGER_RECORD
 *
 * Body: { bankLineId: string; transactionIds: string[] }  (array-only, min
 *        length 1 — the request body's former singular `transactionId`
 *        field is removed, not kept as an alias; this route's one caller,
 *        reconciliation-match-picker.tsx, sends `transactionIds: [id]` for a
 *        plain single pick.)
 * Response 201: { bankLineId, matchIds: string[], transactionIds: string[], count }
 *
 * Errors:
 *   400 — malformed body or non-UUID transaction id; `sum_mismatch`
 *         (selectedSumCents, bankLineAmountCents, deltaCents)
 *   404 — session; `line_not_found`; missing transactions
 *         (missingTransactionIds)
 *   409 — `out_of_period` (a copy of a row another month's session owns),
 *         `already_matched`, `transaction_not_posted`,
 *         `transaction_account_mismatch`, `transaction_reconciled`,
 *         `transaction_matched_elsewhere` (ids in invalidTransactionIds),
 *         `session_not_open`, `try_again`
 *
 * Every check runs under the session lock and the entries' row locks, inside
 * matchBankLine() (DECISION-135, B-105).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import {
  ALREADY_MATCHED_REFUSAL,
  LINE_NOT_FOUND_REFUSAL,
  OUT_OF_PERIOD_REFUSAL,
  type ReconErrorBody,
} from "@/lib/reconciliation";
import { matchBankLine } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

const INELIGIBLE_MESSAGES = {
  transaction_not_posted: "One or more transactions are no longer posted — refresh and try again",
  transaction_account_mismatch:
    "One or more transactions no longer belong to this session's bank account — refresh and try again",
  transaction_reconciled: "One or more transactions are already reconciled",
  transaction_matched_elsewhere:
    "One or more selected transactions were just matched elsewhere — refresh and try again",
} as const;

function refuse(body: ReconErrorBody, status: number) {
  return NextResponse.json(body, { status });
}

export async function POST(
  request: NextRequest,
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

    const body = await request.json().catch(() => null);
    const { bankLineId, transactionIds } = body ?? {};

    if (!bankLineId || typeof bankLineId !== "string") {
      return refuse({ error: "bankLineId is required" }, 400);
    }
    if (
      !Array.isArray(transactionIds) ||
      transactionIds.length === 0 ||
      !transactionIds.every((id) => typeof id === "string" && isUuid(id)) ||
      new Set(transactionIds).size !== transactionIds.length
    ) {
      return refuse({ error: "transactionIds must be a non-empty array of distinct ids" }, 400);
    }
    if (!isUuid(bankLineId)) return refuse(LINE_NOT_FOUND_REFUSAL, 404);

    const result = await matchBankLine({
      sessionId,
      bankLineId,
      transactionIds: transactionIds as string[],
      actorUserId: authSession.user.id,
    });

    switch (result.outcome) {
      case "matched":
        return NextResponse.json(
          {
            bankLineId,
            matchIds: result.matches.map((m) => m.id),
            transactionIds: result.matches.map((m) => m.transactionId),
            count: result.matches.length,
          },
          { status: 201 },
        );
      case "line_not_found":
        return refuse(LINE_NOT_FOUND_REFUSAL, 404);
      case "out_of_period":
        return refuse(OUT_OF_PERIOD_REFUSAL, 409);
      case "already_matched":
        return refuse(ALREADY_MATCHED_REFUSAL, 409);
      case "transactions_missing":
        return refuse(
          {
            error: "One or more transactions were not found",
            missingTransactionIds: result.transactionIds,
          },
          404,
        );
      case "transaction_not_posted":
      case "transaction_account_mismatch":
      case "transaction_reconciled":
      case "transaction_matched_elsewhere":
        return refuse(
          {
            error: INELIGIBLE_MESSAGES[result.outcome],
            code: result.outcome,
            invalidTransactionIds: result.transactionIds,
          },
          409,
        );
      case "sum_mismatch":
        return refuse(
          {
            error: "Selected transactions do not sum to the bank line amount",
            code: "sum_mismatch",
            selectedSumCents: result.selectedSumCents,
            bankLineAmountCents: result.bankLineAmountCents,
            deltaCents: result.bankLineAmountCents - result.selectedSumCents,
          },
          400,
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
    console.error("Error matching bank line:", error);
    return NextResponse.json({ error: "Failed to match bank line" }, { status: 500 });
  }
}
