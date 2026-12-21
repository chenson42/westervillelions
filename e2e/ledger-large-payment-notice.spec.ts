import { test, expect, type APIRequestContext, type BrowserContext } from "@playwright/test";
import { and, eq, inArray, like, notInArray } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  emailQueue,
  ledgerAuditLog,
  ledgerCategories,
  ledgerReimbursementReceipts,
  ledgerReimbursements,
  ledgerSettings,
  ledgerTransactions,
  members,
  users,
} from "../src/lib/db/schema";
import { loadXmIds, todayIso, type XmIds } from "./helpers/cross-entity-move-fixtures";
import { signInAsAdmin } from "./helpers/auth";

/**
 * Large payments notify the board instead of waiting for approval (DECISION-130).
 * docs/work-log/2026-11-21-large-payment-notification.md, Phase 5.
 *
 * What this commemorates (regressions to keep out):
 *  - an expense, Transfer, itemized sweep or paid reimbursement over the notice
 *    threshold posts at once (never `pending`), carries NO approval stamp, and
 *    queues exactly ONE email_queue row addressed to board@westervillelions.org.
 *    Outside production that row is `blocked_non_production`: this spec asserts the
 *    queued row and never a real send, and board@ is never in EMAIL_DEV_ALLOWLIST.
 *  - the comparison is strictly "more than": an amount equal to the threshold
 *    queues nothing, threshold + 1 queues one.
 *  - a free-text payee reaches the body escaped and never the subject.
 *  - the old Approvals page 307s to /admin/ledger (not a bare 404, not a sign-in
 *    bounce) and the approve / reject / cosign routes no longer exist (404).
 *
 * The sweep case lives in ledger-sweep-batch-api.spec.ts and ledger-sweep-builder.spec.ts.
 *
 * Fixtures are direct DB inserts and API calls on the dev DB (`DATABASE_URL`,
 * never prod), tagged "QATEST E2E Large Payment"; the reimbursement member is
 * example.invalid. Cleanup deletes the tagged rows and only the email_queue rows
 * newer than the baseline. Serial, one worker (see playwright.config.ts).
 */

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const TAG = "QATEST E2E Large Payment";
const BOARD = "board@westervillelions.org";
const MEMBER_EMAIL = "qa-large-payment-member@example.invalid";
const SCRIPT_PAYEE = `${TAG} <script>alert(1)</script>`;
const T = "/api/admin/ledger/transactions";
const NOTICE_SUBJECT = /^Large payment recorded - \$[\d,]+\.\d{2}$/;

let x: XmIds;
let thresholdCents = 0;
let adminCtx: BrowserContext;
let api: APIRequestContext;
let emailBaseline: string[] = [];
let expenseCategoryId: string | null = null;
let memberId = "";
let memberUserId = "";

async function queueIds(): Promise<string[]> {
  return (await db.select({ id: emailQueue.id }).from(emailQueue)).map((r) => r.id);
}

/** Notices queued after `before` was read (serial run: nothing else queues one meanwhile). */
async function noticesSince(before: string[]) {
  return (await db.select().from(emailQueue)).filter(
    (q) => !before.includes(q.id) && q.subject.startsWith("Large payment recorded"),
  );
}

async function cleanup(): Promise<void> {
  const rows = await db
    .select({ id: ledgerTransactions.id })
    .from(ledgerTransactions)
    .where(like(ledgerTransactions.party, `${TAG}%`));
  const memoRows = await db
    .select({ id: ledgerTransactions.id })
    .from(ledgerTransactions)
    .where(like(ledgerTransactions.memo, `${TAG}%`));
  const txnIds = [...new Set([...rows, ...memoRows].map((r) => r.id))];
  await db.delete(ledgerReimbursements).where(like(ledgerReimbursements.description, `${TAG}%`));
  if (txnIds.length > 0) {
    await db.delete(ledgerAuditLog).where(inArray(ledgerAuditLog.targetTransactionId, txnIds));
    await db.delete(ledgerTransactions).where(inArray(ledgerTransactions.id, txnIds));
  }
  await db.delete(users).where(eq(users.email, MEMBER_EMAIL));
  await db.delete(members).where(eq(members.email, MEMBER_EMAIL));
  if (emailBaseline.length > 0) {
    const fresh = await db
      .select({ id: emailQueue.id, subject: emailQueue.subject, to: emailQueue.to })
      .from(emailQueue)
      .where(notInArray(emailQueue.id, emailBaseline));
    const ours = fresh
      .filter((q) => q.subject.startsWith("Large payment recorded") || q.to === MEMBER_EMAIL)
      .map((q) => q.id);
    if (ours.length > 0) await db.delete(emailQueue).where(inArray(emailQueue.id, ours));
  }
}

const expenseBody = (amountCents: number, extra: Record<string, unknown> = {}) => ({
  entityId: x.clubEntityId,
  fundId: x.adminFundId,
  txnDate: todayIso(),
  flow: "expense",
  amountCents,
  categoryId: expenseCategoryId,
  party: `${TAG} Vendor`,
  memo: `${TAG} memo`,
  paymentMethod: "check",
  bankAccountId: x.adminBankId,
  ...extra,
});

