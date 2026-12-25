/**
 * GET /api/admin/ledger/reconciliation/sessions/[sessionId]/create-from-bank-line?bankLineId=<uuid>
 *
 * Advisory candidates for the create dialog and the match picker (B-108 /
 * DECISION-114). Gate: LEDGER_RECORD. 404 for an unknown session or line.
 * Returns { candidates: CreateFromBankLineCandidate[] }: reimbursement-derived
 * expenses of the same amount within 30 days, unmatched and unreconciled, with
 * no bank account yet or on the session's account. Empty for a credit line.
 * `ownRequest` is computed server-side. A failure here never blocks creating:
 * POST is the authority.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/create-from-bank-line
 *
 * One-click shortcut for bank fees, interest, and other missed entries: given
 * an unmatched bank line, creates a new posted ledger transaction and matches
 * it to that line in one atomic step. Date, amount, and bank account are
 * ALWAYS server-derived from the bank line — never client-supplied — so the
 * new transaction can never disagree with the statement row it's clearing
 * against. Validation otherwise mirrors POST /api/admin/ledger/transactions
 * (fund/category/party/paymentMethod/checkNumber rules duplicated here
 * per-route, matching this codebase's existing convention of small validators
 * living alongside each route rather than a shared cross-route import).
 *
 * Status is always 'posted' — unlike the normal creation route, this
 * transaction is being recorded because it already cleared the bank
 * (evidenced by the statement line itself), so the disbursement-approval
 * threshold does not apply.
 *
 * Gate: LEDGER_RECORD
 *
 * Body:
 * {
 *   bankLineId: string;
 *   fundId: string;
 *   categoryId?: string;
 *   party?: string;           // required when flow='income'
 *   memo?: string;
 *   flow: 'income' | 'expense';
 *   paymentMethod?: string;   // 'check' | 'cash' | 'zeffy' | 'debit_card' | 'other'
 *   checkNumber?: string | null;
 *   acknowledgeDuplicate?: boolean;  // strict boolean when present
 * }
 * Response 201: { transactionId, matchId }
 *
 * The session, line and "already matched" reads here are early answers; the
 * authority is createFromBankLine(), which repeats them under the session lock
 * (DECISION-135), so two requests for one row make one transaction.
 *
 * Double-booking guard (B-108 / DECISION-114): for flow='expense', when the
 * advisory finder returns a candidate (a paid reimbursement of the same amount
 * that may already record this payment), the response is 409
 * { error, code: 'possible_duplicate', candidates } and NOTHING is inserted,
 * unless the body carries acknowledgeDuplicate: true. Advisory in the
 * DECISION-113 sense (acknowledged, never a hard block) but SERVER-checked, so
 * a stale dialog or a direct call cannot bypass it. No lock: it is advisory;
 * the match constraints still protect the books. The flag is not audited.
 *
 * Errors:
 *   400 — validation failure (flow, fund/category mismatch, party required,
 *         non-boolean acknowledgeDuplicate, zero-amount line, etc.)
 *   404 — session, `line_not_found`, fund, or category not found
 *   409 — `session_not_open`, `already_matched`, `try_again`,
 *         possible_duplicate, or `out_of_period` (the line is a copy another month's session owns;
 *         creating from it would enter the same money twice — 2026-12-03)
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  ledgerFunds,
  ledgerCategories,
} from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { normalizeCheckNumber } from "@/lib/ledger";
import { isUuid } from "@/lib/utils";
import { findCreateFromBankLineCandidates } from "@/lib/ledger-duplicate-candidates";
import {
  POSSIBLE_DUPLICATE_MESSAGE,
  type PossibleDuplicateBody,
} from "@/lib/ledger-reimbursement-correction";
import {
  getReconciliationSessionById,
  getBankLineById,
  getMatchForBankLine,
} from "@/lib/reconciliation-queries";
import {
  ALREADY_MATCHED_REFUSAL,
  LINE_NOT_FOUND_REFUSAL,
  OUT_OF_PERIOD_REFUSAL,
} from "@/lib/reconciliation";
import { createFromBankLine } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

const VALID_FLOWS = ["income", "expense"] as const;
const VALID_METHODS = ["check", "cash", "zeffy", "debit_card", "bill_pay", "other"] as const;

type Flow = (typeof VALID_FLOWS)[number];

function isValidFlow(v: unknown): v is Flow {
  return typeof v === "string" && (VALID_FLOWS as readonly string[]).includes(v);
}
function isValidMethod(v: unknown): boolean {
  return typeof v === "string" && (VALID_METHODS as readonly string[]).includes(v);
}

export async function GET(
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
    const bankLineId = new URL(request.url).searchParams.get("bankLineId");
    if (!isUuid(sessionId)) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    const reconSession = await getReconciliationSessionById(sessionId);
    if (!reconSession) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }
    if (!bankLineId || !isUuid(bankLineId)) {
      return NextResponse.json({ error: "Bank line not found" }, { status: 404 });
    }
    const bankLine = await getBankLineById(sessionId, bankLineId);
    if (!bankLine) {
      return NextResponse.json({ error: "Bank line not found" }, { status: 404 });
    }

    const candidates = await findCreateFromBankLineCandidates(db, {
      entityId: reconSession.entityId,
      bankAccountId: reconSession.bankAccountId,
      bankLine,
      actor: { userId: authSession.user.id, memberId: authSession.user.memberId ?? null },
    });
    return NextResponse.json({ candidates });
  } catch (error) {
    console.error("Error loading create-from-bank-line candidates:", error);
    return NextResponse.json({ error: "Could not check for possible duplicates." }, { status: 500 });
  }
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
    const body = await request.json();
    const {
      bankLineId,
      fundId,
      categoryId,
      party,
      memo,
      flow,
      paymentMethod,
      checkNumber,
      acknowledgeDuplicate,
    } = body ?? {};

    // Session must be open
    const reconSession = await getReconciliationSessionById(sessionId);
    if (!reconSession) return sessionRefusal("not_found");
    if (reconSession.status !== "open") return sessionRefusal("not_open");

    // Bank line belongs to this session and has no existing match
    if (!bankLineId || typeof bankLineId !== "string") {
      return NextResponse.json({ error: "bankLineId is required" }, { status: 400 });
    }
    if (!isUuid(bankLineId)) {
      return NextResponse.json(LINE_NOT_FOUND_REFUSAL, { status: 404 });
    }
    const bankLine = await getBankLineById(sessionId, bankLineId);
    if (!bankLine) {
      return NextResponse.json(LINE_NOT_FOUND_REFUSAL, { status: 404 });
    }
    if (!bankLine.inStatementPeriod) {
      return NextResponse.json(OUT_OF_PERIOD_REFUSAL, { status: 409 });
    }
    if (await getMatchForBankLine(bankLineId)) {
      return NextResponse.json(ALREADY_MATCHED_REFUSAL, { status: 409 });
    }

    // Flow
    if (!isValidFlow(flow)) {
      return NextResponse.json(
        { error: "flow must be 'income' or 'expense'" },
        { status: 400 },
      );
    }

    // Fund — required, must belong to this session's entity
    if (!fundId || typeof fundId !== "string") {
      return NextResponse.json({ error: "fundId is required" }, { status: 400 });
    }
    const fundRows = await db
      .select({ id: ledgerFunds.id, kind: ledgerFunds.kind, entityId: ledgerFunds.entityId })
      .from(ledgerFunds)
      .where(eq(ledgerFunds.id, fundId))
      .limit(1);
    const fund = fundRows[0];
    if (!fund) {
      return NextResponse.json({ error: "Fund not found" }, { status: 404 });
    }
    if (fund.entityId !== reconSession.entityId) {
      return NextResponse.json(
        { error: "Fund does not belong to the specified entity" },
        { status: 400 },
      );
    }

    // Category — optional, must match fund kind + flow
    if (categoryId !== undefined && categoryId !== null) {
      if (typeof categoryId !== "string") {
        return NextResponse.json({ error: "categoryId must be a string" }, { status: 400 });
      }
      const catRows = await db
        .select({
          id: ledgerCategories.id,
          fundKind: ledgerCategories.fundKind,
          flow: ledgerCategories.flow,
        })
        .from(ledgerCategories)
        .where(eq(ledgerCategories.id, categoryId))
        .limit(1);
      const cat = catRows[0];
      if (!cat) {
        return NextResponse.json({ error: "Category not found" }, { status: 404 });
      }
      if (cat.fundKind !== fund.kind) {
        return NextResponse.json(
          { error: "Category does not match fund type" },
          { status: 400 },
        );
      }
      if (cat.flow !== flow) {
        return NextResponse.json(
          { error: "Category flow does not match transaction flow" },
          { status: 400 },
        );
      }
    }

    // Party — required for income
    let cleanParty: string | null = null;
    if (flow === "income" && (!party || typeof party !== "string" || !party.trim())) {
      return NextResponse.json(
        { error: "party is required for income transactions" },
        { status: 400 },
      );
    }
    if (party !== undefined && party !== null && typeof party === "string" && party.trim()) {
      cleanParty = party.trim();
    }

    // Payment method — optional
    if (paymentMethod !== undefined && paymentMethod !== null && !isValidMethod(paymentMethod)) {
      return NextResponse.json(
        { error: "paymentMethod must be one of: check, cash, zeffy, debit_card, bill_pay, other" },
        { status: 400 },
      );
    }

    // Check number — optional
    const checkNumberResult = normalizeCheckNumber(checkNumber);
    if ("error" in checkNumberResult) {
      return NextResponse.json({ error: checkNumberResult.error }, { status: 400 });
    }

    const cleanMemo = memo && typeof memo === "string" ? memo.trim() || null : null;

    // acknowledgeDuplicate: a strict boolean when present (a string "true" is not consent)
    if (acknowledgeDuplicate !== undefined && typeof acknowledgeDuplicate !== "boolean") {
      return NextResponse.json(
        { error: "acknowledgeDuplicate must be a boolean" },
        { status: 400 },
      );
    }

    // Double-booking guard: a debit that a paid reimbursement may already record.
    if (flow === "expense" && acknowledgeDuplicate !== true) {
      const candidates = await findCreateFromBankLineCandidates(db, {
        entityId: reconSession.entityId,
        bankAccountId: reconSession.bankAccountId,
        bankLine,
        actor: { userId: authSession.user.id, memberId: authSession.user.memberId ?? null },
      });
      if (candidates.length > 0) {
        return NextResponse.json(
          {
            error: POSSIBLE_DUPLICATE_MESSAGE,
            code: "possible_duplicate",
            candidates,
          } satisfies PossibleDuplicateBody,
          { status: 409 },
        );
      }
    }

    // Amount, date, account and entity are derived from the locked line and
    // session inside the write — never client input.
    const result = await createFromBankLine({
      sessionId,
      bankLineId,
      actorUserId: authSession.user.id,
      values: {
        fundId,
        categoryId: categoryId ?? null,
        party: cleanParty,
        memo: cleanMemo,
        flow,
        paymentMethod: (paymentMethod as string | null | undefined) ?? null,
        checkNumber: checkNumberResult.value,
      },
    });

    switch (result.outcome) {
      case "created":
        return NextResponse.json(
          { transactionId: result.transactionId, matchId: result.matchId },
          { status: 201 },
        );
      case "line_not_found":
        return NextResponse.json(LINE_NOT_FOUND_REFUSAL, { status: 404 });
      case "out_of_period":
        return NextResponse.json(OUT_OF_PERIOD_REFUSAL, { status: 409 });
      case "already_matched":
        return NextResponse.json(ALREADY_MATCHED_REFUSAL, { status: 409 });
      case "zero_amount":
        return NextResponse.json(
          { error: "Cannot create a transaction from a zero-amount bank line" },
          { status: 400 },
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
    console.error("Error creating transaction from bank line:", error);
    return NextResponse.json(
      { error: "Failed to create transaction from bank line" },
      { status: 500 },
    );
  }
}
