/** POST .../close: auth, id and outcome-to-status. The conditions themselves are
 *  pinned in reconciliation-close.test.ts and reconciliation-writes.test.ts. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-writes", () => ({ closeSession: vi.fn() }));

import { POST } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { closeSession, type CloseSessionOutcome } from "@/lib/reconciliation-writes";

const SESSION = "11111111-1111-4111-8111-111111111111";
const call = (sessionId = SESSION) =>
  POST({} as NextRequest, { params: Promise.resolve({ sessionId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
});

describe("POST .../close", () => {
  it("401, 403 and a non-UUID 404 never reach the write", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u" } } as never);
    vi.mocked(hasFeature).mockResolvedValue(false);
    expect((await call()).status).toBe(403);
    vi.mocked(hasFeature).mockResolvedValue(true);
    expect((await call("nope")).status).toBe(404);
    expect(closeSession).not.toHaveBeenCalled();
  });

  it.each<[CloseSessionOutcome, number, Record<string, unknown>]>([
    [{ outcome: "closed", clearedCount: 3 }, 200, { sessionId: SESSION, status: "closed", clearedCount: 3 }],
    [{ outcome: "not_found" }, 404, { error: "Session not found" }],
    [{ outcome: "not_open" }, 409, { code: "session_not_open", error: "This session is already closed" }],
    [{ outcome: "try_again" }, 409, { code: "try_again" }],
    [
      {
        outcome: "blocked",
        blockers: [
          { code: "balance_missing", missing: ["closing"] },
          { code: "unmatched_lines", bankLineIds: ["l1"] },
        ],
      },
      400,
      {
        code: "close_blocked",
        error: "Enter the statement closing balance.",
        blockers: [
          { code: "balance_missing", missing: ["closing"] },
          { code: "unmatched_lines", bankLineIds: ["l1"] },
        ],
      },
    ],
  ])("%o -> %i", async (outcome, status, body) => {
    vi.mocked(closeSession).mockResolvedValue(outcome);
    const res = await call();
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject(body);
  });

  it("a thrown error is a 500", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(closeSession).mockRejectedValue(new Error("db down"));
    expect((await call()).status).toBe(500);
    spy.mockRestore();
  });
});
