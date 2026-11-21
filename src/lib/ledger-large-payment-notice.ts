/**
 * The one place a "large payment recorded" notice is decided, composed and
 * sent to the board (DECISION-130). It replaced the per-approver "pending your
 * approval" email: nothing waits for approval any more.
 *
 * - The threshold comparison happens once, here, through
 *   `exceedsNoticeThreshold()` (strictly greater; 0 notifies on everything).
 *   Callers pass `thresholdCents` and never write the `>` themselves.
 * - One message to the `BOARD_EMAIL` constant through `sendEmail()`. Never an
 *   address from input, settings or env; no cc, bcc or reply-to; not a member
 *   bulk send. board@ is a club distribution list, so `sendEmail()` refuses it
 *   outside production (queued as `blocked_non_production`, still `success`).
 * - Best effort and isolated: it NEVER throws and is called only AFTER the
 *   write has committed, never inside `db.transaction`. Failures are logged
 *   with `console.error` (a silent catch hid a dead path on 2026-10-10).
 * - Not a durable-claim path: nothing records "notified" or "sent". The return
 *   value is shown to the recorder and thrown away. Adding a column or row
 *   that says the notice went out would trigger the durable-claim exception
 *   (DECISION-102/103) and require sendEmailForDurableClaim().
 *
 * Server-only (reads the database for fund, entity and recorder names).
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { ledgerEntities, ledgerFunds, users } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email";
import { BOARD_EMAIL } from "@/lib/club-contacts";
import {
  getFromEmail,
  buildLargePaymentNoticeHtml,
  buildLargePaymentRegisterUrl,
  buildLargePaymentSubject,
} from "@/lib/email-compose";
import { exceedsNoticeThreshold, type BoardNoticeResult } from "@/lib/ledger-board-notice";

export type LargePaymentNoticeInput =
  | { kind: "expense"; fundId: string; amountCents: number; txnDate: string; party: string | null; memo: string | null }
  | { kind: "reimbursement"; fundId: string; amountCents: number; txnDate: string; party: string; memo: string | null }
  | { kind: "transfer"; sourceFundId: string; destFundId: string; amountCents: number; txnDate: string; memo: string | null }
  // No party, memo or donor key exists in this member of the union.
  | { kind: "sweep_batch"; sourceFundId: string; destFundId: string; totalCents: number; count: number; sweepDate: string };

export interface LargePaymentNoticeContext {
  thresholdCents: number;
  recordedByUserId: string;
}

function noticeAmountCents(input: LargePaymentNoticeInput): number {
  return input.kind === "sweep_batch" ? input.totalCents : input.amountCents;
}

/** The fund whose register the link opens (the source fund for a pair or batch). */
function linkFundId(input: LargePaymentNoticeInput): string {
  return input.kind === "transfer" || input.kind === "sweep_batch" ? input.sourceFundId : input.fundId;
}

async function resolveNames(fundIds: string[], userId: string) {
  const fundRows = await db
    .select({ id: ledgerFunds.id, name: ledgerFunds.name, slug: ledgerFunds.slug, entitySlug: ledgerEntities.slug })
    .from(ledgerFunds)
    .innerJoin(ledgerEntities, eq(ledgerEntities.id, ledgerFunds.entityId))
    .where(inArray(ledgerFunds.id, fundIds));
  const [recorder] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
  const byId = new Map(fundRows.map((f) => [f.id, f]));
  return { byId, recordedBy: recorder?.name ?? null };
}

export async function notifyBoardOfLargePayment(
  input: LargePaymentNoticeInput,
  ctx: LargePaymentNoticeContext,
): Promise<BoardNoticeResult> {
  if (!exceedsNoticeThreshold(noticeAmountCents(input), ctx.thresholdCents)) return "not_needed";
  try {
    const fundIds =
      input.kind === "transfer" || input.kind === "sweep_batch"
        ? [input.sourceFundId, input.destFundId]
        : [input.fundId];
    const { byId, recordedBy } = await resolveNames(fundIds, ctx.recordedByUserId);
    const linkFund = byId.get(linkFundId(input));
    if (!linkFund) throw new Error("fund not found for large payment notice");
    const registerUrl = buildLargePaymentRegisterUrl(linkFund.entitySlug, linkFund.slug);

    let html: string;
    if (input.kind === "transfer" || input.kind === "sweep_batch") {
      const source = byId.get(input.sourceFundId);
      const dest = byId.get(input.destFundId);
      if (!source || !dest) throw new Error("fund not found for large payment notice");
      html =
        input.kind === "transfer"
          ? buildLargePaymentNoticeHtml({
              kind: "transfer",
              amountCents: input.amountCents,
              txnDate: input.txnDate,
              memo: input.memo,
              sourceFundName: source.name,
              destFundName: dest.name,
              recordedBy,
              registerUrl,
            })
          : buildLargePaymentNoticeHtml({
              kind: "sweep_batch",
              totalCents: input.totalCents,
              count: input.count,
              sweepDate: input.sweepDate,
              sourceFundName: source.name,
              destFundName: dest.name,
              recordedBy,
              registerUrl,
            });
    } else {
      html = buildLargePaymentNoticeHtml({
        kind: input.kind,
        amountCents: input.amountCents,
        txnDate: input.txnDate,
        party: input.party,
        memo: input.memo,
        fundName: linkFund.name,
        recordedBy,
        registerUrl,
      });
    }

    const result = await sendEmail({
      to: BOARD_EMAIL,
      from: getFromEmail(),
      subject: buildLargePaymentSubject(noticeAmountCents(input)),
      html,
    });
    if (!result.success) {
      console.error("[Ledger email] Large payment notice failed:", result.error);
      return "failed";
    }
    return "queued";
  } catch (error) {
    console.error("[Ledger email] Large payment notice failed:", error);
    return "failed";
  }
}
