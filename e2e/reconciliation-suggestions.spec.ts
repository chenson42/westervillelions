import { test, expect, type Locator, type Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import { signInAsAdmin } from "./helpers/auth";
import { db } from "../src/lib/db";
import {
  ledgerCategories,
  ledgerReconciliationSessions,
} from "../src/lib/db/schema";
import {
  PARTY,
  SESSIONS_API,
  cleanupReconFixtures,
  createAccount,
  entriesOfAccount,
  linesOf,
  loadReconIds,
  markEntriesReconciled,
  seedEntry,
  seedLine,
  seedPermissionUsers,
  seedSession,
  signedInContext,
  type ReconIds,
} from "./helpers/reconciliation-fixtures";

/**
 * Suggested matches, picker order and prefill (DECISION-136).
 * docs/work-log/2026-12-25-smarter-reconciliation-matching.md, E1-E10.
 *
 * All data is invented, on throwaway "E2E QA Recon ..." accounts removed before
 * and after. Shares those fixtures with reconciliation-month.spec.ts, so it
 * relies on the suite's single worker.
 */

let ids: ReconIds;
let consoleErrors: string[] = [];

function watchConsole(page: Page): void {
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(e.message));
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await cleanupReconFixtures();
  ids = await loadReconIds();
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await cleanupReconFixtures();
});

test.beforeEach(async ({ page }) => {
  consoleErrors = [];
  watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, "browser console errors").toEqual([]);
});

const sessionUrl = (id: string) => `/admin/ledger/reconciliation/${id}`;
const row = (page: Page, description: string): Locator =>
  page.getByRole("row").filter({ has: page.getByText(description, { exact: true }) });
const panel = (page: Page) => page.getByRole("region", { name: /^Suggested matches/ });
const confirmButton = (page: Page) => panel(page).getByRole("button", { name: /^Match \d+ ticked$/ });
const pairBox = (page: Page, day: string, amount: string) =>
  panel(page).getByRole("checkbox", { name: `Match the ${day}, 2001 bank row for ${amount}` });
const confirmUrl = (id: string) => `${SESSIONS_API}/${id}/confirm-suggestions`;

/** Entry ids per bank row, by description. */
async function matchesOf(sessionId: string): Promise<Record<string, string[]>> {
  return Object.fromEntries((await linesOf(sessionId)).map((l) => [l.description, l.entryIds]));
}

/** An account with an open March 2001 session and a `line` helper for it. */
async function march(suffix: string) {
  const account = await createAccount(ids, `Suggest ${suffix}`);
  const sessionId = await seedSession({ accountId: account.id, start: "2001-03-01", end: "2001-03-31" });
  const line = (
    date: string,
    cents: number,
    description: string,
    extra: { check?: string; entryIds?: string[] } = {},
  ) =>
    seedLine({
      sessionId,
      accountId: account.id,
      adminUserId: ids.adminUserId,
      date,
      cents,
      description,
      ...extra,
    });
  const entry = (date: string, cents: number, label: string, extra = {}) =>
    seedEntry(ids, account.id, date, cents, label, extra);
  return { account, sessionId, line, entry };
}

