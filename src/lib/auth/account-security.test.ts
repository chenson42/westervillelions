/**
 * Account rules that need a stubbed database: suspended accounts hold no
 * permission, wrong passwords are capped, registration proves the mailbox.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";
import { readFileSync } from "fs";

const { state, provision } = vi.hoisted(() => ({
  state: { user: null as unknown, member: null as unknown, rows: [] as unknown[], fail: false },
  provision: vi.fn(async () => ({ userId: "u", wasExisting: false })),
}));
vi.mock("@/lib/db", () => {
  const chain = (): unknown =>
    new Proxy({}, {
      get: (_t, key) =>
        key === "then"
          ? (ok: (v: unknown) => void, no: (e: unknown) => void) => (state.fail ? no(new Error("down")) : ok(state.rows))
          : () => chain(),
    });
  return {
    db: {
      select: () => chain(),
      selectDistinct: () => chain(),
      query: {
        users: { findFirst: vi.fn(async () => state.user) },
        members: { findFirst: vi.fn(async () => state.member) },
      },
    },
  };
});
vi.mock("@/lib/members", () => ({ provisionUserForMember: provision }));
vi.mock("@/lib/turnstile", () => ({ getRemoteIp: () => undefined, verifyTurnstile: async () => ({ success: true }) }));

import { clearAllPermissionCaches, getAccountState, getUserFeatures } from "@/lib/permissions-server";
import { isPasswordSignInThrottled, MAX_BAD_PASSWORDS } from "./failed-login";
import { POST as register } from "@/app/api/auth/register/route";

beforeEach(() => {
  clearAllPermissionCaches();
  provision.mockClear();
  Object.assign(state, { user: null, member: null, rows: [], fail: false });
});

describe("account state", () => {
  it("gives a suspended or missing account no features", async () => {
    state.rows = [{ roleName: "admin", name: "admin.users" }];
    state.user = { isActive: false, memberId: "m", password: "h" };
    expect(await getUserFeatures("suspended")).toEqual([]);
    state.user = undefined;
    expect(await getUserFeatures("missing")).toEqual([]);
  });

  it("never exposes the password hash", async () => {
    state.user = { isActive: true, memberId: null, password: "secret-hash" };
    const account = await getAccountState("u1");
    expect(account.passwordStamp).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(account)).not.toContain("secret-hash");
  });
});

describe("isPasswordSignInThrottled", () => {
  it("refuses from the limit on, and fails open", async () => {
    state.rows = [{ failures: MAX_BAD_PASSWORDS - 1 }];
    expect(await isPasswordSignInThrottled("u")).toBe(false);
    state.rows = [{ failures: MAX_BAD_PASSWORDS }];
    expect(await isPasswordSignInThrottled("u")).toBe(true);
    state.fail = true;
    expect(await isPasswordSignInThrottled("u")).toBe(false);
  });
});

describe("src/lib/auth/index.ts", () => {
  const source = readFileSync("src/lib/auth/index.ts", "utf8");
  it("checks the throttle before the password, and Google's verified flag", () => {
    expect(source.indexOf("await isPasswordSignInThrottled(")).toBeGreaterThan(0);
    expect(source.indexOf("await isPasswordSignInThrottled(")).toBeLessThan(source.indexOf("bcrypt.compare("));
    expect(source).toContain('account?.provider === "google" && profile?.email_verified !== true');
  });
});

describe("POST /api/auth/register", () => {
  const post = (body: unknown) => register({ json: async () => body } as unknown as NextRequest);

  it("ignores a password in the body and emails a link instead", async () => {
    state.member = { id: "m1", isActive: true, firstName: "Jane", lastName: "Doe" };
    const res = await post({ email: "jane@example.com", password: "attacker-chosen", captchaToken: "t" });
    expect(res.status).toBe(200);
    expect(provision).toHaveBeenCalledWith({ email: "jane@example.com", firstName: "Jane", lastName: "Doe", memberId: "m1" });
  });

  it("creates nothing for an unknown address or an existing account", async () => {
    expect((await post({ email: "x@example.com", captchaToken: "t" })).status).toBe(403);
    state.member = { id: "m1", isActive: true };
    state.user = { id: "u1" };
    expect((await post({ email: "x@example.com", captchaToken: "t" })).status).toBe(400);
    expect(provision).not.toHaveBeenCalled();
  });
});
