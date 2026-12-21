import { test, expect, type APIResponse, type Browser, type BrowserContext, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import fs from "fs";
import path from "path";
import { and, eq, inArray, like, notInArray } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  emailQueue,
  ledgerAuditLog,
  ledgerCategories,
  ledgerReimbursementReceipts,
  ledgerReimbursements,
  ledgerTransactions,
  members,
  roles,
  userRoles,
  users,
} from "../src/lib/db/schema";
import { LocalReceiptStorage } from "../src/lib/receipt-storage/local";
import { loadXmIds, todayIso, type XmIds } from "./helpers/cross-entity-move-fixtures";
import { signInAsAdmin } from "./helpers/auth";

/**
 * A reimbursement request carries one total and 1 to 20 receipts (DECISION-132).
 * docs/work-log/2026-12-21-reimbursement-multiple-receipts.md, Phase 5.
 *
 * What this commemorates (regressions to keep out):
 *  - the member form attaches SEVERAL receipts to ONE request (the user filed ten
 *    requests for one party because the form took one file), uploads them one at a
 *    time, keeps the others when one fails, and submits `receiptStorageKeys`;
 *  - the treasurer sees "Receipts (N)", every receipt opens through a proxy that
 *    never exposes a storage key, and Mark Paid posts exactly ONE expense whose
 *    ledger row carries no receipt key (the request keeps owning its receipts);
 *  - a receipt-set change between opening the pay dialog and paying is the stale 409;
 *  - a pre-deploy request (legacy key, no receipt rows) still shows one receipt and pays;
 *  - a receipt id from another member's request is the same 404 as a missing one.
 *
 * Fixtures: direct DB inserts plus the real sign-in form on the dev DB
 * (`DATABASE_URL`, never prod). Every description is tagged "QATEST Multi Receipts";
 * both members are example.invalid. Email is deny-by-default outside production:
 * this spec asserts the queued rows are `blocked_non_production` and adds nothing to
 * EMAIL_DEV_ALLOWLIST. Receipt bytes live in the local `.receipt-store/` outside
 * production, so fixtures are written there and cleanup deletes what it created.
 * Serial, one worker (see playwright.config.ts).
 */

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const TAG = "QATEST Multi Receipts";
const EMAIL_A = "qatest-multi-receipts-a@example.invalid";
const EMAIL_B = "qatest-multi-receipts-b@example.invalid";
const PASSWORD = "E2eMultiReceipts!2026";
const BOARD = "board@westervillelions.org";

// One red pixel. The browser shrinks it to a JPEG before upload, as for a phone photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const png = (name: string) => ({ name, mimeType: "image/png", buffer: PNG });

const UPLOAD_URL = "/api/members/reimbursements/upload";
const MEMBER_API = "/api/members/reimbursements";
const ADMIN_API = "/api/admin/ledger/reimbursements";

let x: XmIds;
let adminCtx: BrowserContext;
let memberCtxA: BrowserContext;
let memberCtxB: BrowserContext;
let expenseCategoryId: string | null = null;
let memberAId = "";
let memberAUserId = "";
let memberBId = "";
let memberBUserId = "";
let emailBaseline: string[] = [];
/** Every key the browser or an API call uploaded (so cleanup removes the bytes). */
const uploadedKeys = new Set<string>();
/** State carried between the serial tests. */
const st = {
  mainId: "",
  mainKeysAtSubmit: [] as string[],
  capId: "",
  staleId: "",
  firstUploadedKey: "",
};

async function signIn(ctx: BrowserContext, email: string): Promise<void> {
  const page = await ctx.newPage();
  await page.goto("/signin");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 30_000 });
  await page.close();
}

async function newContext(browser: Browser): Promise<BrowserContext> {
  const baseURL = test.info().project.use.baseURL ?? process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  return browser.newContext({ baseURL });
}

// File names this spec uploads (the browser renames a PNG to .jpg). Used to sweep the local
// store of uploads whose key the response listener missed (a page closed mid-read).
const OUR_FILE_NAMES =
  /^(lunch|drinks|tablecloths|again-\d|a-ok|b-500|c-413|d-ok|small|cap-\d\d|same-photo|stale-\d|old-1|new-1|over-\d+|api-receipt|a-private|admin-receipt|two|three|a-very-long-receipt-file-name-from-the-party-store-final-final|qatest-[a-z]+)\.(png|jpg|pdf)(\.ct)?$/;
const startedAt = Date.now();

