/**
 * GET /api/admin/ledger/reimbursements/[id]
 *
 * Returns the full reimbursement detail (with member name) plus `receipts`
 * (id, displayName, sortOrder, available) and `receiptCount`. No storage key is
 * ever included — open a receipt via the /receipt (first) or
 * /receipts/[receiptId] proxy routes.
 *
 * Gate: LEDGER_VIEW
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * PATCH /api/admin/ledger/reimbursements/[id]
 *
 * State-transition actions on a reimbursement (DECISION-106: no board approval;
 * the treasurer reviews and pays, the board reviews afterward). Two actions,
 * both gated on LEDGER_RECORD. The legacy 'approve' action no longer exists and
 * returns 400. 'approved' is a legacy read-only status from the board-approval
 * era: such rows stay payable and rejectable.
 *
 * Order of checks: auth (401) -> action (400) -> LEDGER_RECORD (403, BEFORE the
 * row read, so there is no 404-vs-403 existence oracle) -> row (404) -> status
 * actionable (409) -> self-action (403) -> body validation (400) -> write.
 *
 * Self-action: the submitter may never pay or reject their own request
 * (isOwnReimbursementRequest — user id OR member id). A second LEDGER_RECORD
 * holder must act.
 *
 * reject:
 *   Body: { action: 'reject', reason: string }.
 *   Atomic UPDATE ... WHERE status IN ('submitted','approved') RETURNING; zero
 *   rows -> 409 "already processed" and no email (a reject can never overwrite
 *   a concurrent pay).
 *
 * pay:
 *   Body: { action: 'pay', fundId, categoryId, paymentDate, paymentMethod,
 *     bankAccountId, checkNumber?, note?, budgetLineId?,
 *     expectedAmountCents: integer, expectedUpdatedAt: ISO }.
 *   bankAccountId is REQUIRED (B-108 / DECISION-114): the account the money came
 *   out of, validated server-side (exists, active, of the fund's entity) beside
 *   the fund / category / budget-line validators. A paid reimbursement used to
 *   post an approved, locked expense with NO bank account, which can never be a
 *   reconciliation candidate. A body without it (a stale open dialog) is 400.
 *   checkNumber is optional (shared normalizeCheckNumber), stored as given
 *   regardless of method; the dialog sends it only for Check. `note` is the
 *   register description: the dialog pre-fills it with the member's description,
 *   and an omitted note still falls back to that description (memo is unchanged).
 *   expectedAmountCents / expectedUpdatedAt echo the row the treasurer was
 *   looking at; a mismatch is 409 "edited after you opened it" (a member may
 *   edit while status='submitted'). The timestamp is compared in application
 *   code (getTime()), never in SQL: updated_at is written with microseconds and
 *   read back as a millisecond JS Date, so SQL equality would false-409 every
 *   never-edited row. The atomic UPDATE instead pins value columns (amount,
 *   description, cause) plus the status set. The receipt SET is pinned separately
 *   (DECISION-132): the handler reads the receipt fingerprint BEFORE the row, then in
 *   the transaction locks the request row FOR UPDATE and re-reads the fingerprint in a
 *   later statement; a difference rolls the pay back with the same 409.
 *   categoryId is REQUIRED (B-30, DECISION-061); budgetLineId is OPTIONAL and
 *   server-validated for fund / derived fiscal year / category / flow.
 *   In a DB transaction: inserts the expense ledger_transactions row
 *   (status='posted'), then the atomic reimbursement UPDATE. Zero rows rolls the
 *   insert back (ReimbursementConflictError -> 409).
 *
 * Responses:
 *   200 { id } (reject) | { id, ledgerTransactionId, boardNotice } (pay)
 *   400 validation / unknown action / missing stale tokens
 *   401 not authenticated
 *   403 missing ledger.record / own request
 *   404 not found
 *   409 not actionable / already processed / edited after opened
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  ledgerReimbursements,
  ledgerTransactions,
  ledgerFunds,
  ledgerCategories,
} from "@/lib/db/schema";
import { eq, and, inArray, isNull } from "drizzle-orm";
import { validateBankAccountForEntity } from "@/lib/ledger-transaction-validation";
import { hasFeature } from "@/lib/permissions-server";
import {
  getReceiptFingerprint,
  listReceiptsForRequest,
  lockReimbursementRow,
} from "@/lib/ledger-reimbursement-receipts";
import { FEATURES } from "@/lib/permissions";
import {
  getReimbursementWithMember,
  getUserEmail,
  getBudgetLineForLinkValidation,
  getSettings,
} from "@/lib/ledger-queries";
import {
  REIMBURSEMENT_ACTIONABLE_STATUSES,
  REIMBURSEMENT_PAYMENT_METHODS,
  isBudgetLinePickValid,
  isOwnReimbursementRequest,
  isReimbursementPaymentMethod,
  normalizeCheckNumber,
  parseIsoDate,
  reimbursementTransactionStamp,
} from "@/lib/ledger";
import { sendEmail } from "@/lib/email";
import { notifyBoardOfLargePayment } from "@/lib/ledger-large-payment-notice";
import type { BoardNoticeResult } from "@/lib/ledger-board-notice";
import { escapeHtml, getFromEmail, getAppUrl } from "@/lib/email-compose";
import { getFiscalYear } from "@/lib/fiscal-year";
import { resolveTreasurer } from "@/lib/board-positions";

const REASON_MAX_LEN = 1000;
const NOTE_MAX_LEN = 1000;

const STALE_MESSAGE = "This request was edited after you opened it. Reload and review it again.";
const ALREADY_PROCESSED = "This request was already processed";

/** Thrown inside the pay transaction when the atomic UPDATE matches zero rows. */
class ReimbursementConflictError extends Error {
  constructor() {
    super("REIMBURSEMENT_CONFLICT");
  }
}

