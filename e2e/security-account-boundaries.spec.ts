/**
 * Account-boundary regressions from the 2026-12-23 security review.
 *
 * Each case failed against the code it was written on:
 *   - a signed-in account that is not linked to a member reads no member data
 *   - a linked member cannot pull the full roster from the admin API
 *   - a scripted SVG is refused as a profile picture and never served
 *   - suspending an account ends its open session
 *
 * Fixtures are created and removed here; nothing seeded is touched.
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { eq, inArray } from "drizzle-orm";
import { db } from "../src/lib/db";
import { members, roles, userRoles, users } from "../src/lib/db/schema";

const RUN = randomUUID().slice(0, 8);
const PASSWORD = `Pw-${randomUUID()}`;
const UNLINKED = `e2e-unlinked-${RUN}@example.invalid`;
const LINKED = `e2e-linked-${RUN}@example.invalid`;
const SUSPENDED = `e2e-suspended-${RUN}@example.invalid`;
const SVG = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>document.documentElement.setAttribute("data-ran","1")</script></svg>',
).toString("base64")}`;

const userIds: Record<string, string> = {};
let memberId = "";

async function makeUser(email: string, linkTo: string | null, password: string) {
  const [u] = await db
    .insert(users)
    .values({ email, name: "E2E Boundary", password, memberId: linkTo, isActive: true })
    .returning({ id: users.id });
  const role = await db.query.roles.findFirst({ where: eq(roles.name, "member") });
  if (!role) throw new Error("member role is not seeded");
  await db.insert(userRoles).values({ userId: u.id, roleId: role.id });
  userIds[email] = u.id;
}

async function signIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/signin");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 15000 });
  return page;
}

test.describe("account boundaries", () => {
  test.beforeAll(async () => {
    const hash = await bcrypt.hash(PASSWORD, 10);
    const [m] = await db
      .insert(members)
      .values({ firstName: "Boundary", lastName: `Fixture${RUN}`, email: LINKED, isActive: true, membershipStatus: "active" })
      .returning({ id: members.id });
    memberId = m.id;
    await makeUser(UNLINKED, null, hash);
    await makeUser(LINKED, memberId, hash);
    await makeUser(SUSPENDED, null, hash);
  });

  test.afterAll(async () => {
    const ids = Object.values(userIds);
    if (ids.length > 0) {
      await db.delete(userRoles).where(inArray(userRoles.userId, ids));
      await db.delete(users).where(inArray(users.id, ids));
    }
    if (memberId) await db.delete(members).where(eq(members.id, memberId));
  });

  test("an unlinked account reads no member data", async ({ browser }) => {
    const page = await signIn(browser, UNLINKED);
    const roster = await page.request.get("/api/admin/members");
    expect(roster.status()).not.toBe(200);
    for (const path of ["/members", "/members/groups"]) {
      await page.goto(path);
      expect(new URL(page.url()).pathname, path).toBe("/access-pending");
    }
    await page.context().close();
  });

  test("a linked member sees the directory but not the admin roster", async ({ browser }) => {
    const page = await signIn(browser, LINKED);
    await page.goto("/members");
    expect(new URL(page.url()).pathname).toBe("/members");
    const roster = await page.request.get("/api/admin/members");
    expect(roster.status()).not.toBe(200);
    await page.context().close();
  });

  test("a scripted SVG profile picture is refused and never served", async ({ browser }) => {
    const page = await signIn(browser, LINKED);
    const upload = await page.request.post("/api/members/profile-picture", { data: { dataUri: SVG } });
    expect(upload.status()).toBe(400);

    // Even a row stored before the check must not come back as a document.
    await db.update(members).set({ profilePicture: SVG }).where(eq(members.id, memberId));
    const photo = await page.request.get(`/api/public/members/${memberId}/photo`);
    expect(photo.status()).toBe(404);
    await page.context().close();
  });

  test("suspending an account ends its open session", async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await signIn(browser, SUSPENDED);
    expect((await (await page.request.get("/api/auth/session")).json())?.user?.id).toBe(userIds[SUSPENDED]);
    await db.update(users).set({ isActive: false }).where(eq(users.id, userIds[SUSPENDED]));
    // The account state is cached for 60 seconds per server process.
    await expect
      .poll(async () => (await (await page.request.get("/api/auth/session")).json())?.user?.id ?? null, {
        timeout: 90_000,
        intervals: [5_000],
      })
      .toBeNull();
    await page.context().close();
  });
});