function sweepLocalStore(): void {
  const root = path.join(process.cwd(), ".receipt-store", "receipts");
  if (!fs.existsSync(root)) return;
  for (const dir of fs.readdirSync(root)) {
    const full = path.join(root, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    const files = fs.readdirSync(full);
    for (const f of files) {
      const target = path.join(full, f);
      if (OUR_FILE_NAMES.test(f) && fs.statSync(target).mtimeMs >= startedAt - 2_000) fs.unlinkSync(target);
    }
    if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
  }
}

/** Records the key of every successful member receipt upload this page makes. */
function trackUploads(page: Page): { count: () => number } {
  let n = 0;
  page.on("response", async (res) => {
    if (res.url().endsWith(UPLOAD_URL) && res.request().method() === "POST") {
      n += 1;
      if (res.ok()) {
        const body = await res.json().catch(() => null);
        if (body?.key) uploadedKeys.add(body.key);
      }
    }
  });
  return { count: () => n };
}

async function apiUpload(ctx: BrowserContext, name = "api-receipt.png"): Promise<string> {
  const res = await ctx.request.post(UPLOAD_URL, {
    multipart: { file: { name, mimeType: "image/png", buffer: PNG } },
  });
  expect(res.status(), await res.text()).toBe(200);
  const key = (await res.json()).key as string;
  uploadedKeys.add(key);
  return key;
}

async function reimbByDescription(description: string) {
  const row = (await db.select().from(ledgerReimbursements).where(eq(ledgerReimbursements.description, description)))[0];
  if (!row) throw new Error(`no reimbursement with description ${description}`);
  return row;
}

async function receiptRows(reimbursementId: string) {
  return db
    .select()
    .from(ledgerReimbursementReceipts)
    .where(eq(ledgerReimbursementReceipts.reimbursementId, reimbursementId))
    .orderBy(ledgerReimbursementReceipts.sortOrder);
}

async function cleanup(): Promise<void> {
  const ours = await db
    .select({ id: ledgerReimbursements.id, txnId: ledgerReimbursements.ledgerTransactionId })
    .from(ledgerReimbursements)
    .where(like(ledgerReimbursements.description, `${TAG}%`));
  const reimbIds = ours.map((r) => r.id);
  const txnIds = ours.flatMap((r) => (r.txnId ? [r.txnId] : []));
  const keys = new Set(uploadedKeys);
  if (reimbIds.length > 0) {
    const children = await db
      .select({ key: ledgerReimbursementReceipts.storageKey })
      .from(ledgerReimbursementReceipts)
      .where(inArray(ledgerReimbursementReceipts.reimbursementId, reimbIds));
    children.forEach((c) => keys.add(c.key));
    await db.delete(ledgerReimbursements).where(inArray(ledgerReimbursements.id, reimbIds));
  }
  if (txnIds.length > 0) {
    await db.delete(ledgerAuditLog).where(inArray(ledgerAuditLog.targetTransactionId, txnIds));
    await db.delete(ledgerTransactions).where(inArray(ledgerTransactions.id, txnIds));
  }
  // Dev and test use the local filesystem store (NODE_ENV !== "production"), not Postgres.
  const store = new LocalReceiptStorage();
  for (const key of keys) await store.delete(key);
  sweepLocalStore();
  for (const email of [EMAIL_A, EMAIL_B]) {
    const u = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    for (const row of u) await db.delete(userRoles).where(eq(userRoles.userId, row.id));
    await db.delete(users).where(eq(users.email, email));
    await db.delete(members).where(eq(members.email, email));
  }
  if (emailBaseline.length > 0) {
    const fresh = await db
      .select({ id: emailQueue.id, to: emailQueue.to, html: emailQueue.html })
      .from(emailQueue)
      .where(notInArray(emailQueue.id, emailBaseline));
    const mine = fresh
      .filter((q) => q.to === EMAIL_A || q.to === EMAIL_B || (q.html ?? "").includes(TAG))
      .map((q) => q.id);
    if (mine.length > 0) await db.delete(emailQueue).where(inArray(emailQueue.id, mine));
  }
}

async function seedMember(label: string, email: string, passwordHash: string, memberRoleId: string) {
  const memberId = (
    await db.insert(members).values({ firstName: "QATEST", lastName: `MultiReceipts${label}`, email }).returning({ id: members.id })
  )[0].id;
  const userId = (
    await db
      .insert(users)
      .values({ email, name: `QATEST MultiReceipts ${label}`, password: passwordHash, role: "member", isActive: true, memberId })
      .returning({ id: users.id })
  )[0].id;
  await db.insert(userRoles).values({ userId, roleId: memberRoleId });
  return { memberId, userId };
}

test.beforeAll(async ({ browser }) => {
  await cleanup();
  x = await loadXmIds();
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
  emailBaseline = (await db.select({ id: emailQueue.id }).from(emailQueue)).map((r) => r.id);

  const memberRole = await db.query.roles.findFirst({ where: eq(roles.name, "member") });
  if (!memberRole) throw new Error("the 'member' role must exist: run pnpm db:migrate");
  const hash = await bcrypt.hash(PASSWORD, 10);
  ({ memberId: memberAId, userId: memberAUserId } = await seedMember("A", EMAIL_A, hash, memberRole.id));
  ({ memberId: memberBId, userId: memberBUserId } = await seedMember("B", EMAIL_B, hash, memberRole.id));

  adminCtx = await newContext(browser);
  const adminPage = await adminCtx.newPage();
  await signInAsAdmin(adminPage);
  await adminPage.close();
  memberCtxA = await newContext(browser);
  await signIn(memberCtxA, EMAIL_A);
  memberCtxB = await newContext(browser);
  await signIn(memberCtxB, EMAIL_B);
});

test.afterAll(async () => {
  await adminCtx?.close();
  await memberCtxA?.close();
  await memberCtxB?.close();
  await cleanup();
});

/** Fills amount and description on the member form. */
async function fillForm(page: Page, amount: string, description: string) {
  await page.fill("#reimb-amount", amount);
  await page.fill("#reimb-description", description);
}

const submitButton = (page: Page) => page.getByRole("button", { name: /Submit Reimbursement Request|Submitting/ });
const entry = (page: Page, name: string) => page.locator("li").filter({ hasText: name });

test.describe("member attaches several receipts to one request", () => {
  test("should offer a multi-file input with no camera capture, an empty state and a disabled Submit", async () => {
    const page = await memberCtxA.newPage();
    await page.goto("/members/reimbursements");

    const input = page.locator("#reimb-receipts");
    await expect(input).toHaveAttribute("multiple", "");
    expect(await input.getAttribute("capture")).toBeNull();
    expect(await input.getAttribute("accept")).toContain(".heic");
    await expect(page.getByText("No receipts attached yet.")).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
    await expect(page.getByText("Attach at least one receipt.").first()).toBeVisible();
    await page.close();
  });

  test("should submit one request with the receipts left after one is removed, and show Receipts (2) with a working link for each", async () => {
    const page = await memberCtxA.newPage();
    const uploads = trackUploads(page);
    await page.goto("/members/reimbursements");

    // Pick three at once; they upload one after another.
    await page.locator("#reimb-receipts").setInputFiles([png("lunch.png"), png("drinks.png"), png("tablecloths.png")]);
    await expect(page.getByText("3 of 20 receipts")).toBeVisible();
    await expect(page.getByText("Ready")).toHaveCount(3, { timeout: 60_000 });
    expect(uploads.count()).toBe(3);

    // Remove the middle one: the other two keep their order.
    await page.getByRole("button", { name: "Remove drinks.png" }).click();
    await expect(page.getByText("2 of 20 receipts")).toBeVisible();
    await expect(entry(page, "drinks.png")).toHaveCount(0);

    await fillForm(page, "12.34", `${TAG} holiday party`);
    await submitButton(page).click();
    await expect(page.getByText("Submitted. The treasurer will review it", { exact: false })).toBeVisible({ timeout: 30_000 });

    // One request, two receipts, in attach order; the legacy column mirrors the first key.
    const reimb = await reimbByDescription(`${TAG} holiday party`);
    st.mainId = reimb.id;
    const rows = await receiptRows(reimb.id);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.sortOrder)).toEqual([0, 1]);
    expect(rows[0].storageKey.endsWith("/lunch.jpg") || rows[0].storageKey.endsWith("/lunch.png")).toBe(true);
    expect(rows[1].storageKey).toContain("tablecloths");
    expect(reimb.receiptStorageKey).toBe(rows[0].storageKey);
    st.mainKeysAtSubmit = rows.map((r) => r.storageKey);

    // My Requests shows the count and a list; each link serves the file.
    await expect(page.getByText("2 receipts", { exact: true })).toBeVisible();
    await page.getByText("Receipts (2)").click();
    const links = page.locator(`a[href^="${MEMBER_API}/${reimb.id}/receipts/"]`);
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveText(/Receipt 1 of 2/);
    for (let i = 0; i < 2; i++) {
      const href = (await links.nth(i).getAttribute("href"))!;
      await expect(links.nth(i)).toHaveAttribute("target", "_blank");
      await expect(links.nth(i)).toHaveAttribute("rel", /noopener/);
      const res = await memberCtxA.request.get(href);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toMatch(/^image\//);
      expect(res.headers()["cache-control"]).toContain("no-store");
    }
    await page.close();
  });

  test("should keep every uploaded receipt and not upload again when the submit POST fails (duplicate within 60 seconds)", async () => {
    const page = await memberCtxA.newPage();
    const uploads = trackUploads(page);
    await page.goto("/members/reimbursements");
    await page.locator("#reimb-receipts").setInputFiles([png("again-1.png"), png("again-2.png")]);
    await expect(page.getByText("Ready")).toHaveCount(2, { timeout: 60_000 });
    const afterUploads = uploads.count();
    expect(afterUploads).toBe(2);

    // Same member, same amount and description as the request just submitted.
    await fillForm(page, "12.34", `${TAG} holiday party`);
    await submitButton(page).click();

    await expect(page.getByText("Duplicate submission detected", { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Ready")).toHaveCount(2);
    await expect(page.getByText("2 of 20 receipts")).toBeVisible();
    expect(uploads.count(), "a failed POST must not re-upload").toBe(afterUploads);
    expect(await db.select().from(ledgerReimbursements).where(eq(ledgerReimbursements.description, `${TAG} holiday party`))).toHaveLength(1);
    await page.close();
  });

  test("should email the treasurer and the board 'Receipts: N attached' with no attachment and nothing sent outside production", async () => {
    const fresh = await db.select().from(emailQueue).where(notInArray(emailQueue.id, emailBaseline));
    const mine = fresh.filter((q) => (q.html ?? "").includes(`${TAG} holiday party`));

    expect(mine.length).toBeGreaterThanOrEqual(1);
    for (const q of mine) {
      expect(q.status, `row to ${q.to}`).toBe("blocked_non_production");
      expect(q.html).toContain("<strong>Receipts:</strong> 2 attached");
      expect(q.html).not.toMatch(/receipts\/[0-9a-f-]{36}/);
      expect(q.attachments ?? null).toBeNull();
    }
    expect(mine.some((q) => q.to === BOARD)).toBe(true);
  });

  test("should map a server error and a platform 413 on one receipt to plain words, keep the others, and let Retry or Remove clear it", async () => {
    const page = await memberCtxA.newPage();
    const uploads = trackUploads(page);
    await page.goto("/members/reimbursements");
    let call = 0;
    await page.route(`**${UPLOAD_URL}`, async (route) => {
      call += 1;
      if (call === 2) {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Storage is having a moment." }) });
      } else if (call === 3) {
        await route.fulfill({ status: 413, contentType: "text/plain", body: "Request Entity Too Large" });
      } else {
        await route.continue();
      }
    });

    await page.locator("#reimb-receipts").setInputFiles([png("a-ok.png"), png("b-500.png"), png("c-413.png"), png("d-ok.png")]);

    await expect(entry(page, "b-500.png").getByRole("alert")).toHaveText("Storage is having a moment.", { timeout: 60_000 });
    await expect(entry(page, "c-413.png").getByRole("alert")).toContainText("That file is too large to upload", { timeout: 60_000 });
    await expect(entry(page, "a-ok.png")).toContainText("Ready");
    await expect(entry(page, "d-ok.png")).toContainText("Ready", { timeout: 60_000 });
    await expect(submitButton(page)).toBeDisabled();
    await expect(page.getByText("Retry or remove the receipts that failed before you submit.")).toBeVisible();

    // Remove one failed file, retry the other (the route now passes through).
    await entry(page, "c-413.png").getByRole("button", { name: /Remove/ }).click();
    await expect(entry(page, "c-413.png")).toHaveCount(0);
    await entry(page, "b-500.png").getByRole("button", { name: "Retry" }).click();
    await expect(entry(page, "b-500.png")).toContainText("Ready", { timeout: 60_000 });
    await expect(entry(page, "b-500.png").getByRole("alert")).toHaveCount(0);
    await fillForm(page, "9.99", `${TAG} never submitted`);
    await expect(submitButton(page)).toBeEnabled();
    expect(uploads.count()).toBeGreaterThanOrEqual(4);
    await page.close(); // never submitted
  });

  test("should mark a file over 10 MB as not retryable (Remove only) without sending it, and unblock Submit once removed", async () => {
    const page = await memberCtxA.newPage();
    const uploads = trackUploads(page);
    await page.goto("/members/reimbursements");

    await page.locator("#reimb-receipts").setInputFiles([
      { name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(11 * 1024 * 1024, 0x20) },
      png("small.png"),
    ]);

    const huge = entry(page, "huge.pdf");
    await expect(huge.getByRole("alert")).toHaveText("That file is over 10 MB. Remove it and attach a smaller one.");
    await expect(huge.getByRole("button", { name: "Retry" })).toHaveCount(0);
    await expect(entry(page, "small.png")).toContainText("Ready", { timeout: 60_000 });
    expect(uploads.count(), "only the small file was sent").toBe(1);
    await expect(submitButton(page)).toBeDisabled();

    await huge.getByRole("button", { name: /Remove/ }).click();
    await fillForm(page, "3.00", `${TAG} huge test`);
    await expect(submitButton(page)).toBeEnabled();
    await page.close();
  });

  test("should cap a request at 20 receipts with the overflow message, then submit all 20 and show Receipts (20) to the treasurer", async () => {
    const page = await memberCtxA.newPage();
    trackUploads(page);
    await page.goto("/members/reimbursements");
    const files = Array.from({ length: 21 }, (_, i) => png(`cap-${String(i + 1).padStart(2, "0")}.png`));

    await page.locator("#reimb-receipts").setInputFiles(files);

    await expect(page.getByText("20 of 20 receipts")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "You can attach up to 20 receipts per request. Submit these, then start another request." }),
    ).toBeVisible();
    await expect(entry(page, "cap-21.png")).toHaveCount(0);
    await expect(page.locator("#reimb-receipts")).toBeDisabled();
    await expect(page.getByText("Ready")).toHaveCount(20, { timeout: 150_000 });

    await fillForm(page, "20.20", `${TAG} twenty receipts`);
    await submitButton(page).click();
    await expect(page.getByText("Submitted. The treasurer will review it", { exact: false })).toBeVisible({ timeout: 30_000 });
    const reimb = await reimbByDescription(`${TAG} twenty receipts`);
    st.capId = reimb.id;
    expect(await receiptRows(reimb.id)).toHaveLength(20);
    await page.close();

    // The server also refuses 21 (the client cap is a convenience).
    const keys = await Promise.all(Array.from({ length: 21 }, (_, i) => apiUpload(memberCtxA, `over-${i}.png`)));
    const res = await memberCtxA.request.post(MEMBER_API, {
      data: { amountCents: 100, description: `${TAG} twenty-one`, receiptStorageKeys: keys },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toContain("up to 20 receipts");
    expect(await db.select().from(ledgerReimbursements).where(eq(ledgerReimbursements.description, `${TAG} twenty-one`))).toHaveLength(0);
  });

  test("should create two receipts when the same photo is attached twice (C2: no content de-duplication)", async () => {
    const page = await memberCtxA.newPage();
    trackUploads(page);
    await page.goto("/members/reimbursements");
    await page.locator("#reimb-receipts").setInputFiles([png("same-photo.png")]);
    await expect(page.getByText("Ready")).toHaveCount(1, { timeout: 60_000 });
    await page.locator("#reimb-receipts").setInputFiles([png("same-photo.png")]);
    await expect(page.getByText("Ready")).toHaveCount(2, { timeout: 60_000 });

    await fillForm(page, "7.77", `${TAG} same photo twice`);
    await submitButton(page).click();
    await expect(page.getByText("Submitted. The treasurer will review it", { exact: false })).toBeVisible({ timeout: 30_000 });

    const reimb = await reimbByDescription(`${TAG} same photo twice`);
    const rows = await receiptRows(reimb.id);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.storageKey)).size, "two distinct keys").toBe(2);
    await page.close();
  });
});

