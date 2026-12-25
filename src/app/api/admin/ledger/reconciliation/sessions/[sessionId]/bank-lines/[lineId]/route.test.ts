/** DELETE .../bank-lines/[lineId]: gate, ids and outcome-to-status. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-writes", () => ({ removeBankLine: vi.fn() }));

import { DELETE } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { removeBankLine, type RemoveBankLineOutcome } from "@/lib/reconciliation-writes";

const SESSION = "11111111-1111-4111-8111-111111111111";
const LINE = "22222222-2222-4222-8222-222222222222";
const call = (lineId = LINE, sessionId = SESSION) =>
  DELETE({} as NextRequest, { params: Promise.resolve({ sessionId, lineId }) });
const grant = (...features: string[]) =>
  vi.mocked(hasFeature).mockImplementation(async (_u: string, f: string) => features.includes(f));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  grant(FEATURES.LEDGER_RECORD);
});

describe("DELETE bank line", () => {
  it("401, 403 and non-UUID ids never reach the write", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u" } } as never);
    grant();
    expect((await call()).status).toBe(403);
    grant(FEATURES.LEDGER_RECORD);
    expect((await call("nope")).status).toBe(404);
    expect((await call(LINE, "nope")).status).toBe(404);
    expect(removeBankLine).not.toHaveBeenCalled();
  });

  it("passes canManage from the manage feature", async () => {
    vi.mocked(removeBankLine).mockResolvedValue({ outcome: "removed", unmatchedCount: 2 });
    const res = await call();
    expect(await res.json()).toEqual({ removed: true, unmatchedCount: 2 });
    expect(removeBankLine).toHaveBeenLastCalledWith(expect.objectContaining({ canManage: false }));
    grant(FEATURES.LEDGER_RECORD, FEATURES.LEDGER_MANAGE);
    await call();
    expect(removeBankLine).toHaveBeenLastCalledWith(expect.objectContaining({ canManage: true }));
  });

  it.each<[RemoveBankLineOutcome, number, string | undefined]>([
    [{ outcome: "manage_required" }, 403, "manage_required"],
    [{ outcome: "line_not_found" }, 404, "line_not_found"],
    [{ outcome: "line_matched" }, 409, "line_matched"],
    [{ outcome: "line_other_month" }, 409, "line_other_month"],
    [{ outcome: "not_found" }, 404, undefined],
    [{ outcome: "not_open" }, 409, "session_not_open"],
    [{ outcome: "try_again" }, 409, "try_again"],
  ])("%o -> %i", async (outcome, status, code) => {
    vi.mocked(removeBankLine).mockResolvedValue(outcome);
    const res = await call();
    expect(res.status).toBe(status);
    expect((await res.json()).code).toBe(code);
  });
});