test.describe("confirming suggestions (E1-E4)", () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("E1, E2 should match only the ticked pairs, keep a choice over the refresh and bring an unmatched pair back unticked", async ({ page }) => {
    const m = await march("Confirm");
    await m.entry("2001-03-02", 10000, "clear a");
    const b = await m.entry("2001-01-10", -4000, "clear check", { checkNumber: "101" });
    await m.entry("2001-02-03", 2500, "old");
    await m.entry("2001-03-07", 700, "twin one");
    await m.entry("2001-03-07", 700, "twin two");
    await m.line("2001-03-03", 10000, "INVENTED CLEAR A");
    await m.line("2001-03-05", -4000, "INVENTED CHECK", { check: "101" });
    await m.line("2001-03-20", 2500, "INVENTED OLD PAIR");
    await m.line("2001-03-08", 700, "INVENTED AMBIGUOUS");

    await page.goto(sessionUrl(m.sessionId));
    await expect(panel(page).getByRole("heading", { name: "Suggested matches (3)" })).toBeVisible();
    await expect(pairBox(page, "Mar 3", "$100.00")).toBeChecked();
    await expect(pairBox(page, "Mar 5", "-$40.00")).toBeChecked();
    await expect(pairBox(page, "Mar 20", "$25.00")).not.toBeChecked();
    await expect(panel(page)).toContainText("Check number 101 matches.");
    await expect(panel(page)).toContainText("Entry is dated 45 days before the bank row. Check it before ticking.");
    await expect(panel(page)).not.toContainText("INVENTED AMBIGUOUS");
    await expect(confirmButton(page)).toHaveText("Match 2 ticked");

    // E2: an untick survives the refresh a confirm causes.
    await pairBox(page, "Mar 3", "$100.00").uncheck();
    await confirmButton(page).click();
    await expect(page.getByText("Matched 1.", { exact: true })).toBeVisible();
    await expect(panel(page).getByRole("heading", { name: "Suggested matches (2)" })).toBeVisible();
    await expect(pairBox(page, "Mar 3", "$100.00")).not.toBeChecked();
    expect(await matchesOf(m.sessionId)).toMatchObject({
      "INVENTED CHECK": [b],
      "INVENTED CLEAR A": [],
      "INVENTED OLD PAIR": [],
      "INVENTED AMBIGUOUS": [],
    });

    await pairBox(page, "Mar 3", "$100.00").check();
    await confirmButton(page).click();
    await expect(row(page, "INVENTED CLEAR A").getByRole("button", { name: /Matched · 1/ })).toBeVisible();
    await row(page, "INVENTED CLEAR A").getByRole("button", { name: /Matched · 1/ }).click();
    await page.getByRole("button", { name: "Unmatch" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unmatch" }).click();
    await expect(pairBox(page, "Mar 3", "$100.00")).not.toBeChecked();
    await expect(panel(page)).toContainText("You unmatched this");
    expect(await matchesOf(m.sessionId)).toMatchObject({ "INVENTED CLEAR A": [] });
  });

  test("E3 should match what is still clear and list what is not", async ({ page }) => {
    const m = await march("Stale");
    const a = await m.entry("2001-03-02", 10000, "stays clear");
    await m.entry("2001-03-04", 2000, "gets a twin");
    await m.line("2001-03-03", 10000, "INVENTED STAYS");
    await m.line("2001-03-05", 2000, "INVENTED GOES STALE");

    await page.goto(sessionUrl(m.sessionId));
    await expect(confirmButton(page)).toHaveText("Match 2 ticked");
    await m.entry("2001-03-04", 2000, "late twin");
    await confirmButton(page).click();

    const notice = page.getByRole("status").filter({ hasText: "not matched" });
    await expect(notice).toContainText("Matched 1. 1 was not matched:");
    await expect(notice).toContainText("$20.00, bank row of Mar 5, 2001: no longer a clear match; use Match on that row.");
    await expect(panel(page)).toHaveCount(0);
    expect(await matchesOf(m.sessionId)).toEqual({ "INVENTED STAYS": [a], "INVENTED GOES STALE": [] });
    await notice.getByRole("button", { name: "Dismiss" }).click();
    await expect(notice).toHaveCount(0);
  });

  test("E4 should match nothing on a session closed since the page loaded", async ({ page }) => {
    const m = await march("Closed Meanwhile");
    await m.entry("2001-03-02", 10000, "closed meanwhile");
    await m.line("2001-03-03", 10000, "INVENTED CLOSED MEANWHILE");

    await page.goto(sessionUrl(m.sessionId));
    await expect(confirmButton(page)).toBeEnabled();
    await db
      .update(ledgerReconciliationSessions)
      .set({ status: "closed", closedAt: new Date() })
      .where(eq(ledgerReconciliationSessions.id, m.sessionId));
    await confirmButton(page).click();

    await expect(
      page.getByRole("status").filter({ hasText: "This reconciliation is no longer open. Nothing was matched." }),
    ).toBeVisible();
    await expect(panel(page)).toHaveCount(0);
    expect(await matchesOf(m.sessionId)).toEqual({ "INVENTED CLOSED MEANWHILE": [] });
  });
});

test.describe("two requests at once (E10)", () => {
  test.setTimeout(120_000);

  test("E10 should leave one match per row when a confirm races a repeat of itself or a manual match", async ({ page }) => {
    await signInAsAdmin(page);
    const m = await march("Race");
    const a = await m.entry("2001-03-02", 10000, "race a");
    const b = await m.entry("2001-03-02", 2000, "race b");
    const lineA = await m.line("2001-03-03", 10000, "INVENTED RACE A");
    const lineB = await m.line("2001-03-03", 2000, "INVENTED RACE B");
    const confirm = (bankLineId: string, transactionId: string) =>
      page.request.post(confirmUrl(m.sessionId), { data: { pairs: [{ bankLineId, transactionId }] } });

    const twice = await Promise.all([confirm(lineA, a), confirm(lineA, a)]);
    expect(twice.map((r) => r.status())).toEqual([200, 200]);
    const bodies = await Promise.all(twice.map((r) => r.json()));
    expect(bodies.flatMap((x) => x.matched)).toHaveLength(1);
    expect(bodies.flatMap((x) => x.skipped.map((s: { reason: string }) => s.reason))).toEqual(["already_this_pair"]);

    const [confirmed, manual] = await Promise.all([
      confirm(lineB, b),
      page.request.post(`${SESSIONS_API}/${m.sessionId}/match`, { data: { bankLineId: lineB, transactionIds: [b] } }),
    ]);
    expect(confirmed.status()).toBe(200);
    expect([201, 409]).toContain(manual.status());
    expect((await confirmed.json()).matched.length + (manual.status() === 201 ? 1 : 0), "one winner").toBe(1);
    expect(await matchesOf(m.sessionId)).toEqual({ "INVENTED RACE A": [a], "INVENTED RACE B": [b] });
  });
});

test.describe("permissions (E5)", () => {
  test.setTimeout(150_000);

  test("E5 should hide the panel from a viewer, refuse their POST and a signed-out one, and let a recorder confirm a reopened month", async ({ browser, playwright, baseURL }) => {
    const m = await march("Permission");
    const a = await m.entry("2001-03-02", 10000, "perm");
    const lineId = await m.line("2001-03-03", 10000, "INVENTED PERM PAIR");
    await db
      .update(ledgerReconciliationSessions)
      .set({ reopenedAt: new Date() })
      .where(eq(ledgerReconciliationSessions.id, m.sessionId));
    await seedPermissionUsers();
    const body = { data: { pairs: [{ bankLineId: lineId, transactionId: a }] } };

    const anon = await playwright.request.newContext({ baseURL });
    expect((await anon.post(confirmUrl(m.sessionId), body)).status()).toBe(401);
    await anon.dispose();

    const viewOnly = await signedInContext(browser, "viewOnly");
    const recordOnly = await signedInContext(browser, "recordOnly");
    try {
      expect((await viewOnly.request.post(confirmUrl(m.sessionId), body)).status()).toBe(403);
      const viewer = await viewOnly.newPage();
      watchConsole(viewer);
      await viewer.goto(sessionUrl(m.sessionId));
      await expect(viewer.getByRole("heading", { name: "Tie-Out" })).toBeVisible();
      await expect(panel(viewer)).toHaveCount(0);
      expect(await matchesOf(m.sessionId)).toEqual({ "INVENTED PERM PAIR": [] });

      const recorder = await recordOnly.newPage();
      watchConsole(recorder);
      await recorder.goto(sessionUrl(m.sessionId));
      await confirmButton(recorder).click();
      await expect(recorder.getByText("Matched 1.", { exact: true })).toBeVisible();
      expect(await matchesOf(m.sessionId)).toEqual({ "INVENTED PERM PAIR": [a] });
    } finally {
      await viewOnly.close();
      await recordOnly.close();
    }
  });
});

test.describe("picker, prefill and sweep batches (E6-E8)", () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("E6 should list the same amount first, label a check match and still combine two other entries", async ({ page }) => {
    const m = await march("Picker");
    await m.entry("2001-03-04", -900, "near amount");
    await m.entry("2001-01-02", -900, "far check", { checkNumber: "55" });
    const one = await m.entry("2001-03-01", 300, "part one");
    const two = await m.entry("2001-03-02", 700, "part two");
    await m.line("2001-03-05", -900, "INVENTED PICK CHECK", { check: "55" });
    await m.line("2001-03-06", 1000, "INVENTED PICK COMBINED");

    await page.goto(sessionUrl(m.sessionId));
    await row(page, "INVENTED PICK CHECK").getByRole("button", { name: "Match", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Match bank line" });
    const rows = dialog.getByRole("row");
    await expect(rows.nth(1)).toContainText("Same amount as this bank row");
    await expect(rows.nth(2)).toContainText("far check");
    await expect(rows.nth(2)).toContainText("Check # matches");
    await expect(rows.nth(3)).toContainText("near amount");
    await expect(rows.nth(4)).toContainText("Other entries");
    await expect(dialog.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await dialog.getByRole("columnheader", { name: /^Date/ }).click();
    await expect(dialog.getByText("Same amount as this bank row")).toHaveCount(0);
    await dialog.getByRole("button", { name: "Likeliest first" }).click();
    await expect(rows.nth(2)).toContainText("far check");
    await dialog.getByRole("button", { name: "Close" }).click();

    await row(page, "INVENTED PICK COMBINED").getByRole("button", { name: "Match", exact: true }).click();
    await dialog.getByRole("checkbox", { name: new RegExp(`Select ${PARTY} part one for`) }).check();
    await dialog.getByRole("checkbox", { name: new RegExp(`Select ${PARTY} part two for`) }).check();
    await dialog.getByRole("button", { name: "Match selected (2)" }).click();
    await expect(dialog).toBeHidden();
    expect((await matchesOf(m.sessionId))["INVENTED PICK COMBINED"]).toEqual([one, two].sort());
  });

  test("E7 should prefill fund and category from the last similar row and save what is chosen", async ({ page }) => {
    const categories = await db
      .select()
      .from(ledgerCategories)
      .where(
        and(
          eq(ledgerCategories.entityId, ids.clubEntityId),
          eq(ledgerCategories.fundKind, "administrative"),
          eq(ledgerCategories.flow, "expense"),
          eq(ledgerCategories.isActive, true),
        ),
      );
    expect(categories.length, "two active Club expense categories").toBeGreaterThan(1);
    const [used, chosen] = categories;

    const m = await march("Prefill");
    const earlier = await seedSession({ accountId: m.account.id, start: "2001-02-01", end: "2001-02-28" });
    const past = await m.entry("2001-02-03", -1100, "past fee", { categoryId: used.id });
    await seedLine({
      sessionId: earlier,
      accountId: m.account.id,
      adminUserId: ids.adminUserId,
      date: "2001-02-03",
      cents: -1100,
      description: "INVENTED UTILITY 1111",
      entryIds: [past],
    });
    await m.line("2001-03-03", -1200, "INVENTED UTILITY 2222");

    await page.goto(sessionUrl(m.sessionId));
    await row(page, "INVENTED UTILITY 2222").getByRole("button", { name: "Create transaction" }).click();
    const dialog = page.getByRole("dialog", { name: "Create transaction from bank line" });
    const note = "Prefilled from a similar bank row on Feb 3, 2001. Change it if it is wrong.";
    await expect(dialog.getByLabel("Fund")).toHaveValue(ids.fundId);
    await expect(dialog.getByLabel(/^Category/)).toHaveValue(used.id);
    await expect(dialog.getByText(note)).toHaveCount(2);

    await dialog.getByLabel(/^Category/).selectOption(chosen.id);
    await expect(dialog.getByText(note)).toHaveCount(1);
    await dialog.getByRole("button", { name: "Create & Match" }).click();
    await expect(dialog).toBeHidden();
    const created = (await entriesOfAccount(m.account.id)).find((t) => t.id !== past);
    expect(created).toMatchObject({ fundId: ids.fundId, categoryId: chosen.id, amountCents: 1200 });
  });

  test("E8 should hold back sweep batches and suggest a batch of one", async ({ page }) => {
    const m = await march("Sweep");
    const leg = await m.entry("2001-03-01", -9999, "leg whole");
    await m.entry("2000-06-01", 1500, "whole one", { sweepLegTxnId: leg });
    await m.entry("2001-03-01", 2500, "whole two", { sweepLegTxnId: leg });
    // A single entry of the batch total must not be offered for the transfer.
    await m.entry("2001-03-02", 4000, "total lookalike");
    await m.line("2001-03-03", 4000, "INVENTED BATCH TOTAL");

    const partLeg = await m.entry("2001-03-01", -9998, "leg part");
    const cleared = await m.entry("2001-02-01", 100, "part cleared", { sweepLegTxnId: partLeg });
    await markEntriesReconciled([cleared], m.sessionId);
    await m.entry("2001-03-04", 610, "part left", { sweepLegTxnId: partLeg });
    await m.line("2001-03-05", 610, "INVENTED LAST COPY");

    const soloLeg = await m.entry("2001-03-01", -9997, "leg solo");
    await m.entry("2001-03-06", 820, "solo", { sweepLegTxnId: soloLeg });
    await m.line("2001-03-07", 820, "INVENTED SOLO COPY");

    await page.goto(sessionUrl(m.sessionId));
    await expect(panel(page).getByRole("heading", { name: "Suggested matches (1)" })).toBeVisible();
    await expect(panel(page)).toContainText("INVENTED SOLO COPY");
  });
});

test.describe("360px (E9)", () => {
  test.setTimeout(120_000);
  test.use({ viewport: { width: 360, height: 740 } });

  test("E9 should stack the pairs without overflow and keep the Match button after the last pair", async ({ page }, info) => {
    const m = await march("Phone");
    for (let day = 3; day <= 8; day++) {
      await m.entry(`2001-03-0${day}`, day * 100, `phone ${day} with a fairly long payee name`);
      await m.line(`2001-03-0${day}`, day * 100, `INVENTED-PHONE-DESCRIPTION-WITH-NO-SPACES-${day}0000000000`);
    }
    await signInAsAdmin(page);
    await page.goto(sessionUrl(m.sessionId));
    await expect(panel(page).getByRole("heading", { name: "Suggested matches (6)" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("360-suggestions.png"), fullPage: true, caret: "initial" });

    const box = await panel(page).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(360);
    expect(await panel(page).evaluate((el) => el.scrollWidth - el.clientWidth), "no sideways scroll").toBeLessThanOrEqual(0);

    const target = panel(page).locator("label").first();
    const size = await target.boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(44);
    expect(size!.height).toBeGreaterThanOrEqual(44);

    // The button follows the last pair: no inner scroll box, so no pair is hidden above it.
    const list = panel(page).locator("ul");
    expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight), "no inner scrolling").toBeLessThanOrEqual(0);
    const last = await list.locator("li").last().boundingBox();
    const button = await confirmButton(page).boundingBox();
    expect(button!.y).toBeGreaterThanOrEqual(last!.y + last!.height);
  });
});
