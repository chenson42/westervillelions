/**
 * GET /api/members/reimbursements
 *
 * Returns the signed-in member's own reimbursement list, ordered newest first.
 * Ownership enforced: only rows where submittedByMemberId = session.user.memberId.
 *
 * Gate: session.user.memberId (not null)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * POST /api/members/reimbursements
 *
 * Submits a new reimbursement request. The member does NOT supply a fundId —
 * the treasurer assigns the fund at pay time (DECISION-018 / R-3).
 *
 * Gate: session.user.memberId (not null)
 *
 * Notification (DECISION-106): the Board-position Treasurer is emailed when
 * they hold ledger.record; otherwise (resolver miss, treasurer is the
 * submitter, treasurer lacks ledger.record) every ledger.record holder except
 * the submitter. Tolerant, never fails the 201. Not a durable-claim path.
 *
 * Board notice (2026-12-03): one informational message also goes to the
 * BOARD_EMAIL constant through sendEmail() (never an address from input; no
 * cc/bcc), in its own try so a failure of either email never affects the other
 * or the 201. It asks the board for nothing: the treasurer still pays or
 * rejects (DECISION-106). board@ is a club list, so outside production
 * sendEmail() queues it as blocked_non_production. Not a durable-claim path.
 *
 * Body (SubmitReimbursementRequest, src/lib/reimbursement-receipts.ts):
 * {
 *   amountCents: number;          // > 0 and <= 1_000_000 ($10,000 ceiling), ONE total for the request
 *   description: string;          // required, max 1000 chars
 *   receiptStorageKeys: string[]; // 1 to 20 opaque keys from the upload route, receipts/<uuid>/<name>
 *   beneficiaryCause?: string;    // optional, max 200 chars
 * }
 * A stale browser tab may still send the single legacy `receiptStorageKey`; it is accepted
 * for one release as a one-element list (DECISION-132, B-229 removes it). Every key must
 * already exist in receipt storage (a typo / never-uploaded guard, not a security boundary).
 * The request and its receipts are written in one transaction.
 *
 * Response 201: { id, receiptCount }
 * Response 409: duplicate submission detected (same member, same amount+description within 60s)
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ledgerReimbursements } from "@/lib/db/schema";
import { eq, and, gte } from "drizzle-orm";
import {
  listReimbursementsForMember,
  getEmailsForFeature,
  getReimbursementWithMember,
} from "@/lib/ledger-queries";
import { pickReimbursementNotifyRecipients } from "@/lib/ledger";
import { resolveTreasurer } from "@/lib/board-positions";
import { sendBulkMemberEmail, sendEmail } from "@/lib/email";
import { BOARD_EMAIL } from "@/lib/club-contacts";
import { escapeHtml, getFromEmail, getAppUrl } from "@/lib/email-compose";
import { FEATURES } from "@/lib/permissions";
import { getReceiptStorage } from "@/lib/receipt-storage";
import { parseReceiptKeysInput } from "@/lib/reimbursement-receipt-input";
import { createReimbursementWithReceipts } from "@/lib/ledger-reimbursement-receipts";
import type { SubmitReimbursementResponse } from "@/lib/reimbursement-receipts";

const AMOUNT_MAX = 1_000_000; // $10,000 ceiling for a single reimbursement
const DESC_MAX_LEN = 1000;
const CAUSE_MAX_LEN = 200;

export async function GET(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json(
        { error: "Member account required" },
        { status: 403 },
      );
    }

    // Rows carry `receipts` (id, display name, order, availability) and
    // `receiptCount`; the row type has no storage key (DECISION-132, D4).
    const reimbursements = await listReimbursementsForMember(session.user.memberId);

    return NextResponse.json({ reimbursements });
  } catch (error) {
    console.error("Error listing member reimbursements:", error);
    return NextResponse.json({ error: "Failed to list reimbursements" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.user.memberId) {
      return NextResponse.json(
        { error: "Member account required" },
        { status: 403 },
      );
    }

    const body = await request.json();

    // Validate amountCents
    const { amountCents } = body;
    if (amountCents === undefined || amountCents === null) {
      return NextResponse.json({ error: "amountCents is required" }, { status: 400 });
    }
    if (typeof amountCents !== "number" || !Number.isInteger(amountCents)) {
      return NextResponse.json({ error: "amountCents must be an integer" }, { status: 400 });
    }
    if (amountCents <= 0) {
      return NextResponse.json({ error: "amountCents must be greater than 0" }, { status: 400 });
    }
    if (amountCents > AMOUNT_MAX) {
      return NextResponse.json(
        { error: `amountCents must not exceed ${AMOUNT_MAX} ($10,000)` },
        { status: 400 },
      );
    }

    // Validate description
    const rawDescription = body.description;
    if (!rawDescription || typeof rawDescription !== "string" || !rawDescription.trim()) {
      return NextResponse.json({ error: "description is required" }, { status: 400 });
    }
    const description = rawDescription.trim().slice(0, DESC_MAX_LEN);

    // Validate the receipt keys (1 to 20; legacy single field accepted for one release)
    const parsedKeys = parseReceiptKeysInput(body, { required: true });
    if (!parsedKeys.ok || !parsedKeys.keys) {
      return NextResponse.json(
        { error: parsedKeys.ok ? "Attach at least one receipt." : parsedKeys.error },
        { status: 400 },
      );
    }
    const keys = parsedKeys.keys;

    // Every key must exist in storage: catches a typo or a file that never
    // finished uploading. One batch, key-only query. NOT a security boundary:
    // keys are not bound to the uploader, an unguessable UUID is the protection.
    const present = await getReceiptStorage().existingKeys(keys);
    if (keys.some((k) => !present.has(k))) {
      return NextResponse.json(
        { error: "One of your receipts did not finish uploading. Remove it and attach the file again." },
        { status: 400 },
      );
    }

    // Optional beneficiaryCause
    const rawCause = body.beneficiaryCause;
    const beneficiaryCause =
      rawCause && typeof rawCause === "string" ? rawCause.trim().slice(0, CAUSE_MAX_LEN) || null : null;

    // Duplicate submission guard: same member, same amount+description within 60s
    const sixtySecondsAgo = new Date(Date.now() - 60_000);
    const dupes = await db
      .select({ id: ledgerReimbursements.id })
      .from(ledgerReimbursements)
      .where(
        and(
          eq(ledgerReimbursements.submittedByMemberId, session.user.memberId),
          eq(ledgerReimbursements.amountCents, amountCents),
          eq(ledgerReimbursements.description, description),
          eq(ledgerReimbursements.status, "submitted"),
          gte(ledgerReimbursements.submittedAt, sixtySecondsAgo),
        ),
      )
      .limit(1);

    if (dupes.length > 0) {
      return NextResponse.json(
        { error: "Duplicate submission detected. Please wait before resubmitting." },
        { status: 409 },
      );
    }

    // Insert the request and its receipts in one transaction (emails stay outside).
    const newReimb = await createReimbursementWithReceipts(
      db,
      {
        submittedByMemberId: session.user.memberId,
        submittedByUserId: session.user.id,
        amountCents,
        description,
        beneficiaryCause,
      },
      keys,
    );

    let submitterName = "A member";

    // E-2: Notify the treasurer (fallback: other ledger.record holders) that a
    // request is waiting (DECISION-106). Isolated from the DB write: nothing in
    // here may fail the 201. Not a durable-claim path (no sentAt / unique
    // success row), so sendBulkMemberEmail() is correct. No addresses in logs;
    // they are visible at /admin/email-queue.
    try {
      const row = await getReimbursementWithMember(newReimb.id);
      if (row) {
        submitterName = `${row.memberFirstName} ${row.memberLastName}`.trim() || "A member";
      }
      const [treasurer, recordHolderEmails] = await Promise.all([
        resolveTreasurer(),
        getEmailsForFeature(FEATURES.LEDGER_RECORD),
      ]);
      const pick = pickReimbursementNotifyRecipients({
        treasurer,
        recordHolderEmails,
        submitterEmail: session.user.email ?? "",
        submitterMemberId: session.user.memberId,
      });

      if (pick.reason !== "treasurer") {
        console.warn("[Reimbursement notify] fallback recipients", {
          reimbursementId: newReimb.id,
          reason: pick.reason,
        });
      }

      if (pick.recipients.length === 0) {
        console.error("[Reimbursement notify] no recipients", {
          reimbursementId: newReimb.id,
          reason: pick.reason,
        });
      } else {
        const fromEmail = getFromEmail();
        const amountDollars = (amountCents / 100).toFixed(2);
        const appUrl = getAppUrl();

        // escapeHtml() on every member-supplied field (submitter name,
        // description, cause) — an omitted escaper copy once sent member text
        // unescaped into a board-wide email (CLAUDE.md, Duplication Is a Review
        // Finding). amountDollars and appUrl are codebase-derived (toFixed(2)
        // and an env var), so they are deliberately NOT escaped: escaping would
        // double-encode legitimate punctuation, per html-escape.ts's own note.
        const reimbursementHtml = `<p>${escapeHtml(submitterName)} has submitted a reimbursement request that is waiting for your review.</p>
<ul>
  <li><strong>Submitted by:</strong> ${escapeHtml(submitterName)}</li>
  <li><strong>Amount:</strong> $${amountDollars}</li>
  <li><strong>Receipts:</strong> ${keys.length} attached</li>
  <li><strong>Description:</strong> ${escapeHtml(description)}</li>
  ${beneficiaryCause ? `<li><strong>Cause:</strong> ${escapeHtml(beneficiaryCause)}</li>` : ""}
</ul>
<p>Review the request, then mark it paid or reject it, at <a href="${appUrl}/admin/ledger/reimbursements">${appUrl}/admin/ledger/reimbursements</a>.</p>`;

        // sendBulkMemberEmail() for one or many recipients: one code path, one
        // email per recipient, never a hand-rolled loop.
        const { results } = await sendBulkMemberEmail({
          from: fromEmail,
          subject: `New reimbursement request — $${amountDollars}`,
          recipients: pick.recipients.map((email) => ({ to: email, html: reimbursementHtml })),
        });
        // sendBulkMemberEmail() does not throw on provider failure: it returns
        // results[] with success:false. Blocked non-production sends return
        // success:true and are correctly not warnings.
        const failed = results.filter((r) => !r.success).length;
        if (failed > 0) {
          console.warn("[Reimbursement notify] send failed", {
            reimbursementId: newReimb.id,
            reason: pick.reason,
            failed,
            total: results.length,
          });
        }
      }
    } catch (e) {
      console.warn("[Reimbursement notify] threw", {
        reimbursementId: newReimb.id,
        message: e instanceof Error ? e.message : String(e),
      });
    }

    // Board notice: informational, one message to the board list. Its own try,
    // after the treasurer email, so neither can stop the other or the 201.
    // escapeHtml() on every member-supplied field, as above.
    try {
      const amountDollars = (amountCents / 100).toFixed(2);
      const appUrl = getAppUrl();
      const boardHtml = `<p>${escapeHtml(submitterName)} has submitted a reimbursement request.</p>
<ul>
  <li><strong>Submitted by:</strong> ${escapeHtml(submitterName)}</li>
  <li><strong>Amount:</strong> $${amountDollars}</li>
  <li><strong>Receipts:</strong> ${keys.length} attached</li>
  <li><strong>Description:</strong> ${escapeHtml(description)}</li>
  ${beneficiaryCause ? `<li><strong>Cause:</strong> ${escapeHtml(beneficiaryCause)}</li>` : ""}
</ul>
<p>This is for your information; no action is needed from the board. The treasurer pays or rejects the request, and paid requests are listed at <a href="${appUrl}/admin/ledger/reimbursements">${appUrl}/admin/ledger/reimbursements</a>.</p>`;
      const boardResult = await sendEmail({
        to: BOARD_EMAIL,
        from: getFromEmail(),
        subject: `Reimbursement request submitted — $${amountDollars}`,
        html: boardHtml,
      });
      if (!boardResult.success) {
        console.error("[Reimbursement notify] board notice failed", {
          reimbursementId: newReimb.id,
        });
      }
    } catch (e) {
      console.error("[Reimbursement notify] board notice threw", {
        reimbursementId: newReimb.id,
        message: e instanceof Error ? e.message : String(e),
      });
    }

    const response: SubmitReimbursementResponse = { id: newReimb.id, receiptCount: keys.length };
    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    console.error("Error creating reimbursement:", error);
    return NextResponse.json({ error: "Failed to submit reimbursement" }, { status: 500 });
  }
}