function json(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * Treasury CC rule (DECISION-086): any email sent as part of running the
 * club's money CCs the treasurer. Tolerant — a resolver miss never blocks the
 * member's notification; it logs the reason and sends without a CC.
 */
async function sendMemberEmail(
  reimb: { submittedByUserId: string },
  subject: string,
  html: string,
  label: string,
): Promise<void> {
  try {
    const memberEmail = await getUserEmail(reimb.submittedByUserId);
    if (!memberEmail) return;
    const treasurer = await resolveTreasurer();
    if (!treasurer.ok) {
      console.warn(`[Ledger email] Treasurer CC skipped: ${treasurer.reason}`);
    }
    await sendEmail({
      to: memberEmail,
      from: getFromEmail(),
      subject,
      html,
      ...(treasurer.ok ? { cc: treasurer.email } : {}),
    });
  } catch (e) {
    // Best-effort: the state change already committed. No addresses in logs.
    console.warn(`[Reimbursement ${label}] member email failed`, {
      message: e instanceof Error ? e.message : String(e),
    });
  }
}

// ---------------------------------------------------------------------------
// GET
// ---------------------------------------------------------------------------

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(session.user.id, FEATURES.LEDGER_VIEW))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const reimb = await getReimbursementWithMember(id);
    if (!reimb) {
      return NextResponse.json({ error: "Reimbursement not found" }, { status: 404 });
    }

    const receipts = await listReceiptsForRequest(db, id);
    return NextResponse.json({
      reimbursement: { ...reimb, receipts, receiptCount: receipts.length },
    });
  } catch (error) {
    console.error("Error fetching reimbursement:", error);
    return NextResponse.json({ error: "Failed to fetch reimbursement" }, { status: 500 });
  }
}