test.describe("treasurer reviews and pays", () => {
  test("should show Receipts (2), open each receipt, show the count in Mark Paid and post exactly one expense that carries no receipt key", async () => {
    test.skip(!expenseCategoryId, "needs an active Club Administrative expense category on this database");
    const page = await adminCtx.newPage();
    await page.goto("/admin/ledger/reimbursements");
    const row = page.locator("tr").filter({ hasText: `${TAG} holiday party` });
    await expect(row).toBeVisible({ timeout: 30_000 });

    // The list of receipts.
    await row.getByRole("button", { name: "Receipts (2)" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(`Receipts from QATEST MultiReceiptsA`)).toBeVisible();
    const links = dialog.locator("a");
    await expect(links).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      const href = (await links.nth(i).getAttribute("href"))!;
      expect(href).toMatch(new RegExp(`^${ADMIN_API}/${st.mainId}/receipts/[0-9a-f-]{36}$`));
      expect(href, "no storage key in a link").not.toContain("receipts/receipts");
      const res = await adminCtx.request.get(href);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toMatch(/^image\//);
      expect(res.headers()["cache-control"]).toContain("no-store");
    }
    await dialog.getByRole("button", { name: "Close" }).click();

    // Mark Paid names the count and posts once.
    await row.getByRole("button", { name: "Mark Paid" }).click();
    await expect(page.getByTestId("pay-receipt-count")).toHaveText("2 receipts attached");
    await page.locator("#pay-fund").selectOption({ label: await page.locator(`#pay-fund option`).filter({ hasText: /^Administrative/ }).first().innerText() });
    await page.locator("#pay-category").selectOption({ value: expenseCategoryId! });
    const bank = page.locator("#pay-bank");
    if (!(await bank.inputValue())) await bank.selectOption({ index: 1 });
    await page.getByRole("dialog").getByRole("button", { name: "Mark Paid" }).click();
    await expect(page.getByText("Reimbursement marked paid", { exact: false })).toBeVisible({ timeout: 30_000 });

    const reimb = await reimbByDescription(`${TAG} holiday party`);
    expect(reimb.status).toBe("paid");
    expect(reimb.ledgerTransactionId).not.toBeNull();
    const txns = await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, reimb.ledgerTransactionId!));
    expect(txns).toHaveLength(1);
    expect(txns[0].receiptStorageKey, "the ledger row must not copy a receipt key").toBeNull();
    expect(txns[0].amountCents).toBe(1234);
    expect((await receiptRows(st.mainId)).map((r) => r.storageKey)).toEqual(st.mainKeysAtSubmit);
    await page.close();
  });

  test("should show Receipts (2) on the register row of the paid request and open both receipts from it", async () => {
    const reimb = await reimbByDescription(`${TAG} holiday party`);
    const txn = (await db.select().from(ledgerTransactions).where(eq(ledgerTransactions.id, reimb.ledgerTransactionId!)))[0];
    const page = await adminCtx.newPage();
    await page.goto(`/admin/ledger/all?q=${encodeURIComponent(TAG)}`);
    let row = page.locator("tr").filter({ hasText: `${TAG} holiday party` }).first();
    if ((await row.count()) === 0) {
      const slug = (await db.query.ledgerFunds.findFirst({ where: (f, { eq: e }) => e(f.id, txn.fundId) }))?.slug ?? "administrative";
      await page.goto(`/admin/ledger/${slug}`);
      row = page.locator("tr").filter({ hasText: `${TAG} holiday party` }).first();
    }
    await expect(row).toBeVisible({ timeout: 30_000 });

    await row.getByRole("button", { name: "Receipts (2)" }).click();
    const links = page.getByRole("dialog").locator("a");
    await expect(links).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      const res = await adminCtx.request.get((await links.nth(i).getAttribute("href"))!);
      expect(res.status()).toBe(200);
    }
    await page.close();
  });

  test("should show Receipts (20) to the treasurer for the twenty-receipt request", async () => {
    const page = await adminCtx.newPage();
    await page.goto("/admin/ledger/reimbursements");
    const row = page.locator("tr").filter({ hasText: `${TAG} twenty receipts` });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Receipts (20)" }).click();
    await expect(page.getByRole("dialog").locator("a")).toHaveCount(20);
    await page.close();
  });

  test("should answer 409 when the member replaces the receipts while the Mark Paid dialog is open (C4), pay nothing, and pay after a reload", async () => {
    test.skip(!expenseCategoryId, "needs an active Club Administrative expense category on this database");
    const k1 = await apiUpload(memberCtxA, "stale-1.png");
    const k2 = await apiUpload(memberCtxA, "stale-2.png");
    const created = await memberCtxA.request.post(MEMBER_API, {
      data: { amountCents: 4321, description: `${TAG} stale pay`, receiptStorageKeys: [k1, k2] },
    });
    expect(created.status(), await created.text()).toBe(201);
    st.staleId = (await created.json()).id;

    const page = await adminCtx.newPage();
    await page.goto("/admin/ledger/reimbursements");
    const row = page.locator("tr").filter({ hasText: `${TAG} stale pay` });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Mark Paid" }).click();
    await expect(page.getByTestId("pay-receipt-count")).toHaveText("2 receipts attached");
    await page.locator("#pay-fund").selectOption({ label: await page.locator(`#pay-fund option`).filter({ hasText: /^Administrative/ }).first().innerText() });
    await page.locator("#pay-category").selectOption({ value: expenseCategoryId! });
    const bank = page.locator("#pay-bank");
    if (!(await bank.inputValue())) await bank.selectOption({ index: 1 });

    // Meanwhile the member replaces the whole receipt set with one new file.
    const k3 = await apiUpload(memberCtxA, "stale-3.png");
    const patched = await memberCtxA.request.patch(`${MEMBER_API}/${st.staleId}`, { data: { receiptStorageKeys: [k3] } });
    expect(patched.status(), await patched.text()).toBe(200);

    await page.getByRole("dialog").getByRole("button", { name: "Mark Paid" }).click();

    await expect(page.getByText("edited after you opened it", { exact: false })).toBeVisible({ timeout: 30_000 });
    const after = await reimbByDescription(`${TAG} stale pay`);
    expect(after.status).toBe("submitted");
    expect(after.ledgerTransactionId).toBeNull();
    expect((await receiptRows(st.staleId)).map((r) => r.storageKey)).toEqual([k3]);

    // After the reload the row is current: one receipt (View), and pay works.
    await page.reload();
    const fresh = page.locator("tr").filter({ hasText: `${TAG} stale pay` });
    await expect(fresh.getByRole("link", { name: "View" })).toBeVisible();
    const detail = await adminCtx.request.get(`${ADMIN_API}/${st.staleId}`);
    const d = (await detail.json()).reimbursement;
    expect(d.receiptCount).toBe(1);
    expect(JSON.stringify(d)).not.toMatch(/receipts\/[0-9a-f-]{36}\//);
    const pay = await adminCtx.request.patch(`${ADMIN_API}/${st.staleId}`, {
      data: {
        action: "pay",
        fundId: x.adminFundId,
        categoryId: expenseCategoryId,
        paymentDate: todayIso(),
        paymentMethod: "check",
        bankAccountId: x.adminBankId,
        expectedAmountCents: after.amountCents,
        expectedUpdatedAt: new Date(d.updatedAt).toISOString(),
      },
    });
    expect(pay.status(), await pay.text()).toBe(200);
    await page.close();
  });

  test("should reject a pay whose expectedUpdatedAt predates a receipt-set replace even when the amount is unchanged", async () => {
    test.skip(!expenseCategoryId, "needs an active Club Administrative expense category on this database");
    const k1 = await apiUpload(memberCtxA, "old-1.png");
    const created = await memberCtxA.request.post(MEMBER_API, {
      data: { amountCents: 2468, description: `${TAG} stale stamp`, receiptStorageKeys: [k1] },
    });
    const id = (await created.json()).id as string;
    const before = (await (await adminCtx.request.get(`${ADMIN_API}/${id}`)).json()).reimbursement;
    const k2 = await apiUpload(memberCtxA, "new-1.png");
    expect((await memberCtxA.request.patch(`${MEMBER_API}/${id}`, { data: { receiptStorageKeys: [k2] } })).status()).toBe(200);

    const res = await adminCtx.request.patch(`${ADMIN_API}/${id}`, {
      data: {
        action: "pay",
        fundId: x.adminFundId,
        categoryId: expenseCategoryId,
        paymentDate: todayIso(),
        paymentMethod: "check",
        bankAccountId: x.adminBankId,
        expectedAmountCents: 2468,
        expectedUpdatedAt: new Date(before.updatedAt).toISOString(),
      },
    });

    expect(res.status(), await res.text()).toBe(409);
    expect((await reimbByDescription(`${TAG} stale stamp`)).status).toBe("submitted");
  });
});

