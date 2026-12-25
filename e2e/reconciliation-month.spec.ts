import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { signInAsAdmin } from "./helpers/auth";
import { easternDateString } from "../src/lib/eastern-date";
import {
  PARTY,
  SESSIONS_API,
  auditCount,
  auditFor,
  chaseCsv,
  cleanupReconFixtures,
  createAccount,
  csvFile,
  entriesOfAccount,
  linesOf,
  loadReconIds,
  markEntriesReconciled,
  seedEntry,
  seedLine,
  seedPermissionUsers,
  seedSession,
  sessionRow,
  signedInContext,
  uploadOver,
  type CsvRow,
  type ReconIds,
} from "./helpers/reconciliation-fixtures";

/**
 * Month-long bank reconciliation (DECISION-135).
 * docs/work-log/2026-12-25-month-long-reconciliation.md, scenarios E1-E10, plus
 * the server-enforced permission table, the close and upload guards, and legacy
 * sessions.
 *
 * All data is invented and lives on throwaway "E2E QA Recon ..." accounts,
 * removed before and after (see helpers/reconciliation-fixtures.ts).
 */

const GHOST = "11111111-1111-4111-8111-111111111111";

let ids: ReconIds;
let consoleErrors: string[] = [];

/** Console errors and uncaught page errors. A 4xx the test provokes on purpose
 *  shows as "Failed to load resource" and is not a defect. */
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

test.beforeEach(({ page }) => {
  consoleErrors = [];
  watchConsole(page);
});

test.afterEach(() => {
  expect(consoleErrors, "browser console errors").toEqual([]);
});

// ---------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------

const sessionUrl = (id: string) => `/admin/ledger/reconciliation/${id}`;
const row = (page: Page, description: string): Locator =>
  page.getByRole("row").filter({ has: page.getByText(description, { exact: true }) });
const closeButton = (page: Page) => page.getByRole("button", { name: "Close session" });
const fileInput = (page: Page) => page.locator('input[type="file"]');
const openingField = (page: Page) => page.getByLabel("Opening balance ($)");
const closingField = (page: Page) => page.getByLabel("Closing balance ($)");

async function upload(page: Page, rows: CsvRow[], name?: string): Promise<void> {
  await fileInput(page).setInputFiles(csvFile(rows, name));
}

async function matchRow(page: Page, description: string, entryLabel: string): Promise<void> {
  await row(page, description).getByRole("button", { name: "Match", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Match bank line" });
  await dialog.getByRole("checkbox", { name: new RegExp(`Select ${PARTY} ${entryLabel} for`) }).check();
  await dialog.getByRole("button", { name: "Match selected (1)" }).click();
  await expect(dialog).toBeHidden();
  await expect(row(page, description).getByRole("button", { name: /Matched · 1/ })).toBeVisible();
}

/** Month bounds of the Eastern "today" month, shifted by `offset` months. */
function month(offset: number): { start: string; end: string; endLong: string } {
  const [y, m] = easternDateString(new Date()).split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1 + offset, 1));
  const end = new Date(Date.UTC(y, m + offset, 0));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
    endLong: end.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
  };
}

// ---------------------------------------------------------------------------
// E1-E7: a whole month, blank start to close and reopen
// ---------------------------------------------------------------------------

