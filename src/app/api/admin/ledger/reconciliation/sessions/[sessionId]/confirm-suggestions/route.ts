/**
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/confirm-suggestions
 *
 * Matches the suggested pairs the treasurer ticked (DECISION-136). The list sent
 * is only a wish list: confirmSuggestions() recomputes the suggestions under the
 * session and entry locks, applies the pairs still suggested and reports the rest.
 *
 * Gate: LEDGER_RECORD
 *
 * Body: ConfirmSuggestionsBody  { pairs: { bankLineId, transactionId }[] }
 *       1 to 200 pairs, UUIDs, no bank line or entry repeated.
 * Response 200: ConfirmSuggestionsResponse  { matched, skipped }, also when
 *       nothing was matched. An unknown or foreign bank line or entry is a skip.
 *
 * Errors:
 *   400 — malformed body
 *   401 / 403 — not signed in / no ledger.record
 *   404 — session
 *   409 — `session_not_open`, `try_again`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import { MAX_CONFIRM_PAIRS, type SuggestionPair } from "@/lib/reconciliation";
import { confirmSuggestions } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

/** The pairs, ids only and lower-cased, or the reason the body is refused. */
function parsePairs(body: unknown): { pairs: SuggestionPair[] } | { error: string } {
  const raw = (body as { pairs?: unknown } | null)?.pairs;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CONFIRM_PAIRS) {
    return { error: `pairs must be a list of 1 to ${MAX_CONFIRM_PAIRS} matches` };
  }

  const pairs: SuggestionPair[] = [];
  for (const item of raw) {
    const { bankLineId, transactionId } = (item ?? {}) as Record<string, unknown>;
    if (
      typeof bankLineId !== "string" ||
      typeof transactionId !== "string" ||
      !isUuid(bankLineId) ||
      !isUuid(transactionId)
    ) {
      return { error: "Each pair needs a bankLineId and a transactionId" };
    }
    pairs.push({
      bankLineId: bankLineId.toLowerCase(),
      transactionId: transactionId.toLowerCase(),
    });
  }

  if (
    new Set(pairs.map((p) => p.bankLineId)).size !== pairs.length ||
    new Set(pairs.map((p) => p.transactionId)).size !== pairs.length
  ) {
    return { error: "A bank row or an entry appears more than once" };
  }
  return { pairs };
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

    const parsed = parsePairs(await request.json().catch(() => null));
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const result = await confirmSuggestions({
      sessionId,
      pairs: parsed.pairs,
      actorUserId: authSession.user.id,
    });

    switch (result.outcome) {
      case "confirmed":
        return NextResponse.json(result.result);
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
    console.error("Error confirming suggested matches:", error);
    return NextResponse.json({ error: "Failed to confirm the matches" }, { status: 500 });
  }
}
