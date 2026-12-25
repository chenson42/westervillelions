/** POST .../match: body validation and outcome-to-status. The checks run under
 *  lock in matchBankLine() (reconciliation-writes.test.ts, T6). */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-writes", () => ({ matchBankLine: vi.fn() }));

import { POST } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { matchBankLine, type MatchBankLineOutcome } from "@/lib/reconciliation-writes";

const SESSION = "11111111-1111-4111-8111-111111111111";
const LINE = "22222222-2222-4222-8222-222222222222";
const TXN = "33333333-3333-4333-8333-333333333333";
const BODY = { bankLineId: LINE, transactionIds: [TXN] };

const call = (body: unknown = BODY, sessionId = SESSION) =>
  POST({ json: async () => body } as unknown as NextRequest, {
    params: Promise.resolve({ sessionId }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
});

describe("POST .../match", () => {
  it("401 and 403 never reach the write", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u" } } as never);
    vi.mocked(hasFeature).mockResolvedValue(false);
    expect((await call()).status).toBe(403);
    expect(matchBankLine).not.toHaveBeenCalled();
  });

  it.each([
    ["no body", null, 400],
    ["no bankLineId", { transactionIds: [TXN] }, 400],
    ["an empty list", { bankLineId: LINE, transactionIds: [] }, 400],
    ["duplicate ids", { bankLineId: LINE, transactionIds: [TXN, TXN] }, 400],
    ["a non-UUID transaction id", { bankLineId: LINE, transactionIds: ["x"] }, 400],
    ["a non-UUID bankLineId", { bankLineId: "x", transactionIds: [TXN] }, 404],
  ])("%s -> refused before the write", async (_name, body, status) => {
    expect((await call(body)).status).toBe(status);
    expect(matchBankLine).not.toHaveBeenCalled();
  });

  it("a non-UUID session is 404", async () => {
    expect((await call(BODY, "nope")).status).toBe(404);
  });

  it("201 with the match ids", async () => {
    vi.mocked(matchBankLine).mockResolvedValue({
      outcome: "matched",
      matches: [{ id: "m1", transactionId: TXN }],
    });
    const res = await call();
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      bankLineId: LINE,
      matchIds: ["m1"],
      transactionIds: [TXN],
      count: 1,
    });
    expect(matchBankLine).toHaveBeenCalledWith({
      sessionId: SESSION,
      bankLineId: LINE,
      transactionIds: [TXN],
      actorUserId: "user-1",
    });
  });

  it.each<[MatchBankLineOutcome, number, Record<string, unknown>]>([
    [{ outcome: "line_not_found" }, 404, { code: "line_not_found" }],
    [{ outcome: "out_of_period" }, 409, { code: "out_of_period" }],
    [{ outcome: "already_matched" }, 409, { code: "already_matched" }],
    [{ outcome: "transactions_missing", transactionIds: [TXN] }, 404, { missingTransactionIds: [TXN] }],
    [{ outcome: "transaction_not_posted", transactionIds: [TXN] }, 409, { code: "transaction_not_posted", invalidTransactionIds: [TXN] }],
    [{ outcome: "transaction_account_mismatch", transactionIds: [TXN] }, 409, { code: "transaction_account_mismatch" }],
    [{ outcome: "transaction_reconciled", transactionIds: [TXN] }, 409, { code: "transaction_reconciled" }],
    [{ outcome: "transaction_matched_elsewhere", transactionIds: [] }, 409, { code: "transaction_matched_elsewhere" }],
    [{ outcome: "sum_mismatch", selectedSumCents: -9000, bankLineAmountCents: -15000 }, 400, { code: "sum_mismatch", deltaCents: -6000 }],
    [{ outcome: "not_found" }, 404, { error: "Session not found" }],
    [{ outcome: "not_open" }, 409, { code: "session_not_open" }],
    [{ outcome: "try_again" }, 409, { code: "try_again" }],
  ])("%o -> %i", async (outcome, status, body) => {
    vi.mocked(matchBankLine).mockResolvedValue(outcome);
    const res = await call();
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject(body);
  });
});
