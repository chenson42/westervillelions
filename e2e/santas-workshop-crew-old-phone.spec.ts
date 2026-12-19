import { test, expect, type Page } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "../src/lib/db";
import { swPhotos, swStuffies } from "../src/lib/db/schema";
import { PNG_FILE, adminPage, cleanupSession, createPracticeSession, crewContext, enterCode, expectRowState, manualAdd, uniqueSlug, type TestSession } from "./helpers/santas-workshop-crew";

/**
 * Santa's Workshop crew app on an OLD PHONE (work-log 2026-12-19-crew-checkin-old-phone).
 * The 2026 event's stickers encode `https://westervillelions.org/t/NNNN` and show the
 * number NNNN in print. A volunteer typing the number must reach the same stuffy the
 * QR reaches, and a sticker tagged by typing must later answer to its QR.
 *
 * The "old phone" is simulated with an init script that removes what older Safari and
 * Chrome lack: `BarcodeDetector`, `createImageBitmap`, `navigator.mediaDevices`, and an
 * IndexedDB that refuses to store a Blob (the DataCloneError older WebKit throws).
 * Practice session; rows removed afterwards.
 */
const SLUG = uniqueSlug("e2e-oldphone");
const STARTED = new Date(Date.now() - 1000);
const STICKER_URL = (serial: string) => `https://westervillelions.org/t/${serial}`;
let sw: TestSession;
const ids: Record<string, string> = {};

test.describe.configure({ mode: "serial" });

const OLD_PHONE = () => {
  const w = window as unknown as Record<string, unknown>;
  delete w.BarcodeDetector;
  delete w.createImageBitmap;
  Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
    const v = value as Record<string, unknown> | null;
    if (v && typeof v === "object" && Object.values(v).some((x) => x instanceof Blob)) {
      throw new DOMException("BlobURLs are not yet supported", "DataCloneError");
    }
    return put.call(this, value, key);
  };
};

test.beforeAll(async ({ browser }) => {
  const admin = await adminPage(browser);
  sw = await createPracticeSession(admin.request, SLUG);
  for (const name of ["Pip", "Max", "Rex"]) ids[name] = (await manualAdd(admin.request, sw.id, { stuffy: name, snack: "Cookie" })).id;
  await admin.close();
  // Pip was tagged by scanning: the stored code is the QR's full text.
  await db.update(swStuffies).set({ tagCode: STICKER_URL("0417"), state: "tagged", taggedAt: new Date() }).where(eq(swStuffies.id, ids.Pip));
});

test.afterAll(async () => {
  await cleanupSession(SLUG, STARTED);
});

async function oldPhone(browser: Parameters<typeof crewContext>[0]) {
  const { context, page } = await crewContext(browser);
  await context.addInitScript(OLD_PHONE);
  await enterCode(page, SLUG, sw.code);
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  return { context, page };
}

async function typeNumber(page: Page, text: string) {
  await page.getByLabel("Sticker number").fill(text);
  await page.getByRole("button", { name: "Go", exact: true }).click();
}

test("the scan screen offers typing the number first, above the camera, even with no camera API", async ({ browser }) => {
  const { context, page } = await oldPhone(browser);
  const field = page.getByLabel("Sticker number");
  await expect(field).toBeVisible();
  await expect(field).toHaveAttribute("inputmode", "numeric");
  const fieldBox = await field.boundingBox();
  const cameraBox = await page.getByLabel("Camera view for scanning a sticker").boundingBox();
  expect(fieldBox && cameraBox && fieldBox.y < cameraBox.y).toBeTruthy();
  await expect(page.getByText(/The camera can’t be used on this phone/)).toBeVisible();
  await context.close();
});

for (const typed of ["0417", "417", " 04 17 ", "04-17", "#0417", "HTTPS://WESTERVILLELIONS.ORG/T/0417", "westervillelions.org/t/0417"]) {
  test(`typing "${typed}" opens the stuffy whose sticker QR holds the full link`, async ({ browser }) => {
    const { context, page } = await oldPhone(browser);
    await typeNumber(page, typed);
    await expect(page.getByRole("heading", { level: 2, name: "Pip" })).toBeVisible();
    await context.close();
  });
}

test("a sticker tagged by typing its number is stored as the sticker link, and its QR finds it later", async ({ browser }) => {
  const { context, page } = await oldPhone(browser);
  await typeNumber(page, "418");
  await page.getByRole("button", { name: "Tag it now" }).click();
  await page.getByRole("button", { name: /^Max/ }).first().click();
  await page.getByRole("button", { name: "Put this sticker on Max" }).click();
  await expect(page.getByText("Sticker ending 0418")).toBeVisible();
  const [max] = await db.select().from(swStuffies).where(eq(swStuffies.id, ids.Max));
  expect(max.tagCode).toBe(STICKER_URL("0418"));

  // The QR on that sticker, read by "Scan from a photo" (jsqr; no createImageBitmap on this phone).
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  const qr = await QRCode.toBuffer(STICKER_URL("0418"), { type: "png", margin: 4, scale: 8 });
  await page.locator('input[type="file"]').first().setInputFiles({ name: "sticker.png", mimeType: "image/png", buffer: qr });
  await expect(page.getByRole("heading", { level: 2, name: "Max" })).toBeVisible();
  await context.close();
});

test("tagging a second stuffy by typing a number already in use asks to move it, not a duplicate sticker", async ({ browser }) => {
  const { context, page } = await oldPhone(browser);
  await page.getByRole("button", { name: "Stuffies" }).click();
  await page.getByRole("button", { name: /^Rex/ }).first().click();
  await typeNumber(page, "0417");
  await page.getByRole("button", { name: "Put this sticker on Rex" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Pip");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  const [rex] = await db.select().from(swStuffies).where(eq(swStuffies.id, ids.Rex));
  expect(rex.tagCode).toBeNull();
  await context.close();
});

test("a check-in photo uploads on a phone whose IndexedDB refuses Blobs and has no createImageBitmap", async ({ browser }) => {
  const { context, page } = await oldPhone(browser);
  await typeNumber(page, "0417");
  await expect(page.getByRole("heading", { level: 2, name: "Pip" })).toBeVisible();
  await page.locator('input[type="file"][capture]').setInputFiles(PNG_FILE);
  await page.getByRole("button", { name: "Use photo" }).click();
  await expectRowState(page, "Pip", "Checked in");
  const photos = await db.select().from(swPhotos).where(and(eq(swPhotos.stuffyId, ids.Pip), eq(swPhotos.kind, "check_in")));
  expect(photos).toHaveLength(1);
  await context.close();
});