const transferBody = (amountCents: number) => ({
  transfer: true,
  sourceFundId: x.adminFundId,
  destFundId: x.adminFundId,
  sourceBankAccountId: x.adminBankId,
  destBankAccountId: x.pettyCashBankId,
  txnDate: todayIso(),
  amountCents,
  memo: `${TAG} transfer`,
});

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  x = await loadXmIds();
  emailBaseline = await queueIds();
  await cleanup();
  thresholdCents = (await db.select().from(ledgerSettings))[0].disbApprovalThresholdCents;
  expenseCategoryId =
    (
      await db
        .select({ id: ledgerCategories.id })
        .from(ledgerCategories)
        .where(
          and(
            eq(ledgerCategories.entityId, x.clubEntityId),
            eq(ledgerCategories.fundKind, "administrative"),
            eq(ledgerCategories.flow, "expense"),
            eq(ledgerCategories.isActive, true),
          ),
        )
        .limit(1)
    )[0]?.id ?? null;
  adminCtx = await browser.newContext();
  const page = await adminCtx.newPage();
  await signInAsAdmin(page);
  await page.close();
  api = adminCtx.request;
});

test.afterAll(async () => {
  await adminCtx?.close();
  await cleanup();
});

test.describe("large payment notice (DECISION-130)", () => {
  test("should post an expense over the threshold at once and queue exactly one blocked notice to board@ with the payee escaped and absent from the subject", async () => {
    const before = await queueIds();

    const res = await api.post(T, { data: expenseBody(thresholdCents + 12_345, { party: SCRIPT_PAYEE }) });

    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    expect(body.boardNotice).toBe("queued");
    expect(body.status, "the response no longer carries a status").toBeUndefined();
    const row = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, body.id)))[0];
    expect(row.status).toBe("posted");
    expect(row.approvedAt, "no approval stamp on a new row").toBeNull();
    expect(row.approvedByUserId).toBeNull();

    const notices = await noticesSince(before);
    expect(notices).toHaveLength(1);
    const [n] = notices;
    expect(n.to).toBe(BOARD);
    expect(n.status, "never a real send outside production").toBe("blocked_non_production");
    expect(n.cc ?? null).toBeNull();
    expect(n.bcc ?? null).toBeNull();
    expect(n.subject).toMatch(NOTICE_SUBJECT);
    expect(n.subject, "free text never reaches the subject").not.toContain(TAG);
    expect(n.html).toContain("&lt;script&gt;");
    expect(n.html, "the payee is escaped, never raw").not.toContain("<script>");
    expect(n.html).toContain("Recorded and posted. No approval is needed.");
    expect(n.html).not.toMatch(/\/admin\/ledger\/approvals|\?txn=/);
  });

  test("should queue nothing for an expense exactly at the threshold and one notice at threshold plus one cent", async () => {
    const before = await queueIds();

    const atThreshold = await api.post(T, { data: expenseBody(thresholdCents) });

    expect(atThreshold.status(), await atThreshold.text()).toBe(201);
    expect((await atThreshold.json()).boardNotice).toBe("not_needed");
    expect(await noticesSince(before)).toHaveLength(0);

    const justOver = await api.post(T, { data: expenseBody(thresholdCents + 1) });

    expect(justOver.status(), await justOver.text()).toBe(201);
    expect((await justOver.json()).boardNotice).toBe("queued");
    expect(await noticesSince(before)).toHaveLength(1);
  });

  test("should queue nothing for an income transaction over the threshold, because income is not a payment — regression for the unconditional notifier call", async () => {
    const before = await queueIds();

    const res = await api.post(T, {
      data: {
        entityId: x.foundationEntityId,
        fundId: x.charitableFundId,
        txnDate: todayIso(),
        flow: "income",
        amountCents: thresholdCents + 50_000,
        categoryId: x.foundationPublicDonationsId,
        party: `${TAG} Donor`,
        memo: `${TAG} income memo`,
        bankAccountId: x.foundationBankId,
      },
    });

    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    expect(body.boardNotice).toBe("not_needed");
    expect(await noticesSince(before), "a gift is not a large payment").toHaveLength(0);
    const row = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, body.id)))[0];
    expect(row.status).toBe("posted");
  });

  test("should post a Transfer over the threshold with both legs posted and unstamped and queue exactly one notice for the pair", async () => {
    const before = await queueIds();

    const res = await api.post(T, { data: transferBody(thresholdCents + 777) });

    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    expect(body.boardNotice).toBe("queued");
    expect(body.status).toBeUndefined();
    const legs = await db
      .select()
      .from(ledgerTransactions)
      .where(eq(ledgerTransactions.transferGroupId, body.transferGroupId));
    expect(legs).toHaveLength(2);
    expect(legs.every((l) => l.status === "posted" && l.approvedAt === null)).toBe(true);

    const notices = await noticesSince(before);
    expect(notices, "one email for the pair, not one per leg").toHaveLength(1);
    expect(notices[0].to).toBe(BOARD);
    expect(notices[0].status).toBe("blocked_non_production");
    expect(notices[0].html).toContain("A transfer of");
    expect(notices[0].html, "a transfer names no payee").not.toContain("Payee");
  });

  test("should queue nothing for a Transfer exactly at the threshold", async () => {
    const before = await queueIds();

    const res = await api.post(T, { data: transferBody(thresholdCents) });

    expect(res.status(), await res.text()).toBe(201);
    expect((await res.json()).boardNotice).toBe("not_needed");
    expect(await noticesSince(before)).toHaveLength(0);
  });

  test("should post a paid reimbursement over the threshold and queue one notice naming the member as payee, and none at the threshold", async () => {
    test.skip(!expenseCategoryId, "needs an active Club Administrative expense category on this database");
    memberId = (
      await db.insert(members).values({ firstName: "QATEST", lastName: "LargePayment", email: MEMBER_EMAIL }).returning({ id: members.id })
    )[0].id;
    memberUserId = (
      await db.insert(users).values({ email: MEMBER_EMAIL, memberId }).returning({ id: users.id })
    )[0].id;
    const seed = async (cents: number) => {
      const row = (
        await db
          .insert(ledgerReimbursements)
          .values({
            submittedByMemberId: memberId,
            submittedByUserId: memberUserId,
            amountCents: cents,
            description: `${TAG} reimbursement ${cents}`,
            status: "submitted",
          })
          .returning()
      )[0];
      // DECISION-132: the receipt is a child row (the legacy column is unread).
      await db.insert(ledgerReimbursementReceipts).values({
        reimbursementId: row.id,
        storageKey: "e2e-qa-large-payment/placeholder",
        sortOrder: 0,
      });
      return row;
    };
    const pay = (r: { id: string; amountCents: number; updatedAt: Date }) =>
      api.patch(`/api/admin/ledger/reimbursements/${r.id}`, {
        data: {
          action: "pay",
          fundId: x.adminFundId,
          categoryId: expenseCategoryId,
          paymentDate: todayIso(),
          paymentMethod: "check",
          bankAccountId: x.adminBankId,
          expectedAmountCents: r.amountCents,
          expectedUpdatedAt: r.updatedAt.toISOString(),
        },
      });

    const big = await seed(thresholdCents + 4_321);
    const before = await queueIds();
    const res = await pay(big);

    expect(res.status(), await res.text()).toBe(200);
    const body = await res.json();
    expect(body.boardNotice).toBe("queued");
    const txn = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, body.ledgerTransactionId)))[0];
    expect(txn.status).toBe("posted");
    const notices = await noticesSince(before);
    expect(notices).toHaveLength(1);
    expect(notices[0].to).toBe(BOARD);
    expect(notices[0].status).toBe("blocked_non_production");
    expect(notices[0].html).toContain("QATEST LargePayment");
    expect(notices[0].subject).toMatch(NOTICE_SUBJECT);

    const atThreshold = await seed(thresholdCents);
    const beforeSmall = await queueIds();
    const small = await pay(atThreshold);

    expect(small.status(), await small.text()).toBe(200);
    expect((await small.json()).boardNotice).toBe("not_needed");
    expect(await noticesSince(beforeSmall)).toHaveLength(0);
  });

  test("should 307 the old Approvals page and its deep links to /admin/ledger for a signed-out visitor, ahead of any sign-in bounce", async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL: baseURL ?? "http://localhost:3000" });

    for (const path of ["/admin/ledger/approvals", "/admin/ledger/approvals?txn=x", "/admin/ledger/approvals/anything"]) {
      const res = await anon.get(path, { maxRedirects: 0 });

      expect(res.status(), path).toBe(307);
      const location = res.headers()["location"] ?? "";
      // Next carries the query string across (observed: `?txn=x` survives); it is harmless on the Ledger page.
      expect(location.split("?")[0], path).toMatch(/\/admin\/ledger$/);
      expect(location, "not a sign-in bounce").not.toContain("signin");
    }
    await anon.dispose();
  });

  test("should 307 the old Approvals page for a signed-in admin too, and land on the Ledger overview", async () => {
    const res = await api.get("/admin/ledger/approvals?txn=x", { maxRedirects: 0 });

    expect(res.status()).toBe(307);
    expect((res.headers()["location"] ?? "").split("?")[0]).toMatch(/\/admin\/ledger$/);
  });

  test("should answer 404 to the removed approve, reject and cosign routes", async () => {
    const ghost = "11111111-1111-4111-8111-111111111111";

    for (const action of ["approve", "reject", "cosign"]) {
      const res = await api.post(`${T}/${ghost}/${action}`, { data: { boardMinute: "x", reason: "A reason long enough" } });

      expect(res.status(), action).toBe(404);
    }
  });

  test("should refuse an attempt to choose the notice recipient through settings", async () => {
    const before = (await db.select().from(ledgerSettings))[0];

    const res = await api.patch("/api/admin/ledger/settings", { data: { boardEmail: "someone@example.invalid", recipient: "someone@example.invalid" } });

    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
    const after = (await db.select().from(ledgerSettings))[0];
    expect(after.disbApprovalThresholdCents).toBe(before.disbApprovalThresholdCents);
  });
});