test.describe("existing and degraded requests", () => {
  test("should show one receipt for a pre-deploy request (legacy key, no receipt rows), serve it through /receipt, and pay it", async () => {
    test.skip(!expenseCategoryId, "needs an active Club Administrative expense category on this database");
    const key = `receipts/00000000-0000-4000-8000-00000000fa11/qatest-legacy.pdf`;
    await new LocalReceiptStorage().save(key, Buffer.from("%PDF-1.4 qatest"), "application/pdf");
    uploadedKeys.add(key);
    const [legacy] = await db
      .insert(ledgerReimbursements)
      .values({
        submittedByMemberId: memberAId,
        submittedByUserId: memberAUserId,
        amountCents: 1500,
        description: `${TAG} legacy shape`,
        receiptStorageKey: key,
        status: "submitted",
      })
      .returning();
    expect(await receiptRows(legacy.id)).toHaveLength(0);

    const page = await memberCtxA.newPage();
    await page.goto("/members/reimbursements");
    const item = page.locator("li").filter({ hasText: `${TAG} legacy shape` });
    await expect(item.getByRole("link", { name: "View receipt" })).toHaveAttribute("href", `${MEMBER_API}/${legacy.id}/receipt`);
    const res = await memberCtxA.request.get(`${MEMBER_API}/${legacy.id}/receipt`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("application/pdf");
    await page.close();

    const detail = (await (await adminCtx.request.get(`${ADMIN_API}/${legacy.id}`)).json()).reimbursement;
    expect(detail.receiptCount).toBe(1);
    expect(detail.receipts[0].id).toBeNull();
    const pay = await adminCtx.request.patch(`${ADMIN_API}/${legacy.id}`, {
      data: {
        action: "pay",
        fundId: x.adminFundId,
        categoryId: expenseCategoryId,
        paymentDate: todayIso(),
        paymentMethod: "check",
        bankAccountId: x.adminBankId,
        expectedAmountCents: 1500,
        expectedUpdatedAt: new Date(detail.updatedAt).toISOString(),
      },
    });
    expect(pay.status(), await pay.text()).toBe(200);
  });

  test("should list 'File not found' for a receipt whose bytes are gone while the others still open (C3)", async () => {
    const keyOk = `receipts/00000000-0000-4000-8000-00000000fa12/qatest-ok.pdf`;
    const keyGone = `receipts/00000000-0000-4000-8000-00000000fa13/qatest-gone.pdf`;
    await new LocalReceiptStorage().save(keyOk, Buffer.from("%PDF-1.4 ok"), "application/pdf");
    uploadedKeys.add(keyOk);
    const [r] = await db
      .insert(ledgerReimbursements)
      .values({
        submittedByMemberId: memberAId,
        submittedByUserId: memberAUserId,
        amountCents: 900,
        description: `${TAG} missing file`,
        status: "submitted",
      })
      .returning();
    await db.insert(ledgerReimbursementReceipts).values([
      { reimbursementId: r.id, storageKey: keyOk, sortOrder: 0 },
      { reimbursementId: r.id, storageKey: keyGone, sortOrder: 1 },
    ]);

    const page = await memberCtxA.newPage();
    await page.goto("/members/reimbursements");
    const item = page.locator("li").filter({ hasText: `${TAG} missing file` });
    await item.getByText("Receipts (2)").click();
    await expect(item.getByText("File not found", { exact: false })).toBeVisible();
    const good = item.locator(`a[href^="${MEMBER_API}/${r.id}/receipts/"]`);
    await expect(good).toHaveCount(1);
    expect((await memberCtxA.request.get((await good.getAttribute("href"))!)).status()).toBe(200);
    await page.close();

    const detail = (await (await adminCtx.request.get(`${ADMIN_API}/${r.id}`)).json()).reimbursement;
    expect(detail.receipts.map((x: { available: boolean }) => x.available)).toEqual([true, false]);
    const gone = detail.receipts[1].id as string;
    const missing = await adminCtx.request.get(`${ADMIN_API}/${r.id}/receipts/${gone}`);
    expect(missing.status()).toBe(404);
    expect((await missing.json()).error).toBe("Receipt file not found");
  });
});

test.describe("access boundaries", () => {
  test("should answer the same 404 for another member's receipt id, a receipt id of another request and a made-up id", async () => {
    const main = await receiptRows(st.mainId);
    const other = await receiptRows(st.capId);
    const nobody = "00000000-0000-4000-8000-000000000000";

    const notMine = await memberCtxB.request.get(`${MEMBER_API}/${st.mainId}/receipts/${main[0].id}`);
    const wrongRequest = await memberCtxA.request.get(`${MEMBER_API}/${st.mainId}/receipts/${other[0].id}`);
    const madeUp = await memberCtxA.request.get(`${MEMBER_API}/${st.mainId}/receipts/${nobody}`);
    const malformed = await memberCtxA.request.get(`${MEMBER_API}/${st.mainId}/receipts/not-a-uuid`);
    const firstNotMine = await memberCtxB.request.get(`${MEMBER_API}/${st.mainId}/receipt`);

    const results: APIResponse[] = [notMine, wrongRequest, madeUp, malformed, firstNotMine];
    for (const r of results) {
      expect(r.status()).toBe(404);
      expect(await r.json()).toEqual({ error: "Not found" });
    }
    const adminWrong = await adminCtx.request.get(`${ADMIN_API}/${st.mainId}/receipts/${other[0].id}`);
    expect(adminWrong.status()).toBe(404);
  });

  test("should refuse an unauthenticated caller on every receipt route with 401", async ({ request }) => {
    const id = st.mainId;
    const rid = (await receiptRows(id))[0].id;
    const urls = [
      `${MEMBER_API}/${id}`,
      `${MEMBER_API}/${id}/receipt`,
      `${MEMBER_API}/${id}/receipts/${rid}`,
      `${ADMIN_API}/${id}`,
      `${ADMIN_API}/${id}/receipt`,
      `${ADMIN_API}/${id}/receipts/${rid}`,
    ];
    for (const url of urls) {
      const res = await request.get(url, { maxRedirects: 0 });
      expect(res.status(), url).toBe(401);
    }
  });

  test("should not let a member without ledger.view open the admin receipt routes (403)", async () => {
    const id = st.mainId;
    const rid = (await receiptRows(id))[0].id;
    for (const url of [`${ADMIN_API}/${id}/receipt`, `${ADMIN_API}/${id}/receipts/${rid}`, `${ADMIN_API}/${id}`]) {
      const res = await memberCtxA.request.get(url, { maxRedirects: 0 });
      expect(res.status(), url).toBe(403);
    }
  });

  test("should record that a key uploaded by one member is accepted on another member's request (C1, accepted residual)", async () => {
    const keyOfA = await apiUpload(memberCtxA, "a-private.png");

    const res = await memberCtxB.request.post(MEMBER_API, {
      data: { amountCents: 555, description: `${TAG} borrowed key`, receiptStorageKeys: [keyOfA] },
    });

    // Documented residual: keys are unguessable UUIDs, not bound to the uploader.
    expect(res.status(), await res.text()).toBe(201);
    const id = (await res.json()).id as string;
    // The receipt is reachable only through B's own request, never through A's.
    const throughB = await memberCtxB.request.get(`${MEMBER_API}/${id}/receipt`);
    expect(throughB.status()).toBe(200);
    expect(memberBId).not.toBe(memberAId);
    expect(memberBUserId).not.toBe(memberAUserId);
  });
});

test.describe("admin transaction form still uploads one receipt", () => {
  test("should attach a receipt on Record Transaction through the shared pipeline and show it ready", async () => {
    const page = await adminCtx.newPage();
    await page.goto("/admin/ledger/all");
    await page.getByRole("button", { name: "Record Transaction" }).click();
    await page.locator("label").filter({ hasText: /^Expense$/ }).click();
    const input = page.locator('input[type="file"][id^="receipt-file-input"]');
    expect(await input.getAttribute("capture")).toBe("environment");
    const uploadResponse = page.waitForResponse((r) => r.url().endsWith("/api/admin/ledger/transactions/upload") && r.request().method() === "POST");

    await input.setInputFiles(png("admin-receipt.png"));

    const res = await uploadResponse;
    expect(res.status()).toBe(200);
    const key = (await res.json()).key as string;
    uploadedKeys.add(key);
    await expect(page.getByText(/ready to attach/)).toBeVisible({ timeout: 30_000 });
    await page.close();
  });
});

test.describe("mobile 360px", () => {
  test("should fit the receipt queue on a 360px screen with 44px Remove buttons and no sideways scroll", async () => {
    const page = await memberCtxA.newPage();
    trackUploads(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/members/reimbursements");
    await page.locator("#reimb-receipts").setInputFiles([png("a-very-long-receipt-file-name-from-the-party-store-final-final.png"), png("two.png"), png("three.png")]);
    await expect(page.getByText("Ready")).toHaveCount(3, { timeout: 60_000 });

    const remove = page.getByRole("button", { name: /^Remove/ });
    for (let i = 0; i < 3; i++) {
      const box = (await remove.nth(i).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, "no horizontal scroll").toBeLessThanOrEqual(0);
    await expect(submitButton(page)).toBeVisible();
    await page.close();
  });

  test("should fit the Receipts dialog and the Mark Paid dialog on a 360px admin screen", async () => {
    const page = await adminCtx.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/admin/ledger/reimbursements");
    const row = page.locator("tr").filter({ hasText: `${TAG} twenty receipts` });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Receipts (20)" }).click();
    const dialog = page.getByRole("dialog");
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();

    await row.getByRole("button", { name: "Mark Paid" }).click();
    const pay = page.getByRole("dialog");
    await expect(page.getByTestId("pay-receipt-count")).toHaveText("20 receipts attached");
    const payBox = (await pay.boundingBox())!;
    expect(payBox.x).toBeGreaterThanOrEqual(0);
    expect(payBox.x + payBox.width).toBeLessThanOrEqual(360);
    await expect(pay.getByRole("button", { name: "Mark Paid" })).toBeVisible();
    await page.close();
  });
});