// ---------------------------------------------------------------------------
// PATCH
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return json("Unauthorized", 401);
    }

    const { id } = await params;
    const body = await request.json();
    const action: unknown = body?.action;

    if (action !== "reject" && action !== "pay") {
      return json("action must be one of: reject, pay", 400);
    }

    // Both actions share the gate; checked before the row read so a caller
    // without the permission learns nothing about whether the id exists.
    if (!(await hasFeature(session.user.id, FEATURES.LEDGER_RECORD))) {
      return json("Forbidden", 403);
    }

    // D1: the receipt fingerprint is read BEFORE the row. A writer that commits
    // between the two reads is then visible to the row read (its updated_at bump
    // commits atomically with the set), so the expectedUpdatedAt check 409s; a
    // writer after both reads is caught by the lock-then-fingerprint compare in
    // the pay transaction. Reject does not need it.
    const fingerprintAtRead =
      action === "pay" ? await getReceiptFingerprint(db, id) : null;

    const reimb = await getReimbursementWithMember(id);
    if (!reimb) {
      return json("Reimbursement not found", 404);
    }

    if (!(REIMBURSEMENT_ACTIONABLE_STATUSES as readonly string[]).includes(reimb.status)) {
      if (reimb.status === "paid") {
        return json("This reimbursement has already been marked paid", 409);
      }
      return json(
        action === "pay"
          ? "This reimbursement was rejected and cannot be paid"
          : "This reimbursement has already been rejected",
        409,
      );
    }

    if (isOwnReimbursementRequest(session.user, reimb)) {
      return json(
        action === "pay"
          ? "You cannot pay your own reimbursement request"
          : "You cannot reject your own reimbursement request",
        403,
      );
    }

    const appUrl = getAppUrl();

    // ── reject ───────────────────────────────────────────────────────────────
    if (action === "reject") {
      const rawReason = body?.reason;
      if (!rawReason || typeof rawReason !== "string" || !rawReason.trim()) {
        return json("reason is required", 400);
      }
      const rejectionReason = rawReason.trim().slice(0, REASON_MAX_LEN);

      // Atomic: only a still-actionable row can be rejected, so a reject can
      // never overwrite a concurrent pay (status paid with a posted txn).
      const updated = await db
        .update(ledgerReimbursements)
        .set({
          status: "rejected",
          reviewedByUserId: session.user.id,
          reviewedAt: new Date(),
          rejectionReason,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(ledgerReimbursements.id, id),
            inArray(ledgerReimbursements.status, [...REIMBURSEMENT_ACTIONABLE_STATUSES]),
          ),
        )
        .returning({ id: ledgerReimbursements.id });

      if (updated.length === 0) {
        return json(ALREADY_PROCESSED, 409);
      }

      const amountDollars = (reimb.amountCents / 100).toFixed(2);
      await sendMemberEmail(
        reimb,
        "Your reimbursement request has been rejected",
        `<p>Your reimbursement request for <strong>$${amountDollars}</strong> has been rejected.</p>
<p><strong>Description:</strong> ${escapeHtml(reimb.description)}</p>
<p><strong>Reason for rejection:</strong> ${escapeHtml(rejectionReason)}</p>
<p>If you have questions, please contact the treasurer. You may submit a new request at <a href="${appUrl}/members/reimbursements">${appUrl}/members/reimbursements</a>.</p>`,
        "reject",
      );

      return NextResponse.json({ id });
    }

    // ── pay ──────────────────────────────────────────────────────────────────
    const expectedAmountCents: unknown = body?.expectedAmountCents;
    const expectedUpdatedAtRaw: unknown = body?.expectedUpdatedAt;
    if (typeof expectedAmountCents !== "number" || !Number.isInteger(expectedAmountCents)) {
      return json("expectedAmountCents is required and must be an integer", 400);
    }
    const expectedUpdatedAtMs =
      typeof expectedUpdatedAtRaw === "string" ? new Date(expectedUpdatedAtRaw).getTime() : NaN;
    if (Number.isNaN(expectedUpdatedAtMs)) {
      return json("expectedUpdatedAt is required and must be an ISO date string", 400);
    }

    // Stale check, in application code (never SQL timestamp equality).
    if (
      reimb.amountCents !== expectedAmountCents ||
      reimb.updatedAt.getTime() !== expectedUpdatedAtMs
    ) {
      return json(STALE_MESSAGE, 409);
    }

    // Validate required fields
    const fundId = body?.fundId;
    if (!fundId || typeof fundId !== "string") {
      return json("fundId is required", 400);
    }
    const paymentDate = parseIsoDate(body?.paymentDate);
    if (!paymentDate) {
      return json("paymentDate must be a valid date in YYYY-MM-DD format", 400);
    }
    const paymentMethod = body?.paymentMethod;
    if (!isReimbursementPaymentMethod(paymentMethod)) {
      return json(`paymentMethod must be one of: ${REIMBURSEMENT_PAYMENT_METHODS.join(", ")}`, 400);
    }
    const bankAccountId = body?.bankAccountId;
    if (!bankAccountId || typeof bankAccountId !== "string") {
      return json(
        "Reload the page: the payment form now asks which bank account the money came out of.",
        400,
      );
    }
    const checkNumberResult = normalizeCheckNumber(body?.checkNumber);
    if ("error" in checkNumberResult) {
      return json(checkNumberResult.error, 400);
    }
    const rawNote = body?.note;
    const note =
      rawNote && typeof rawNote === "string" ? rawNote.trim().slice(0, NOTE_MAX_LEN) || null : null;

    // Validate the fund exists and is active
    const fundRows = await db
      .select({ id: ledgerFunds.id, entityId: ledgerFunds.entityId, kind: ledgerFunds.kind, isActive: ledgerFunds.isActive })
      .from(ledgerFunds)
      .where(eq(ledgerFunds.id, fundId))
      .limit(1);
    const fund = fundRows[0];
    if (!fund) {
      return json("Fund not found", 404);
    }
    if (!fund.isActive) {
      return json("The specified fund is not active. Please select an active fund.", 400);
    }

    // The account must exist, be active and belong to the fund's entity (R5:
    // validated here on `db`, beside the other validators; the account row is
    // not locked either way, so reading it inside the transaction buys nothing).
    const bankFit = await validateBankAccountForEntity(db, bankAccountId, fund.entityId, {
      requireActive: true,
    });
    if (!bankFit.ok) {
      return json(bankFit.error, 400);
    }

    // categoryId is REQUIRED (B-30, DECISION-061) — a paid reimbursement's
    // transaction must never be born categoryless. Validated identically to the
    // main transaction POST route: exists, fundKind matches, expense-flow.
    const categoryId = body?.categoryId;
    if (!categoryId || typeof categoryId !== "string") {
      return json("categoryId is required", 400);
    }
    const catRows = await db
      .select({ id: ledgerCategories.id, fundKind: ledgerCategories.fundKind, flow: ledgerCategories.flow })
      .from(ledgerCategories)
      .where(eq(ledgerCategories.id, categoryId))
      .limit(1);
    const cat = catRows[0];
    if (!cat) {
      return json("Category not found", 404);
    }
    if (cat.fundKind !== fund.kind) {
      return json("Category does not match fund type", 400);
    }
    if (cat.flow !== "expense") {
      return json("Category flow does not match transaction flow", 400);
    }

    // budgetLineId is OPTIONAL — same server-side link-integrity validation as
    // the main transaction routes (B-30, DECISION-061).
    const rawBudgetLineId = body?.budgetLineId;
    let validatedBudgetLineId: string | null = null;
    if (rawBudgetLineId !== undefined && rawBudgetLineId !== null && rawBudgetLineId !== "") {
      if (typeof rawBudgetLineId !== "string") {
        return json("budgetLineId must be a string", 400);
      }
      const derivedFiscalYear = getFiscalYear(new Date(paymentDate + "T00:00:00"));
      const line = await getBudgetLineForLinkValidation(rawBudgetLineId);
      if (!line) {
        return json("Budget line not found", 404);
      }
      if (
        !isBudgetLinePickValid(line, {
          fundId,
          fiscalYear: derivedFiscalYear,
          categoryId,
        })
      ) {
        return json("This budget line does not match the payment's fund, fiscal year, or category.", 400);
      }
      validatedBudgetLineId = line.id;
    }

    // Atomic DB transaction: insert ledger row + update reimbursement.
    let newTxnId: string | null = null;
    const now = new Date();
    const stamp = reimbursementTransactionStamp(reimb, session.user.id, now);
    const isLegacyApproved = reimb.status === "approved";

    await db.transaction(async (tx) => {
      // R7: lock the request row first (every receipt-set writer locks it first,
      // so lock order is request then children), then re-read the receipt
      // fingerprint as a SEPARATE later statement (a fresh read-committed
      // snapshot sees any committed writer). A change since the handler's read
      // rolls the pay back with the stale 409; nothing is inserted yet.
      const locked = await lockReimbursementRow(tx, id);
      if (!locked) throw new ReimbursementConflictError();
      const fingerprintNow = await getReceiptFingerprint(tx, id);
      if (fingerprintNow !== fingerprintAtRead) throw new ReimbursementConflictError();

      const [newTxn] = await tx
        .insert(ledgerTransactions)
        .values({
          entityId: fund.entityId,
          fundId,
          bankAccountId: bankFit.account.id,
          checkNumber: checkNumberResult.value,
          txnDate: paymentDate,
          flow: "expense",
          amountCents: reimb.amountCents,
          categoryId,
          party: `${reimb.memberFirstName} ${reimb.memberLastName}`.trim(),
          memo: note ?? reimb.description,
          // Carried over from the reimbursement's own member-supplied
          // beneficiaryCause — not newly collected at pay time (B-30).
          beneficiaryCause: reimb.beneficiaryCause ?? null,
          budgetLineId: validatedBudgetLineId,
          paymentMethod,
          // Posted rows never wait (DECISION-106, DECISION-130): the board is
          // emailed after commit when the amount is over the notice threshold,
          // see notifyBoardOfLargePayment() below. The stamp below IS the
          // lock (see reimbursementTransactionStamp): do not remove or null it.
          status: "posted",
          approvedByUserId: stamp.approvedByUserId,
          approvedAt: stamp.approvedAt,
          boardMinute: stamp.boardMinute,
          recordedByUserId: session.user.id,
        })
        .returning({ id: ledgerTransactions.id });

      newTxnId = newTxn.id;

      // Atomic guard: pins status and every value copied onto the transaction
      // (amount, description, cause) to what this handler read, so
      // a member edit between the read and this write cannot post unseen values.
      // No timestamp column appears here (precision trap, see header).
      // Legacy approved rows keep their real reviewer/board history (R-2).
      const updated = await tx
        .update(ledgerReimbursements)
        .set({
          status: "paid",
          paidAt: now,
          ledgerTransactionId: newTxn.id,
          fundId,
          updatedAt: now,
          ...(isLegacyApproved ? {} : { reviewedByUserId: session.user.id, reviewedAt: now }),
        })
        .where(
          and(
            eq(ledgerReimbursements.id, id),
            inArray(ledgerReimbursements.status, [...REIMBURSEMENT_ACTIONABLE_STATUSES]),
            eq(ledgerReimbursements.amountCents, reimb.amountCents),
            eq(ledgerReimbursements.description, reimb.description),
            reimb.beneficiaryCause === null
              ? isNull(ledgerReimbursements.beneficiaryCause)
              : eq(ledgerReimbursements.beneficiaryCause, reimb.beneficiaryCause),
          ),
        )
        .returning({ id: ledgerReimbursements.id });

      if (updated.length === 0) {
        // Status or values changed between our read and this write: roll back.
        throw new ReimbursementConflictError();
      }
    });

    // Large payment notice to the board (DECISION-130): after the commit, before
    // the member email so a slow member send cannot delay it. Isolated: a failed
    // settings read or send yields "failed", never a failed pay.
    let boardNotice: BoardNoticeResult;
    try {
      const settings = await getSettings();
      boardNotice = await notifyBoardOfLargePayment(
        {
          kind: "reimbursement",
          fundId,
          amountCents: reimb.amountCents,
          txnDate: paymentDate,
          party: `${reimb.memberFirstName} ${reimb.memberLastName}`.trim(),
          memo: note ?? reimb.description,
        },
        { thresholdCents: settings.disbApprovalThresholdCents, recordedByUserId: session.user.id },
      );
    } catch (error) {
      console.error("[Ledger email] Large payment notice failed:", error);
      boardNotice = "failed";
    }

    const amountDollars = (reimb.amountCents / 100).toFixed(2);
    await sendMemberEmail(
      reimb,
      `Your reimbursement request has been paid — $${amountDollars}`,
      `<p>Your reimbursement request for <strong>$${amountDollars}</strong> has been paid.</p>
<p><strong>Description:</strong> ${escapeHtml(reimb.description)}</p>
<p><strong>Payment date:</strong> ${paymentDate}</p>
<p>You can view the full history of your requests at <a href="${appUrl}/members/reimbursements">${appUrl}/members/reimbursements</a>.</p>`,
      "pay",
    );

    return NextResponse.json({ id, ledgerTransactionId: newTxnId, boardNotice });
  } catch (error) {
    if (error instanceof ReimbursementConflictError) {
      // Re-read once to pick the right message.
      try {
        const { id } = await params;
        const fresh = await getReimbursementWithMember(id);
        if (fresh?.status === "paid") {
          return json("This reimbursement has already been marked paid", 409);
        }
        if (fresh?.status === "rejected") {
          return json("This reimbursement was rejected and cannot be paid", 409);
        }
      } catch {
        // fall through to the stale message
      }
      return json(STALE_MESSAGE, 409);
    }
    console.error("Error processing reimbursement action:", error);
    return json("Failed to process reimbursement action", 500);
  }
}
