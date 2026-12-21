import { test, expect, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { and, eq, gte, inArray, like, notInArray, sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  emailQueue,
  ledgerAuditLog,
  ledgerBankAccounts,
  ledgerCategories,
  ledgerSettings,
  ledgerSweepCloseouts,
  ledgerTransactions,
  roles,
  userRoles,
  users,
} from "../src/lib/db/schema";
import { loadXmIds, todayIso, type XmIds } from "./helpers/cross-entity-move-fixtures";
import { signInAsAdmin } from "./helpers/auth";

/**
 * The sweep builder UI (B-172 Increment 2b, pass 1).
 * docs/work-log/2026-10-17-itemized-sweep-inc2b-sweep-batch-ui.md.
 *
 * Covers: a record user's select, review and post (always posts now; over the
 * notice threshold the board@ email is queued, DECISION-130); select-and-confirm
 * (DECISION-133): nothing is typed, only bank-confirmed gifts are listed (an unmatched
 * gift waits under Held back), a sweep that takes Public Funds below zero shows a signed
 * amber alert and a confirm sentence and still posts, and the done screen gives the bank
 * transfer instructions with a Copy amount button and a way to open the batch; a future
 * date is refused; `?sweep=` preselects; a prior-year gift needs no reason; a manage user
 * marks and unmarks a closeout; a user without `ledger.record` is redirected; 360px has no
 * horizontal page scroll on the list, the review or the done screen.
 *
 * Fixtures are direct DB inserts on the dev DB (never prod), tagged
 * "QATEST E2E Sweep Builder"; the one extra user is example.invalid. A batch over
 * the notice threshold queues a board@ mail that is `blocked_non_production`
 * (never a real send); the new ones are deleted in cleanup. Serial, one worker (see playwright.config.ts).
 */

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const TAG = "QATEST E2E Sweep Builder";
const PASSWORD = "E2eSweepBuilder!2026";
const VIEWONLY = { email: "qa-sweepbuilder-viewonly@example.invalid", name: "QA Builder ViewOnly" };

let x: XmIds;
let adminId = "";
let thresholdCents = 0;
let giftDate = "";
let startedAt = new Date();
let emailBaseline: string[] = [];
let mirroredCategoryId: string | null = null;
let seq = 0;

async function cleanup(): Promise<void> {
  const copies = await db
    .select({ leg: ledgerTransactions.sweepLegTxnId })
    .from(ledgerTransactions)
    .where(and(like(ledgerTransactions.memo, `${TAG}%`), sql`${ledgerTransactions.sweepLegTxnId} is not null`));
  const legs = [...new Set(copies.map((c) => c.leg).filter((v): v is string => !!v))];
  const gifts = await db.select({ id: ledgerTransactions.id }).from(ledgerTransactions).where(like(ledgerTransactions.memo, `${TAG}%`));
  if (gifts.length > 0) {
    await db.delete(ledgerSweepCloseouts).where(inArray(ledgerSweepCloseouts.txnId, gifts.map((g) => g.id)));
  }
  await db.delete(ledgerAuditLog).where(and(like(ledgerAuditLog.action, "sweep_%"), gte(ledgerAuditLog.createdAt, startedAt)));
  await db.delete(ledgerTransactions).where(and(like(ledgerTransactions.memo, `${TAG}%`), sql`${ledgerTransactions.sweptFromTxnId} is not null`));
  if (legs.length > 0) await db.delete(ledgerTransactions).where(inArray(ledgerTransactions.id, legs));
  await db.delete(ledgerTransactions).where(like(ledgerTransactions.memo, `${TAG}%`));
  const fx = await db.select({ id: users.id }).from(users).where(eq(users.email, VIEWONLY.email));
  if (fx.length > 0) {
    await db.delete(userRoles).where(inArray(userRoles.userId, fx.map((u) => u.id)));
    await db.delete(users).where(inArray(users.id, fx.map((u) => u.id)));
  }
  const queued = emailBaseline.length > 0
    ? await db.select({ id: emailQueue.id, subject: emailQueue.subject }).from(emailQueue).where(notInArray(emailQueue.id, emailBaseline))
    : [];
  const ours = queued.filter((q) => q.subject.startsWith("Large payment recorded")).map((q) => q.id);
  if (ours.length > 0) await db.delete(emailQueue).where(inArray(emailQueue.id, ours));
}

/**
 * Public Funds gifts. A gift is sweepable only when its deposit is in the bank
 * (DECISION-133), and the legacy reconcile toggle counts, so the default is reconciled;
 * `inBank: false` is an unmatched gift that waits under Held back.
 */
async function gifts(
  n: number,
  cents: number,
  opts: { date?: string; inBank?: boolean } = {},
): Promise<{ ids: string[]; total: number }> {
  const rows = await db
    .insert(ledgerTransactions)
    .values(
      Array.from({ length: n }, (_, i) => ({
        entityId: x.clubEntityId,
        fundId: x.activityFundId,
        bankAccountId: x.adminBankId,
        txnDate: opts.date ?? giftDate,
        flow: "income",
        amountCents: cents + i,
        categoryId: mirroredCategoryId,
        party: `${TAG} Donor ${++seq}`,
        memo: `${TAG} gift ${seq}`,
        status: "posted",
        recordedByUserId: adminId,
        ...(opts.inBank === false ? {} : { reconciled: true, reconciledAt: new Date() }),
      })),
    )
    .returning({ id: ledgerTransactions.id, amountCents: ledgerTransactions.amountCents });
  return { ids: rows.map((r) => r.id), total: rows.reduce((s, r) => s + r.amountCents, 0) };
}


async function review(page: Page, ids: string[]) {
  await page.goto(`/admin/ledger/sweep?sweep=${ids.join(",")}`);
  await expect(page.getByText(`${ids.length} ${ids.length === 1 ? "gift" : "gifts"} selected`).first()).toBeVisible();
  await page.getByRole("button", { name: "Review sweep" }).click();
  await expect(page.getByRole("heading", { name: "Review the sweep" })).toBeVisible();
  await expect(page.getByText("Checking the gifts…")).toHaveCount(0);
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  startedAt = new Date(Date.now() - 1000);
  x = await loadXmIds();
  adminId = x.adminUserId;
  emailBaseline = (await db.select({ id: emailQueue.id }).from(emailQueue)).map((r) => r.id);
  await cleanup();
  const settings = (await db.select().from(ledgerSettings))[0];
  thresholdCents = settings.disbApprovalThresholdCents;
  const d = new Date(todayIso() + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  giftDate = d.toISOString().slice(0, 10);
  const cat = x.clubActivityPublicDonationsId
    ? (await db.select().from(ledgerCategories).where(eq(ledgerCategories.id, x.clubActivityPublicDonationsId)))[0]
    : undefined;
  mirroredCategoryId = cat?.mirrorsCategoryId ? cat.id : null;
});

test.afterAll(async () => {
  await cleanup();
});

test.describe("sweep builder (Increment 2b)", () => {
  test.beforeEach(({}, info) => {
    info.skip(!mirroredCategoryId, "needs a Club Public donations category with a Foundation counterpart on this database");
  });

  test("should explain that gifts are waiting for their bank deposit when no gift is ready (empty state b)", async ({ page }) => {
    await signInAsAdmin(page);
    await gifts(1, 1_000, { inBank: false });
    await page.goto("/admin/ledger/sweep");
    await expect(page.getByRole("heading", { name: "Gifts ready to sweep" })).toBeVisible();
    test.skip((await page.getByText(/^Select all \d+ gifts?$/).count()) > 0, "this database has other gifts that are ready to sweep, so the empty state cannot show");

    await expect(page.getByText(/waiting for (its|their) bank deposit to be matched\. Match (it|them) in bank reconciliation, then come back\./)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open bank reconciliation" }).first()).toBeVisible();
  });

  test("should preselect from ?sweep=, review, and post a small batch right away", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(2, 1_000);
    await review(page, g.ids);

    // Nothing is typed any more: Post is available as soon as the review loads.
    await expect(page.getByText("post right away").first()).toBeVisible();
    await expect(page.locator("#sweep-bank-amount, #sweep-board-minute, #sweep-prior-year-reason")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Post sweep" })).toBeEnabled();

    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });

    const copies = await db.select().from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids));
    expect(copies).toHaveLength(2);
    const leg = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, copies[0].sweepLegTxnId!)))[0];
    expect(leg.status).toBe("posted");
    expect(leg.amountCents).toBe(g.total);
  });

  test("should post a batch over the notice threshold at once and tell the recorder the board was notified", async ({ page }) => {
    await signInAsAdmin(page);
    const queueBefore = (await db.select({ id: emailQueue.id }).from(emailQueue)).map((r) => r.id);
    const each = Math.floor(thresholdCents / 2) + 100;
    const g = await gifts(2, each);
    await review(page, g.ids);
    await expect(page.getByText("the board is emailed").first()).toBeVisible();
    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText("Sent to the board for approval")).toHaveCount(0);
    const copies = await db.select().from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids));
    expect(copies).toHaveLength(2);
    expect(copies.every((c) => c.status === "posted")).toBe(true);
    const leg = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, copies[0].sweepLegTxnId!)))[0];
    expect(leg.status).toBe("posted");
    expect(leg.approvedAt, "no approval stamp on a new row").toBeNull();

    // Exactly one notice, to board@, queued and blocked (never a real send outside production).
    const queued = (await db.select().from(emailQueue)).filter(
      (q) => !queueBefore.includes(q.id) && q.subject.startsWith("Large payment recorded"),
    );
    expect(queued).toHaveLength(1);
    expect(queued[0].to).toBe("board@westervillelions.org");
    expect(queued[0].status).toBe("blocked_non_production");
    expect(queued[0].html).not.toContain(`${TAG} Donor`);
    expect(queued[0].html).not.toContain(`${TAG} gift`);
  });

  test("should send exactly one create when Post is double-clicked, and never read as a failure", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(2, 1_000);
    const creates: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && new URL(req.url()).pathname === "/api/admin/ledger/sweep-batches") creates.push(req.url());
    });
    await review(page, g.ids);
    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).dblclick();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });
    expect(creates).toHaveLength(1);
    const copies = await db.select().from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids));
    expect(copies).toHaveLength(2);
    await expect(page.getByText(/failed|could not/i)).toHaveCount(0);
  });

  test("should write nothing and say so when a counterpart changes between review and Post (B7)", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(1, 1_000);
    const own = (await db.select().from(ledgerCategories).where(eq(ledgerCategories.id, mirroredCategoryId!)))[0];
    const other = (
      await db
        .select()
        .from(ledgerCategories)
        .where(
          and(
            eq(ledgerCategories.entityId, x.foundationEntityId),
            eq(ledgerCategories.flow, "income"),
            eq(ledgerCategories.isActive, true),
            sql`${ledgerCategories.id} <> ${own.mirrorsCategoryId}`,
          ),
        )
    )[0];
    test.skip(!other, "needs a second active Foundation income category");
    await review(page, g.ids);
    await db.update(ledgerCategories).set({ mirrorsCategoryId: other.id }).where(eq(ledgerCategories.id, own.id));
    try {
      await page.getByRole("button", { name: "Post sweep" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
      await expect(page.getByText("The list changed while you were reviewing. Check it and post again.")).toBeVisible({ timeout: 60_000 });
      const written = await db.select({ id: ledgerTransactions.id }).from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids));
      expect(written).toHaveLength(0);
      await expect(page.getByText(other.name).first()).toBeVisible();
    } finally {
      await db.update(ledgerCategories).set({ mirrorsCategoryId: own.mirrorsCategoryId }).where(eq(ledgerCategories.id, own.id));
    }
  });

  test("should show a signed amber warning when the sweep takes Public Funds below zero, repeat it in the confirm dialog, and still post (live check L3)", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(2, 1_000);
    // A posted Public Funds expense far larger than any plausible balance plus these gifts.
    await db.insert(ledgerTransactions).values({
      entityId: x.clubEntityId,
      fundId: x.activityFundId,
      bankAccountId: x.adminBankId,
      txnDate: giftDate,
      flow: "expense",
      amountCents: 1_500_000_000,
      party: `${TAG} Spend`,
      memo: `${TAG} spend`,
      status: "posted",
      recordedByUserId: adminId,
    });
    await review(page, g.ids);

    const alert = page.getByRole("alert").filter({ hasText: "will be -$" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText(`This sweep is $${(g.total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
    await expect(page.getByRole("button", { name: "Post sweep" }), "a warning never blocks Post").toBeEnabled();

    await page.getByRole("button", { name: "Post sweep" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("will be -$");
    await dialog.getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });
    const copies = await db.select().from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids));
    expect(copies).toHaveLength(2);
  });

  test("should show the bank transfer instructions on the done screen, copy the plain amount, and open the batch", async ({ page, baseURL }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(baseURL ?? "http://localhost:3000").origin });
    await signInAsAdmin(page);
    const g = await gifts(2, 1_234);
    const accounts = await db.select().from(ledgerBankAccounts).where(inArray(ledgerBankAccounts.id, [x.adminBankId, x.foundationBankId]));
    const nameOf = (id: string) => accounts.find((a) => a.id === id)!.name;
    await review(page, g.ids);
    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });

    await expect(page.getByText("The entries are recorded. The money has not moved until you make the transfer at your bank.")).toBeVisible();
    const card = page.getByTestId("sweep-transfer-instructions");
    await expect(card).toBeVisible();
    await expect(card).toContainText(`$${(g.total / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`);
    await expect(card).toContainText(nameOf(x.adminBankId));
    await expect(card).toContainText(nameOf(x.foundationBankId));
    await expect(card).toContainText("Itemized sweep: 2 gifts");
    await expect(page.getByRole("link", { name: "Open bank reconciliation" })).toBeVisible();

    await card.getByRole("button", { name: "Copy amount" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe((g.total / 100).toFixed(2));

    await page.getByRole("button", { name: "View the batch" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Itemized sweep: 2 gifts", { timeout: 20_000 });
    await expect(dialog.getByTestId("sweep-bank-status")).toContainText("Not yet matched to a bank statement line");
  });

  test("should list an unmatched gift under Held back with the reason and a link to reconciliation, and never let it into a review", async ({ page }) => {
    await signInAsAdmin(page);
    const [ready] = (await gifts(1, 1_000)).ids;
    const [waiting] = (await gifts(1, 1_111, { inBank: false })).ids;

    await page.goto(`/admin/ledger/sweep?sweep=${ready},${waiting}`);

    await expect(page.locator(`#sweep-gift-${ready}`)).toBeChecked();
    await expect(page.locator(`#sweep-gift-${waiting}`), "an unmatched gift has no tick box in the ready list").toHaveCount(0);
    await expect(page.getByText("One of the gifts you came here with cannot be swept right now.")).toBeVisible();
    const held = page.locator("details", { hasText: "Held back" });
    await expect(held).toHaveJSProperty("open", true);
    await expect(held).toContainText("bank deposit is not matched yet");
    await expect(page.getByRole("link", { name: "Open bank reconciliation" }).first()).toHaveAttribute("href", /\/admin\/ledger\/reconciliation/);
    await expect(page.getByText("1 gift selected").first()).toBeVisible();
    await page.getByRole("button", { name: "Review sweep" }).click();
    await expect(page.getByRole("heading", { name: "Review the sweep" })).toBeVisible();
    await expect(page.getByText("Checking the gifts…")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Gifts in this sweep" }).getByRole("listitem")).toHaveCount(1);
  });

  test("should limit the sweep date to today and refuse a future date", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(1, 1_000);
    await review(page, g.ids);
    const max = await page.locator("#sweep-date").getAttribute("max");
    expect(max).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const tomorrow = new Date(`${max}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await page.locator("#sweep-date").fill(tomorrow.toISOString().slice(0, 10));
    await expect(page.getByRole("alert").filter({ hasText: "cannot be in the future" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Post sweep" })).toBeDisabled();
  });

  test("should not ask for a reason on a prior-year gift and should post it for a manage user", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(1, 1_000, { date: "2024-01-15" });
    await review(page, g.ids);
    await expect(page.getByText("Manage Ledger permission").first()).toBeVisible();
    await expect(page.locator("#sweep-prior-year-reason")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Post sweep" })).toBeEnabled();
    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });
    expect(await db.select().from(ledgerTransactions).where(inArray(ledgerTransactions.sweptFromTxnId, g.ids))).toHaveLength(1);
  });

  test("should let a manage user mark a gift as already handled and unmark it", async ({ page }) => {
    await signInAsAdmin(page);
    const g = await gifts(1, 1_000);
    const id = g.ids[0];
    await page.goto("/admin/ledger/sweep");
    await page.locator(`#sweep-gift-${id}`).check();
    await page.getByRole("button", { name: "Mark as already handled" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "Mark as already handled" })).toBeDisabled();
    await dialog.locator("#closeout-reason").fill("Covered by the October transfer.");
    await dialog.getByRole("button", { name: "Mark as already handled" }).click();
    await expect(page.locator(`#sweep-gift-${id}`)).toHaveCount(0, { timeout: 30_000 });

    await page.getByText(/Marked as already handled \(\d+\)/).click();
    await page.getByRole("button", { name: /^Unmark / }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unmark" }).click();
    await expect(page.locator(`#sweep-gift-${id}`)).toBeVisible({ timeout: 30_000 });
  });

  test("should redirect a user without ledger.record away from the builder", async ({ browser }) => {
    const hash = await bcrypt.hash(PASSWORD, 10);
    const role = (await db.select().from(roles).where(eq(roles.name, "budget_committee")))[0];
    const member = (await db.select().from(roles).where(eq(roles.name, "member")))[0];
    const u = (
      await db.insert(users).values({ email: VIEWONLY.email, name: VIEWONLY.name, password: hash, role: "member", isActive: true }).returning({ id: users.id })
    )[0];
    await db.insert(userRoles).values([{ userId: u.id, roleId: role.id }, { userId: u.id, roleId: member.id }]);
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/signin");
    await page.fill('input[type="email"]', VIEWONLY.email);
    await page.fill('input[type="password"]', PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 30_000 });
    await page.goto("/admin/ledger/sweep");
    await expect(page).not.toHaveURL(/\/admin\/ledger\/sweep/);
    await context.close();
  });

  test("should have no horizontal page scroll at 360px on the list, the review, the done screen and the batch dialog", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await signInAsAdmin(page);
    const g = await gifts(2, 1_000);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto(`/admin/ledger/sweep?sweep=${g.ids.join(",")}`);
    await expect(page.getByRole("button", { name: "Review sweep" })).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Review sweep" }).click();
    await expect(page.getByRole("heading", { name: "Review the sweep" })).toBeVisible();
    await expect(page.getByText("Checking the gifts…")).toHaveCount(0);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "Post sweep" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Post sweep" }).click();
    await expect(page.getByRole("heading", { name: "Sweep entries recorded" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("sweep-transfer-instructions")).toBeVisible();
    expect(await overflow(), "the done screen with the instruction card").toBeLessThanOrEqual(0);
    await page.getByRole("button", { name: "View the batch" }).click();
    await expect(page.getByRole("dialog").getByTestId("sweep-transfer-instructions")).toBeVisible({ timeout: 20_000 });
    expect(await overflow(), "the batch dialog").toBeLessThanOrEqual(0);
  });
});
