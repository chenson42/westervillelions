import { describe, it, expect, vi, beforeEach } from "vitest";
import type { JWT } from "next-auth/jwt";

const { getAccountState, clear } = vi.hoisted(() => ({ getAccountState: vi.fn(), clear: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ getAccountState, clearUserPermissionCache: clear }));

import { refreshSessionToken } from "./session-token";

const STATE = { isActive: true, memberId: "m1", roles: ["member"], features: ["members.view"], passwordStamp: "p1" };
const token = (extra: Partial<JWT> = {}) =>
  ({ sub: "u1", role: "admin", roles: ["admin"], features: ["admin.users"], passwordStamp: "p1", ...extra }) as JWT;

beforeEach(() => {
  clear.mockClear();
  getAccountState.mockReset().mockResolvedValue(STATE);
});

describe("refreshSessionToken", () => {
  it("replaces stale roles, features and member link with the current ones", async () => {
    expect(await refreshSessionToken(token(), { signingIn: false })).toMatchObject({
      role: "member", roles: ["member"], features: ["members.view"], memberId: "m1", isActive: true,
    });
    expect(clear).not.toHaveBeenCalled();
  });

  it("ends the session of a suspended or deleted account", async () => {
    getAccountState.mockResolvedValue({ ...STATE, isActive: false });
    expect(await refreshSessionToken(token(), { signingIn: false })).toBeNull();
  });

  it("ends a session that began before the password changed", async () => {
    getAccountState.mockResolvedValue({ ...STATE, passwordStamp: "p2" });
    expect(await refreshSessionToken(token(), { signingIn: false })).toBeNull();
    expect(await refreshSessionToken(token(), { signingIn: true })).toMatchObject({ passwordStamp: "p2" });
    expect(clear).toHaveBeenCalledWith("u1");
  });

  it("does not end a session on a stale cached answer", async () => {
    getAccountState.mockResolvedValueOnce({ ...STATE, passwordStamp: "before-reset" });
    expect(await refreshSessionToken(token(), { signingIn: false })).toMatchObject({ passwordStamp: "p1" });
    getAccountState.mockResolvedValueOnce({ ...STATE, isActive: false });
    expect(await refreshSessionToken(token(), { signingIn: false })).not.toBeNull();
    expect(clear).toHaveBeenCalledTimes(2);
  });

  it("does not leave the admin role on an account whose roles were all removed", async () => {
    getAccountState.mockResolvedValue({ ...STATE, roles: [], features: [] });
    expect(await refreshSessionToken(token(), { signingIn: false })).toMatchObject({ role: "member", roles: [] });
  });

  it("keeps sessions issued before the stamp existed", async () => {
    expect(await refreshSessionToken(token({ passwordStamp: undefined }), { signingIn: false })).toMatchObject({
      passwordStamp: "p1",
    });
  });

  it("leaves the token alone when the database cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    getAccountState.mockRejectedValue(new Error("down"));
    expect(await refreshSessionToken(token(), { signingIn: false })).toEqual(token());
    log.mockRestore();
  });
});