test.describe("a month of reconciliation (E1-E7)", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  let account: { id: string; name: string };
  let marchId = "";
  let aprilId = "";

  const FIRST: CsvRow[] = [
    { date: "2001-03-10", description: "INVENTED PENDING CARD", cents: -1500, balanceCents: null },
    { date: "2001-03-10", description: "INVENTED PENDING DEPOSIT", cents: 6000, balanceCents: null },
    { date: "2001-03-08", description: "INVENTED DEPOSIT C", cents: 2500, balanceCents: 108500 },
    { date: "2001-03-05", description: "INVENTED CHECK 101", cents: -4000, balanceCents: 106000, check: "101" },
    { date: "2001-03-03", description: "INVENTED DEPOSIT A", cents: 10000, balanceCents: 110000 },
  ];
  const SECOND: CsvRow[] = [
    { date: "2001-03-11", description: "INVENTED DEPOSIT D", cents: 6000, balanceCents: 113000 },
    { date: "2001-03-10", description: "INVENTED CARD POSTED", cents: -1500, balanceCents: 107000 },
    { date: "2001-03-09", description: "INVENTED DEPOSIT C REWORDED", cents: 2500, balanceCents: 108500 },
    FIRST[3],
    FIRST[4],
  ];

  test.beforeAll(async () => {
    account = await createAccount(ids, "Month Checking");
    await seedEntry(ids, account.id, "2001-03-03", 10000, "deposit a");
    await seedEntry(ids, account.id, "2001-03-05", -4000, "check 101");
    await seedEntry(ids, account.id, "2001-03-10", -1500, "card");
    await seedEntry(ids, account.id, "2001-03-11", 6000, "deposit d");
  });

  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("E1 should create a session with both balances blank and show nothing as zero", async ({ page }) => {
    await page.goto("/admin/ledger/reconciliation");
    await page.getByRole("button", { name: "New session" }).click();
    const dialog = page.getByRole("dialog", { name: "New reconciliation session" });
    await dialog.getByLabel("Bank account").selectOption({ label: `${account.name} (…0000)` });

    // No session on the account yet: the previous month is proposed, balances blank.
    const previous = month(-1);
    await expect(dialog.getByLabel("Statement start")).toHaveValue(previous.start);
    await expect(dialog.getByLabel("Statement end")).toHaveValue(previous.end);
    await expect(dialog.getByLabel("Opening balance ($)")).toHaveValue("");

    await dialog.getByLabel("Statement start").fill("2001-03-01");
    await dialog.getByLabel("Statement end").fill("2001-03-31");
    await dialog.getByRole("button", { name: "Create session" }).click();
    await page.waitForURL(/\/admin\/ledger\/reconciliation\/[0-9a-f-]{36}$/);
    marchId = page.url().split("/").pop()!;

    await expect(page.getByText("Upload your first download to start matching.")).toBeVisible();
    await expect(page.getByText("No bank rows yet. Upload your first download above.")).toBeVisible();
    await expect(page.getByText("Not entered")).toHaveCount(2);
    await expect(page.getByText("Enter the closing balance when the statement arrives.")).toBeVisible();
    await expect(page.getByText("Enter the statement opening and closing balances.")).toBeVisible();
    await expect(
      page.getByText("Upload a download made after March 31, 2001, so nothing from the end of the month is missed."),
    ).toBeVisible();
    await expect(page.getByText("Enter the statement closing balance to see the balance the books should show.")).toBeVisible();
    await expect(closeButton(page)).toBeDisabled();
    await expect(openingField(page)).toHaveValue("");
    await expect(closingField(page)).toHaveValue("");
    await expect(page.getByRole("main").getByText(/NaN|Does not balance/)).toHaveCount(0);

    const stored = await sessionRow(marchId);
    expect(stored.openingBalanceCents).toBeNull();
    expect(stored.closingBalanceCents).toBeNull();

    await page.goto("/admin/ledger/reconciliation");
    const listRow = page.getByRole("row").filter({ hasText: account.name });
    await expect(listRow).toContainText("no bank activity yet");
    await expect(listRow).toContainText("awaiting statement");
    await expect(listRow.getByRole("cell", { name: "—" })).toHaveCount(2);
  });

  test("E2 should load posted rows, count pending rows and check the running balance once the opening is saved", async ({ page }) => {
    await page.goto(sessionUrl(marchId));
    await upload(page, FIRST);

    await expect(page.getByRole("status").filter({ hasText: "new rows added" })).toHaveText(
      "3 new rows added, 0 already loaded. 2 pending rows were not loaded. They load once the bank posts them.",
    );
    await expect(page.getByText(/Bank activity loaded through March 8, 2001 \(uploaded /)).toBeVisible();
    await expect(page.getByText("Enter the opening balance to check these rows against the bank.")).toBeVisible();
    await expect(page.getByText("INVENTED PENDING CARD")).toHaveCount(0);
    expect(await linesOf(marchId)).toHaveLength(3);

    const auditsBefore = await auditCount();
    await openingField(page).fill("1000.00");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByText("Matches the bank's balance through Mar 8: $1085.00.")).toBeVisible();
    const stored = await sessionRow(marchId);
    expect(stored.openingBalanceCents).toBe(100000);
    expect(stored.closingBalanceCents).toBeNull();
    expect(await auditCount(), "a first entry writes no audit row").toBe(auditsBefore);

    await page.reload();
    await expect(openingField(page)).toHaveValue("1000.00");
    await expect(page.getByText("3 bank rows are still unmatched.")).toBeVisible();
    await expect(page.getByText("Bank activity is loaded through March 8, 2001. Entries newer than that will look outstanding.")).toBeVisible();
  });

  test("E3 should match two rows and create the third entry from its bank row", async ({ page }) => {
    await page.goto(sessionUrl(marchId));
    await matchRow(page, "INVENTED DEPOSIT A", "deposit a");
    await matchRow(page, "INVENTED CHECK 101", "check 101");

    await row(page, "INVENTED DEPOSIT C").getByRole("button", { name: "Create transaction" }).click();
    const dialog = page.getByRole("dialog", { name: "Create transaction from bank line" });
    await dialog.getByLabel(/^Payer/).fill(`${PARTY} created`);
    await dialog.getByRole("button", { name: "Create & Match" }).click();
    await expect(row(page, "INVENTED DEPOSIT C").getByRole("button", { name: /Matched · 1/ })).toBeVisible();

    expect((await linesOf(marchId)).map((l) => l.entryIds.length)).toEqual([1, 1, 1]);
    expect(await entriesOfAccount(account.id)).toHaveLength(5);
  });

  test("E4 should add only new rows on an overlapping download and flag the reworded one", async ({ page }) => {
    const before = await linesOf(marchId);
    await page.goto(sessionUrl(marchId));
    await upload(page, SECOND);

    await expect(page.getByRole("status").filter({ hasText: "new rows added" })).toHaveText(
      "3 new rows added, 2 already loaded. 1 row is marked Not in the latest download.",
    );
    await expect(row(page, "INVENTED DEPOSIT C").getByText("Not in the latest download")).toBeVisible();
    await expect(page.getByText("Not in the latest download", { exact: true })).toHaveCount(1);
    await expect(
      page.getByText(
        "The rows here differ from the bank's balance by $25.00. The bank shows $1130.00 at Mar 11. The opening balance may be wrong, or a row may be missing or listed twice.",
      ),
    ).toBeVisible();

    const after = await linesOf(marchId);
    expect(after).toHaveLength(6);
    for (const old of before) {
      const now = after.find((l) => l.id === old.id);
      expect(now, `row ${old.description} keeps its id`).toBeDefined();
      expect(now!.matchIds).toEqual(old.matchIds);
      expect(now!.notInLatest).toBe(old.description === "INVENTED DEPOSIT C");
    }
  });

  test("E5 should remove the flagged row, rematch its entry, and find nothing new on a repeat upload", async ({ page }) => {
    const entriesBefore = await entriesOfAccount(account.id);
    await page.goto(sessionUrl(marchId));
    await page.getByRole("button", { name: "Remove the Mar 8 row for $25.00" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Remove this bank row?" });
    await expect(confirm).toContainText(
      "This deletes the Mar 8 row for $25.00 from this session. Its 1 matched ledger entry goes back to unmatched. No ledger entry is changed or deleted.",
    );
    await confirm.getByRole("button", { name: "Remove row" }).click();
    await expect(page.getByText("Row removed. 1 ledger entry is unmatched again.")).toBeVisible();
    await expect(page.getByText("Not in the latest download", { exact: true })).toHaveCount(0);

    expect(await entriesOfAccount(account.id)).toEqual(expect.arrayContaining(entriesBefore));
    expect(await entriesOfAccount(account.id)).toHaveLength(entriesBefore.length);
    const audits = await auditFor(marchId, "reconciliation_line_removed");
    expect(audits).toHaveLength(1);
    expect(`${audits[0].before} ${audits[0].details}`).not.toContain("INVENTED");

    await matchRow(page, "INVENTED DEPOSIT C REWORDED", "created");
    await matchRow(page, "INVENTED CARD POSTED", "card");
    await matchRow(page, "INVENTED DEPOSIT D", "deposit d");
    await expect(page.getByText("Matches the bank's balance through Mar 11: $1130.00.")).toBeVisible();

    const matched = await linesOf(marchId);
    await upload(page, SECOND);
    await expect(page.getByRole("status").filter({ hasText: "No new rows" })).toHaveText(
      "No new rows. Loaded through Mar 11.",
    );
    await expect.poll(async () => (await linesOf(marchId)).map((l) => [l.id, l.notInLatest, l.matchIds])).toEqual(
      matched.map((l) => [l.id, false, l.matchIds]),
    );
  });

  test("E6 should close once the closing balance is entered, and start April from March's closing", async ({ page }) => {
    await page.goto(sessionUrl(marchId));
    await expect(closeButton(page)).toBeDisabled();
    await expect(page.getByText("Enter the statement closing balance.", { exact: true })).toBeVisible();

    await closingField(page).fill("1130.00");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(closeButton(page)).toBeEnabled();
    await expect(page.getByText("Before you can close:")).toHaveCount(0);
    await closeButton(page).click();
    await expect(page.getByText("Session closed — 5 transactions reconciled.")).toBeVisible();

    await expect.poll(async () => (await sessionRow(marchId)).status).toBe("closed");
    const entries = await entriesOfAccount(account.id);
    expect(entries.filter((t) => t.reconciled && t.reconciledSessionId === marchId)).toHaveLength(5);
    await expect(fileInput(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save balances" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remove the/ })).toHaveCount(0);

    await page.goto("/admin/ledger/reconciliation");
    await expect(page.getByRole("row").filter({ hasText: account.name })).toContainText("Closed");

    // April: period after March, opening prefilled from March's closing.
    await page.getByRole("button", { name: "New session" }).click();
    const dialog = page.getByRole("dialog", { name: "New reconciliation session" });
    await dialog.getByLabel("Bank account").selectOption({ label: `${account.name} (…0000)` });
    await expect(dialog.getByLabel("Statement start")).toHaveValue("2001-04-01");
    await expect(dialog.getByLabel("Statement end")).toHaveValue("2001-04-30");
    await expect(dialog.getByLabel("Opening balance ($)")).toHaveValue("1130.00");
    await dialog.getByRole("button", { name: "Create session" }).click();
    await page.waitForURL(/\/admin\/ledger\/reconciliation\/[0-9a-f-]{36}$/);
    aprilId = page.url().split("/").pop()!;
    expect((await sessionRow(aprilId)).openingBalanceCents).toBe(113000);
    await expect(page.getByRole("note")).toHaveCount(0);

    await openingField(page).fill("900.00");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByRole("note")).toContainText("Opening $900.00 does not match March's closing $1130.00.");
    expect((await sessionRow(aprilId)).openingBalanceCents, "nothing changes without a click").toBe(90000);

    // "Use $X" with a closing balance typed but not saved.
    await closingField(page).fill("1200.00");
    await page.getByRole("button", { name: "Use $1130.00" }).click();
    await expect(page.getByRole("note")).toHaveCount(0);
    await expect(openingField(page)).toHaveValue("1130.00");
    await expect(closingField(page)).toHaveValue("1200.00");
    const april = await sessionRow(aprilId);
    expect(april.openingBalanceCents).toBe(113000);
    expect(april.closingBalanceCents, "the typed closing is not saved by Use").toBeNull();
  });

  test("E7 should reopen, refuse to close on a wrong closing balance, and close again", async ({ page }) => {
    await page.goto(sessionUrl(marchId));
    await page.getByRole("button", { name: "Reopen session" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reopen" }).click();
    await expect(closeButton(page)).toBeVisible();
    expect((await entriesOfAccount(account.id)).filter((t) => t.reconciled)).toHaveLength(0);
    expect((await linesOf(marchId)).filter((l) => l.entryIds.length === 1)).toHaveLength(5);

    await closingField(page).fill("1131.00");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByText("Does not balance: off by $1.00.")).toBeVisible();
    await expect(closeButton(page)).toBeDisabled();
    expect(await auditFor(marchId, "reconciliation_balances_changed")).toHaveLength(1);
    const api = await page.request.post(`${SESSIONS_API}/${marchId}/close`);
    expect(api.status()).toBe(400);
    expect((await api.json()).code).toBe("close_blocked");

    await closingField(page).fill("1130.00");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(closeButton(page)).toBeEnabled();
    expect(await auditFor(marchId, "reconciliation_balances_changed")).toHaveLength(2);
    await closeButton(page).click();
    await expect.poll(async () => (await sessionRow(marchId)).status).toBe("closed");
  });
});

// ---------------------------------------------------------------------------
// E8: a reopened month whose stored row was still pending
// ---------------------------------------------------------------------------

test.describe("a reopened month with a pending-style row (E8)", () => {
  test.setTimeout(120_000);

  test("E8 should flag the old row, let it be removed and rematched, and touch no ledger entry", async ({ page }) => {
    const account = await createAccount(ids, "Reopened Checking");
    const early = await seedEntry(ids, account.id, "2001-01-05", 1000, "early");
    const late = await seedEntry(ids, account.id, "2001-01-20", 2500, "late");
    const sessionId = await seedSession({
      accountId: account.id,
      start: "2001-01-01",
      end: "2001-01-31",
      opening: 100000,
      closing: 103500,
      uploadedAt: new Date("2001-02-02T12:00:00Z"),
      status: "closed",
    });
    const base = { sessionId, accountId: account.id, adminUserId: ids.adminUserId };
    await seedLine({ ...base, date: "2001-01-05", cents: 1000, description: "INVENTED EARLIER", balanceCents: 101000, entryIds: [early] });
    const oldLine = await seedLine({ ...base, date: "2001-01-20", cents: 2500, description: "INVENTED WAS PENDING", balanceCents: null, entryIds: [late] });
    await markEntriesReconciled([early, late], sessionId);

    await signInAsAdmin(page);
    await page.goto(sessionUrl(sessionId));
    await page.getByRole("button", { name: "Reopen session" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Reopen" }).click();
    await expect(fileInput(page)).toBeVisible();

    await upload(page, [
      { date: "2001-01-22", description: "INVENTED POSTED VERSION", cents: 2500, balanceCents: 103500 },
      { date: "2001-01-05", description: "INVENTED EARLIER", cents: 1000, balanceCents: 101000 },
    ]);
    await expect(row(page, "INVENTED WAS PENDING").getByText("Not in the latest download")).toBeVisible();
    await expect(row(page, "INVENTED POSTED VERSION")).toContainText("Unmatched");
    await expect(page.getByText("The rows here differ from the bank's balance by $25.00.", { exact: false })).toBeVisible();

    await page.getByRole("button", { name: "Remove the Jan 20 row for $25.00" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove row" }).click();
    await expect(page.getByText("INVENTED WAS PENDING")).toHaveCount(0);
    await matchRow(page, "INVENTED POSTED VERSION", "late");
    await closeButton(page).click();
    await expect.poll(async () => (await sessionRow(sessionId)).status).toBe("closed");

    const entries = await entriesOfAccount(account.id);
    expect(entries.map((t) => t.id).sort()).toEqual([early, late].sort());
    expect(entries.every((t) => t.reconciled && t.reconciledSessionId === sessionId)).toBe(true);
    expect((await linesOf(sessionId)).some((l) => l.id === oldLine)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// E9 and the upload, balance and close guards
// ---------------------------------------------------------------------------

test.describe("guards (E9)", () => {
  test.setTimeout(120_000);

  const LOADED: CsvRow[] = [
    { date: "2001-05-12", description: "INVENTED MAY TWO", cents: -700, balanceCents: 100300 },
    { date: "2001-05-04", description: "INVENTED MAY ONE", cents: 1000, balanceCents: 101000 },
  ];

  test.beforeEach(async ({ page }) => {
    await signInAsAdmin(page);
  });

  test("should hold a file that looks like another account until confirmed, and offer it again after Cancel", async ({ page }) => {
    const account = await createAccount(ids, "Wrong File Checking");
    const sessionId = await seedSession({ accountId: account.id, start: "2001-05-01", end: "2001-05-31" });
    expect((await uploadOver(page.request, sessionId, LOADED)).status()).toBe(201);
    const before = { lines: await linesOf(sessionId), session: await sessionRow(sessionId) };
    const extra: CsvRow[] = [{ date: "2001-05-20", description: "INVENTED OTHER ACCOUNT", cents: 500, balanceCents: 100800 }, ...LOADED];
    const name = "Chase1111_Activity_20010531.CSV";

    await page.goto(sessionUrl(sessionId));
    const dialog = page.getByRole("alertdialog", { name: "This file looks like a different account" });
    await upload(page, extra, name);
    await expect(dialog).toContainText(`The file name is for a different account than ${account.name} (…0000).`);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    expect(await linesOf(sessionId)).toEqual(before.lines);
    expect(await sessionRow(sessionId)).toEqual(before.session);

    // The same file again, after Cancel.
    await upload(page, extra, name);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Load it anyway" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1 new row added, 2 already loaded." })).toBeVisible();
    expect(await linesOf(sessionId)).toHaveLength(3);

    // A renamed file that shares no row with what is loaded for its dates.
    await upload(
      page,
      [
        { date: "2001-05-25", description: "INVENTED STRANGER B", cents: 100, balanceCents: 5100 },
        { date: "2001-05-02", description: "INVENTED STRANGER A", cents: 100, balanceCents: 5000 },
      ],
      "download.csv",
    );
    await expect(dialog).toContainText("None of the rows already loaded for these dates are in this file.");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(await linesOf(sessionId)).toHaveLength(3);
  });

  test("should keep identical same-day rows as a count, flag nothing outside a file's range, and ignore an older file", async ({ page }) => {
    const account = await createAccount(ids, "Identical Checking");
    const sessionId = await seedSession({ accountId: account.id, start: "2001-05-01", end: "2001-05-31" });
    const fee: CsvRow = { date: "2001-05-09", description: "INVENTED FEE", cents: -100, balanceCents: 99800 };
    const early: CsvRow = { date: "2001-05-02", description: "INVENTED EARLY", cents: 100, balanceCents: 100100 };
    const send = async (rows: CsvRow[]) => {
      const res = await uploadOver(page.request, sessionId, rows);
      expect(res.status()).toBe(201);
      return res.json();
    };

    expect((await send([fee, fee, early])).added).toBe(3);
    const two = await linesOf(sessionId);
    expect(await send([fee, fee, early])).toMatchObject({ added: 0, alreadyLoaded: 3, markedNotInFile: 0 });
    expect(await send([fee, fee, fee, early])).toMatchObject({ added: 1, alreadyLoaded: 3, markedNotInFile: 0 });
    const three = await linesOf(sessionId);
    expect(three).toHaveLength(4);
    for (const l of two) expect(three.map((t) => t.id)).toContain(l.id);

    // Ends before what is loaded: adds its new row, flags nothing, does not count as the latest download.
    const before = await sessionRow(sessionId);
    const older: CsvRow = { date: "2001-05-03", description: "INVENTED BACKDATED", cents: 50, balanceCents: 100150 };
    expect(await send([older, early])).toMatchObject({ added: 1, olderFile: true, markedNotInFile: 0 });
    const after = await sessionRow(sessionId);
    expect(after.uploadedAt).toEqual(before.uploadedAt);
    expect(after.csvFilename).toBe(before.csvFilename);
    expect(after.bankBalanceCents).toBe(before.bankBalanceCents);
    expect(after.bankBalanceDate).toBe(before.bankBalanceDate);
  });

  test("should write nothing for an unreadable file and accept a header-only one", async ({ page }) => {
    const account = await createAccount(ids, "Bad File Checking");
    const sessionId = await seedSession({ accountId: account.id, start: "2001-05-01", end: "2001-05-31" });
    const post = (buffer: Buffer) =>
      page.request.post(`${SESSIONS_API}/${sessionId}/upload`, {
        multipart: { file: { name: "Chase0000_Activity_x.CSV", mimeType: "text/csv", buffer } },
      });

    expect((await post(Buffer.from(""))).status()).toBe(400);
    expect((await post(Buffer.from("a,b,c\n1,2,3\n"))).status()).toBe(400);
    expect((await post(Buffer.from([0xff, 0xfe, 0x00, 0xc3]))).status()).toBe(400);
    expect((await post(Buffer.alloc(2 * 1024 * 1024 + 1, "a"))).status()).toBe(413);
    const bad = await post(Buffer.from(chaseCsv(LOADED).replace("10.00,MISC", "ten,MISC")));
    expect(bad.status()).toBe(400);
    expect((await bad.json()).error).toContain("Row 2");
    expect(await linesOf(sessionId)).toHaveLength(0);
    expect((await sessionRow(sessionId)).uploadedAt).toBeNull();

    const empty = await post(Buffer.from(chaseCsv([])));
    expect(empty.status()).toBe(201);
    expect(await empty.json()).toMatchObject({ rowsInFile: 0, added: 0 });
    expect((await sessionRow(sessionId)).uploadedAt).not.toBeNull();
  });

  test("should keep an entered 0.00 as zero, refuse non-numbers, and clear back to blank", async ({ page }) => {
    const account = await createAccount(ids, "Zero Checking");
    await page.goto("/admin/ledger/reconciliation");
    await page.getByRole("button", { name: "New session" }).click();
    const dialog = page.getByRole("dialog", { name: "New reconciliation session" });
    await dialog.getByLabel("Bank account").selectOption({ label: `${account.name} (…0000)` });
    await dialog.getByLabel("Statement start").fill("2001-02-01");
    await dialog.getByLabel("Statement end").fill("2001-02-28");
    await dialog.getByLabel("Opening balance ($)").fill("abc");
    await dialog.getByRole("button", { name: "Create session" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Enter a number like 1234.56, or leave it blank.");
    await dialog.getByLabel("Opening balance ($)").fill("0.00");
    await dialog.getByRole("button", { name: "Create session" }).click();
    await page.waitForURL(/\/admin\/ledger\/reconciliation\/[0-9a-f-]{36}$/);
    const sessionId = page.url().split("/").pop()!;
    expect(await sessionRow(sessionId)).toMatchObject({ openingBalanceCents: 0, closingBalanceCents: null });
    await expect(openingField(page)).toHaveValue("0.00");
    await expect(page.getByText("Not entered")).toHaveCount(1);
    await expect(page.getByText("Enter the statement closing balance.", { exact: true })).toBeVisible();

    await closingField(page).fill("0");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByText("Not entered")).toHaveCount(0);
    await page.reload();
    await expect(closingField(page)).toHaveValue("0.00");
    expect(await sessionRow(sessionId)).toMatchObject({ openingBalanceCents: 0, closingBalanceCents: 0 });
    expect(await auditFor(sessionId, "reconciliation_balances_changed")).toHaveLength(0);

    await closingField(page).fill("abc");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveText("Enter a number like 1234.56, or leave it blank.");
    await closingField(page).fill("");
    await page.getByRole("button", { name: "Save balances" }).click();
    await expect(page.getByText("Not entered")).toHaveCount(1);
    expect(await sessionRow(sessionId)).toMatchObject({ openingBalanceCents: 0, closingBalanceCents: null });
    expect(await auditFor(sessionId, "reconciliation_balances_changed")).toHaveLength(1);

    for (const data of [
      { closingBalanceCents: "100" },
      { closingBalanceCents: 1.5 },
      { closingBalanceCents: 2147483648 },
      {},
    ]) {
      const res = await page.request.patch(`${SESSIONS_API}/${sessionId}`, { data });
      expect(res.status(), JSON.stringify(data)).toBe(400);
      expect((await res.json()).code).toBe("invalid_balance");
    }
  });

  test("should not close a month still in progress, however complete it looks", async ({ page }) => {
    const account = await createAccount(ids, "Current Month Checking");
    const now = month(0);
    const entry = await seedEntry(ids, account.id, now.start, 1000, "current");
    const sessionId = await seedSession({ accountId: account.id, start: now.start, end: now.end, opening: 0, closing: 1000 });
    expect(
      (await uploadOver(page.request, sessionId, [{ date: now.start, description: "INVENTED CURRENT", cents: 1000, balanceCents: 1000 }])).status(),
    ).toBe(201);
    const [line] = await linesOf(sessionId);
    expect(
      (await page.request.post(`${SESSIONS_API}/${sessionId}/match`, { data: { bankLineId: line.id, transactionIds: [entry] } })).status(),
    ).toBe(201);

    await page.goto(sessionUrl(sessionId));
    await expect(
      page.getByText(`Upload a download made after ${now.endLong}, so nothing from the end of the month is missed.`),
    ).toBeVisible();
    await expect(closeButton(page)).toBeDisabled();
    const res = await page.request.post(`${SESSIONS_API}/${sessionId}/close`);
    expect(res.status()).toBe(400);
    expect((await res.json()).blockers.map((b: { code: string }) => b.code)).toEqual(["upload_not_after_period_end"]);
    expect((await sessionRow(sessionId)).status).toBe("open");
  });

  test("should name every reason Close is blocked after matched entries are edited, moved, voided or deleted", async ({ page }) => {
    const { db } = await import("../src/lib/db");
    const { ledgerTransactions } = await import("../src/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    const account = await createAccount(ids, "Mismatch Checking");
    const other = await createAccount(ids, "Mismatch Other");
    const a = await seedEntry(ids, account.id, "2001-02-03", 300, "batch a");
    const b = await seedEntry(ids, account.id, "2001-02-03", 700, "batch b");
    const c = await seedEntry(ids, account.id, "2001-02-04", 500, "moved");
    const sessionId = await seedSession({
      accountId: account.id, start: "2001-02-01", end: "2001-02-28", opening: 0, closing: 1500, uploadedAt: new Date(),
    });
    const base = { sessionId, accountId: account.id, adminUserId: ids.adminUserId };
    const batch = await seedLine({ ...base, date: "2001-02-03", cents: 1000, description: "INVENTED BATCH", entryIds: [a, b] });
    await seedLine({ ...base, date: "2001-02-04", cents: 500, description: "INVENTED SINGLE", entryIds: [c] });

    // One entry of the batch is deleted through the ledger's own route.
    const del = await page.request.delete(`/api/admin/ledger/transactions/${b}`, {
      data: { reason: `${PARTY} e2e delete of a matched entry` },
    });
    expect(del.status()).toBe(200);
    await db.update(ledgerTransactions).set({ bankAccountId: other.id, status: "void" }).where(eq(ledgerTransactions.id, c));

    await page.goto(sessionUrl(sessionId));
    for (const text of [
      "1 matched row no longer adds up. Unmatch it and match again.",
      "A matched ledger entry is no longer posted. Unmatch it before closing.",
      "A matched ledger entry is now on a different bank account. Unmatch it before closing.",
    ]) {
      await expect(page.getByText(text)).toBeVisible();
    }
    await expect(row(page, "INVENTED BATCH")).toContainText("Entries no longer add up to this row; unmatch and match again");
    await expect(closeButton(page)).toBeDisabled();
    const res = await page.request.post(`${SESSIONS_API}/${sessionId}/close`);
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.blockers.map((x: { code: string }) => x.code)).toEqual([
      "entries_mismatch",
      "transaction_not_posted",
      "transaction_account_mismatch",
    ]);
    expect(body.blockers[0].bankLineIds).toEqual([batch]);
    expect((await entriesOfAccount(account.id)).filter((t) => t.reconciled)).toHaveLength(0);

    // The audit row the ledger delete wrote is this test's own.
    const { ledgerAuditLog } = await import("../src/lib/db/schema");
    const { like, and } = await import("drizzle-orm");
    await db
      .delete(ledgerAuditLog)
      .where(and(eq(ledgerAuditLog.action, "transaction_deleted"), like(ledgerAuditLog.details, `%${PARTY} e2e delete%`)));
  });

  test("should refuse every write on a closed session and give one 404 for unknown, malformed and foreign ids", async ({ page }) => {
    const account = await createAccount(ids, "Closed Checking");
    const entry = await seedEntry(ids, account.id, "2001-02-03", 900, "closed");
    const closedId = await seedSession({
      accountId: account.id, start: "2001-02-01", end: "2001-02-28", opening: 0, closing: 900,
      uploadedAt: new Date("2001-03-02T12:00:00Z"), status: "closed",
    });
    const openId = await seedSession({ accountId: account.id, start: "2001-03-01", end: "2001-03-31" });
    const closedLine = await seedLine({
      sessionId: closedId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-02-03", cents: 900, description: "INVENTED CLOSED ROW", entryIds: [entry],
    });
    const openLine = await seedLine({
      sessionId: openId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-03-03", cents: 100, description: "INVENTED OPEN ROW",
    });
    const snapshot = { session: await sessionRow(closedId), lines: await linesOf(closedId) };
    const r = page.request;
    const url = `${SESSIONS_API}/${closedId}`;

    const refused: [string, Awaited<ReturnType<typeof r.get>>][] = [
      ["upload", await uploadOver(r, closedId, LOADED)],
      ["balances", await r.patch(url, { data: { closingBalanceCents: 1 } })],
      ["remove", await r.delete(`${url}/bank-lines/${closedLine}`)],
      ["match", await r.post(`${url}/match`, { data: { bankLineId: closedLine, transactionIds: [entry] } })],
      ["unmatch", await r.delete(`${url}/match/${snapshot.lines[0].matchIds[0]}`)],
      ["close", await r.post(`${url}/close`)],
    ];
    for (const [name, res] of refused) {
      expect(res.status(), name).toBe(409);
      expect((await res.json()).code, name).toBe("session_not_open");
    }
    const create = await r.post(`${url}/create-from-bank-line`, {
      data: { bankLineId: closedLine, fundId: ids.fundId, flow: "income", party: `${PARTY} refused` },
    });
    expect(create.status(), "create").toBe(409);
    expect((await r.delete(url)).status(), "discard").toBe(409);
    expect(await sessionRow(closedId)).toEqual(snapshot.session);
    expect(await linesOf(closedId)).toEqual(snapshot.lines);
    expect(await entriesOfAccount(account.id)).toHaveLength(1);

    for (const lineId of [closedLine, GHOST, "not-a-uuid"]) {
      const res = await r.delete(`${SESSIONS_API}/${openId}/bank-lines/${lineId}`);
      expect(res.status(), `remove ${lineId}`).toBe(404);
      expect((await res.json()).code).toBe("line_not_found");
    }
    expect((await r.post(`${SESSIONS_API}/${openId}/match`, { data: { bankLineId: closedLine, transactionIds: [entry] } })).status()).toBe(404);
    expect(
      (await r.post(`${SESSIONS_API}/${openId}/create-from-bank-line`, {
        data: { bankLineId: closedLine, fundId: ids.fundId, flow: "income", party: `${PARTY} foreign` },
      })).status(),
    ).toBe(404);
    for (const bad of [GHOST, "not-a-uuid"]) {
      expect((await r.get(`${SESSIONS_API}/${bad}`)).status()).toBe(404);
      expect((await r.patch(`${SESSIONS_API}/${bad}`, { data: { closingBalanceCents: 1 } })).status()).toBe(404);
      expect((await uploadOver(r, bad, LOADED)).status()).toBe(404);
      expect((await r.post(`${SESSIONS_API}/${bad}/close`)).status()).toBe(404);
      expect((await r.post(`${SESSIONS_API}/${bad}/reopen`)).status()).toBe(404);
    }
    expect((await linesOf(openId)).map((l) => l.id)).toEqual([openLine]);
  });

  test("should let two simultaneous creates from one bank row make one transaction", async ({ page }) => {
    const account = await createAccount(ids, "Race Checking");
    const sessionId = await seedSession({ accountId: account.id, start: "2001-02-01", end: "2001-02-28" });
    const bankLineId = await seedLine({
      sessionId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-02-03", cents: 400, description: "INVENTED RACE ROW",
    });
    const create = () =>
      page.request.post(`${SESSIONS_API}/${sessionId}/create-from-bank-line`, {
        data: { bankLineId, fundId: ids.fundId, flow: "income", party: `${PARTY} race` },
      });
    const statuses = (await Promise.all([create(), create()])).map((r) => r.status()).sort();
    expect(statuses).toEqual([201, 409]);
    expect(await entriesOfAccount(account.id)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// The permission table (D11), enforced by the server
// ---------------------------------------------------------------------------

test.describe("permissions", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(150_000);

  let account: { id: string; name: string };
  const contexts: BrowserContext[] = [];
  let viewOnly: BrowserContext;
  let recordOnly: BrowserContext;
  let openId = "";
  let reopenedId = "";
  let closedId = "";
  let openLine = "";
  let reopenedLine = "";
  let reopenedMatch = "";
  let entryId = "";

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(150_000);
    account = await createAccount(ids, "Permission Checking");
    await seedPermissionUsers();
    viewOnly = await signedInContext(browser, "viewOnly");
    recordOnly = await signedInContext(browser, "recordOnly");
    contexts.push(viewOnly, recordOnly);

    entryId = await seedEntry(ids, account.id, "2001-02-03", 200, "perm");
    closedId = await seedSession({
      accountId: account.id, start: "2001-01-01", end: "2001-01-31", opening: 0, closing: 0,
      uploadedAt: new Date("2001-02-02T12:00:00Z"), status: "closed",
    });
    reopenedId = await seedSession({ accountId: account.id, start: "2001-02-01", end: "2001-02-28", uploadedAt: new Date() });
    openId = await seedSession({ accountId: account.id, start: "2001-03-01", end: "2001-03-31", uploadedAt: new Date() });
    const { db } = await import("../src/lib/db");
    const { ledgerReconciliationSessions } = await import("../src/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    await db.update(ledgerReconciliationSessions).set({ reopenedAt: new Date() }).where(eq(ledgerReconciliationSessions.id, reopenedId));
    reopenedLine = await seedLine({
      sessionId: reopenedId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-02-05", cents: 111, description: "INVENTED REOPENED UNMATCHED",
    });
    await seedLine({
      sessionId: reopenedId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-02-03", cents: 200, description: "INVENTED REOPENED MATCHED", entryIds: [entryId],
    });
    reopenedMatch = (await linesOf(reopenedId)).find((l) => l.matchIds.length > 0)!.matchIds[0];
    openLine = await seedLine({
      sessionId: openId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-03-05", cents: 111, description: "INVENTED OPEN UNMATCHED",
    });
  });

  test.afterAll(async () => {
    for (const c of contexts) await c.close().catch(() => undefined);
  });

  function writes(request: BrowserContext["request"], sessionId: string, lineId: string) {
    const url = `${SESSIONS_API}/${sessionId}`;
    return {
      create: () => request.post(SESSIONS_API, { data: { bankAccountId: account.id, statementPeriodStart: "2001-04-01", statementPeriodEnd: "2001-04-30" } }),
      upload: () => uploadOver(request, sessionId, [{ date: "2001-02-20", description: "INVENTED PERM", cents: 1, balanceCents: 1 }], { confirm: true }),
      balances: () => request.patch(url, { data: { openingBalanceCents: 5 } }),
      remove: () => request.delete(`${url}/bank-lines/${lineId}`),
      match: () => request.post(`${url}/match`, { data: { bankLineId: lineId, transactionIds: [entryId] } }),
      unmatch: () => request.delete(`${url}/match/${reopenedMatch}`),
      createFromLine: () => request.post(`${url}/create-from-bank-line`, { data: { bankLineId: lineId, fundId: ids.fundId, flow: "income", party: `${PARTY} perm` } }),
      close: () => request.post(`${url}/close`),
      reopen: () => request.post(`${url}/reopen`),
      discard: () => request.delete(url),
    };
  }

  async function state() {
    return Promise.all([openId, reopenedId, closedId].map(async (id) => [await sessionRow(id), await linesOf(id)]));
  }

  test("should answer 401 to a signed-out caller on every route and write nothing", async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL });
    const before = await state();
    expect((await anon.get(SESSIONS_API)).status()).toBe(401);
    expect((await anon.get(`${SESSIONS_API}/${openId}`)).status()).toBe(401);
    for (const [name, send] of Object.entries(writes(anon, reopenedId, reopenedLine))) {
      expect((await send()).status(), name).toBe(401);
    }
    expect(await state()).toEqual(before);
    await anon.dispose();
  });

  test("should let a view-only user read but answer 403 to every write, and show no action controls", async () => {
    const before = await state();
    expect((await viewOnly.request.get(SESSIONS_API)).status()).toBe(200);
    expect((await viewOnly.request.get(`${SESSIONS_API}/${openId}`)).status()).toBe(200);
    for (const [name, send] of Object.entries(writes(viewOnly.request, reopenedId, reopenedLine))) {
      expect((await send()).status(), name).toBe(403);
    }
    expect(await state()).toEqual(before);

    const page = await viewOnly.newPage();
    watchConsole(page);
    await page.goto("/admin/ledger/reconciliation");
    await expect(page.getByRole("heading", { name: "Bank Reconciliation" })).toBeVisible();
    await expect(page.getByRole("button", { name: "New session" })).toHaveCount(0);
    for (const id of [openId, reopenedId, closedId]) {
      await page.goto(sessionUrl(id));
      await expect(page.getByRole("heading", { name: "Tie-Out" })).toBeVisible();
      await expect(fileInput(page)).toHaveCount(0);
      await expect(page.getByRole("main").getByRole("button", { name: /^(Save balances|Close session|Match|Create transaction|Remove.*|Use .*|Reopen session|Discard.*|Unmatch)$/ })).toHaveCount(0);
    }
    await page.close();
  });

  test("should stop a recorder without ledger.manage from changing balances or removing rows on a reopened month only", async () => {
    const r = writes(recordOnly.request, reopenedId, reopenedLine);
    const before = await sessionRow(reopenedId);
    for (const [name, send] of [["balances (filling a blank)", r.balances], ["remove", r.remove]] as const) {
      const res = await send();
      expect(res.status(), name).toBe(403);
      expect((await res.json()).code, name).toBe("manage_required");
    }
    expect((await r.discard()).status(), "discard").toBe(403);
    expect((await writes(recordOnly.request, closedId, openLine).reopen()).status(), "reopen").toBe(403);
    expect(await sessionRow(reopenedId)).toEqual(before);
    expect((await linesOf(reopenedId)).map((l) => l.id)).toContain(reopenedLine);
    // Uploading to a reopened month is a record action.
    expect((await r.upload()).status(), "upload").toBe(201);

    const page = await recordOnly.newPage();
    watchConsole(page);
    await page.goto(sessionUrl(reopenedId));
    await expect(page.getByText("Only a ledger manager can change balances on a month that was reopened.")).toBeVisible();
    await expect(openingField(page)).toBeDisabled();
    await expect(closingField(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save balances" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /^Remove the/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Discard/ })).toHaveCount(0);
    await expect(fileInput(page)).toBeVisible();

    await page.goto(sessionUrl(openId));
    await expect(openingField(page)).toBeEnabled();
    await expect(page.getByRole("button", { name: /^Remove the/ })).toHaveCount(1);
    await page.close();

    const open = writes(recordOnly.request, openId, openLine);
    expect((await open.balances()).status(), "balances on a never-reopened month").toBe(200);
    expect((await open.remove()).status(), "remove on a never-reopened month").toBe(200);
  });
});

// ---------------------------------------------------------------------------
// E10: 360px
// ---------------------------------------------------------------------------

test.describe("360px (E10)", () => {
  test.setTimeout(120_000);
  test.use({ viewport: { width: 360, height: 740 } });

  test("E10 should keep upload, balances, reasons and dialogs inside a 360px screen", async ({ page }, info) => {
    const account = await createAccount(ids, "Phone Checking");
    await seedSession({ accountId: account.id, start: "2001-04-01", end: "2001-04-30", opening: 1000, closing: 5000, uploadedAt: new Date("2001-05-02T12:00:00Z"), status: "closed" });
    const sessionId = await seedSession({ accountId: account.id, start: "2001-05-01", end: "2001-05-31" });
    await signInAsAdmin(page);
    expect(
      (await uploadOver(page.request, sessionId, [
        { date: "2001-05-12", description: "INVENTED PHONE TWO WITH A LONG BANK DESCRIPTION", cents: -700, balanceCents: 5300 },
        { date: "2001-05-04", description: "INVENTED PHONE ONE", cents: 1000, balanceCents: 6000 },
      ])).status(),
    ).toBe(201);

    const fits = async (target: Locator, what: string) => {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      expect(box, what).not.toBeNull();
      expect(box!.x, `${what} left edge`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${what} right edge`).toBeLessThanOrEqual(360);
    };
    // B-91 (open, older than this change): a table's screen-reader-only header
    // escapes its scroll wrapper and widens the page, here and on the list.
    // Everything else must fit, so measure with the tables taken out.
    const widthWithoutTables = () =>
      page.evaluate(() => {
        const wrappers = [...document.querySelectorAll("table")].map((t) => t.parentElement as HTMLElement);
        wrappers.forEach((w) => (w.style.display = "none"));
        const width = document.documentElement.scrollWidth;
        wrappers.forEach((w) => (w.style.display = ""));
        return width;
      });

    await page.goto(sessionUrl(sessionId));
    await expect(page.getByText("Before you can close:")).toBeVisible();
    // caret: "initial" stops Playwright injecting a style that can trip React's hydration check.
    await page.screenshot({ path: info.outputPath("360-session.png"), fullPage: true, caret: "initial" });
    expect(await widthWithoutTables(), "nothing but the bank table widens the session page").toBeLessThanOrEqual(360);
    await fits(fileInput(page), "file input");
    await fits(page.getByRole("note"), "prior-month notice");
    await fits(page.getByRole("button", { name: "Use $50.00" }), "Use button");
    await fits(openingField(page), "opening field");
    await fits(closingField(page), "closing field");
    await fits(page.getByRole("button", { name: "Save balances" }), "Save button");
    await fits(page.getByText("2 bank rows are still unmatched."), "close reason");
    await fits(closeButton(page), "Close button");

    await upload(page, [{ date: "2001-05-20", description: "INVENTED STRANGER", cents: 1, balanceCents: 1 }], "Chase1111_Activity_x.CSV");
    const wrong = page.getByRole("alertdialog");
    await fits(wrong, "wrong-account dialog");
    await page.screenshot({ path: info.outputPath("360-wrong-account.png"), caret: "initial" });
    await wrong.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Remove the May 4 row for $10.00" }).click();
    const remove = page.getByRole("alertdialog");
    await fits(remove, "remove dialog");
    await fits(remove.getByRole("button", { name: "Remove row" }), "Remove row button");
    await page.screenshot({ path: info.outputPath("360-remove.png"), caret: "initial" });
    await remove.getByRole("button", { name: "Cancel" }).click();

    await page.goto("/admin/ledger/reconciliation");
    expect(await widthWithoutTables(), "nothing but the session table widens the list").toBeLessThanOrEqual(360);
    await page.getByRole("button", { name: "New session" }).click();
    const create = page.getByRole("dialog", { name: "New reconciliation session" });
    await fits(create, "new session dialog");
    await fits(create.getByLabel("Statement end"), "end date");
    await fits(create.getByRole("button", { name: "Create session" }), "Create button");
    await page.screenshot({ path: info.outputPath("360-new-session.png"), caret: "initial" });
  });
});

// ---------------------------------------------------------------------------
// Sessions written before this change (criterion 21)
// ---------------------------------------------------------------------------

test.describe("sessions written before the change", () => {
  test.setTimeout(120_000);

  test("should load legacy closed and open sessions with their stored balances", async ({ page }) => {
    const account = await createAccount(ids, "Legacy Checking");
    const entry = await seedEntry(ids, account.id, "2001-01-05", 1000, "legacy");
    const closedId = await seedSession({
      accountId: account.id, start: "2001-01-01", end: "2001-01-31", opening: 100000, closing: 101000,
      uploadedAt: new Date("2001-02-02T12:00:00Z"), status: "closed",
    });
    const openId = await seedSession({ accountId: account.id, start: "2001-02-01", end: "2001-02-28", opening: 101000, closing: 101000 });
    await seedLine({
      sessionId: closedId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-01-05", cents: 1000, description: "INVENTED LEGACY", balanceCents: 101000, entryIds: [entry],
    });
    await seedLine({
      sessionId: closedId, accountId: account.id, adminUserId: ids.adminUserId,
      date: "2001-02-02", cents: 5, description: "INVENTED LEGACY OUTSIDE", inPeriod: false,
    });
    await markEntriesReconciled([entry], closedId);
    const before = { session: await sessionRow(closedId), lines: await linesOf(closedId) };

    await signInAsAdmin(page);
    await page.goto(sessionUrl(closedId));
    await expect(page.getByText("Bank activity loaded through January 5, 2001 (uploaded February 2, 2001).")).toBeVisible();
    await expect(page.getByText("The latest download has no bank balance to check against.")).toHaveCount(0);
    await expect(page.getByText("Balanced.", { exact: true })).toBeVisible();
    await expect(page.getByText("$1010.00").first()).toBeVisible();
    await expect(fileInput(page)).toHaveCount(0);
    await expect(closeButton(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save balances" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Remove the/ })).toHaveCount(0);
    // Its out-of-period row is dated in February, which is still open.
    await page.getByRole("button", { name: /Show 1 row outside this statement period/ }).click();
    await expect(page.getByText("Belongs to February 2001")).toBeVisible();

    await page.goto(sessionUrl(openId));
    await expect(openingField(page)).toHaveValue("1010.00");
    await expect(closingField(page)).toHaveValue("1010.00");
    await expect(page.getByText("Upload your first download to start matching.")).toBeVisible();
    expect(await sessionRow(closedId)).toEqual(before.session);
    expect(await linesOf(closedId)).toEqual(before.lines);
  });
});
