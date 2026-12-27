/** POST .../sessions/[sessionId]/confirm-suggestions (DECISION-136). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-writes", () => ({ confirmSuggestions: vi.fn() }));

import { POST } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { confirmSuggestions } from "@/lib/reconciliation-writes";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const uuid = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const pair = (n: number) => ({ bankLineId: uuid(n), transactionId: uuid(n + 1000) });

const mockAuth = vi.mocked(auth) as unknown as ReturnType<typeof vi.fn>;
const mockHasFeature = vi.mocked(hasFeature);
const mockConfirm = vi.mocked(confirmSuggestions);

function call(body: unknown, sessionId = SESSION_ID) {
  const request = {
    json: async () => {
      if (body === undefined) throw new Error("no body");
      return body;
    },
  } as unknown as NextRequest;
  return POST(request, { params: Promise.resolve({ sessionId }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: USER_ID } });
  mockHasFeature.mockResolvedValue(true);
  mockConfirm.mockResolvedValue({ outcome: "confirmed", result: { matched: [], skipped: [] } });
});

describe("confirm-suggestions", () => {
  it("401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    expect((await call({ pairs: [pair(1)] })).status).toBe(401);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("403 without ledger.record", async () => {
    mockHasFeature.mockResolvedValue(false);
    expect((await call({ pairs: [pair(1)] })).status).toBe(403);
    expect(mockHasFeature).toHaveBeenCalledWith(USER_ID, FEATURES.LEDGER_RECORD);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("404 for a session id that is not a UUID", async () => {
    expect((await call({ pairs: [pair(1)] }, "nope")).status).toBe(404);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it.each([
    ["no JSON body", undefined],
    ["a null body", null],
    ["pairs that is not a list", { pairs: "x" }],
    ["no pairs", { pairs: [] }],
    ["201 pairs", { pairs: Array.from({ length: 201 }, (_, i) => pair(i)) }],
    ["a null element", { pairs: [null] }],
    ["a missing id", { pairs: [{ bankLineId: uuid(1) }] }],
    ["a non-UUID id", { pairs: [{ bankLineId: "x", transactionId: uuid(2) }] }],
    ["a repeated line", { pairs: [pair(1), { ...pair(2), bankLineId: uuid(1) }] }],
    ["a repeated entry", { pairs: [pair(1), { ...pair(2), transactionId: uuid(1001) }] }],
    [
      "a line repeated in another case",
      { pairs: [pair(1), { ...pair(2), bankLineId: uuid(1).toUpperCase() }] },
    ],
  ])("400 for %s", async (_n, body) => {
    expect((await call(body)).status).toBe(400);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("accepts 200 pairs", async () => {
    const pairs = Array.from({ length: 200 }, (_, i) => pair(i));
    expect((await call({ pairs })).status).toBe(200);
  });

  it("passes only the lower-cased ids, and returns an empty matched list as 200", async () => {
    const skipped = [{ ...pair(1), reason: "no_longer_clear" as const }];
    mockConfirm.mockResolvedValue({ outcome: "confirmed", result: { matched: [], skipped } });
    const res = await call({
      pairs: [{ ...pair(1), bankLineId: uuid(1).toUpperCase(), preTicked: true, sessionId: "x" }],
      actorUserId: "someone",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ matched: [], skipped });
    expect(mockConfirm).toHaveBeenCalledWith({
      sessionId: SESSION_ID,
      pairs: [pair(1)],
      actorUserId: USER_ID,
    });
  });

  it.each([
    ["not_found", 404, undefined],
    ["not_open", 409, "session_not_open"],
    ["try_again", 409, "try_again"],
  ] as const)("%s maps to %i", async (outcome, status, code) => {
    mockConfirm.mockResolvedValue({ outcome });
    const res = await call({ pairs: [pair(1)] });
    expect(res.status).toBe(status);
    expect((await res.json()).code).toBe(code);
  });

  it("500 with a generic message when the write throws", async () => {
    mockConfirm.mockRejectedValue(new Error("secret detail"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call({ pairs: [pair(1)] });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Failed to confirm the matches" });
  });
});
