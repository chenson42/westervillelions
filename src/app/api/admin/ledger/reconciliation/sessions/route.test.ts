/** POST sessions: blank balances stay null, 0 stays 0, anything else is refused. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-queries", () => ({
  getReconciliationSessions: vi.fn(),
  getSessionPeriodsForAccount: vi.fn(),
  createReconciliationSession: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: "a", accountType: "checking", isActive: true }],
        }),
      }),
    }),
  },
}));

import { POST } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import {
  createReconciliationSession,
  getSessionPeriodsForAccount,
} from "@/lib/reconciliation-queries";

const BASE = {
  bankAccountId: "11111111-1111-4111-8111-111111111111",
  statementPeriodStart: "2001-03-01",
  statementPeriodEnd: "2001-03-31",
};
const call = (body: unknown) => POST({ json: async () => body } as unknown as NextRequest);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
  vi.mocked(getSessionPeriodsForAccount).mockResolvedValue([]);
  vi.mocked(createReconciliationSession).mockResolvedValue({ id: "s" } as never);
});

describe("POST sessions: balances", () => {
  it.each([
    ["missing keys", {}, null, null],
    ["explicit nulls", { openingBalanceCents: null, closingBalanceCents: null }, null, null],
    ["zero and a negative", { openingBalanceCents: 0, closingBalanceCents: -1 }, 0, -1],
  ])("%s", async (_name, balances, opening, closing) => {
    expect((await call({ ...BASE, ...balances })).status).toBe(201);
    expect(createReconciliationSession).toHaveBeenCalledWith({
      ...BASE,
      openingBalanceCents: opening,
      closingBalanceCents: closing,
    });
  });

  it.each([["100"], [1.5], [2_147_483_648], [false]])("refuses %s", async (bad) => {
    const res = await call({ ...BASE, openingBalanceCents: bad });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("invalid_balance");
    expect(createReconciliationSession).not.toHaveBeenCalled();
  });

  it("a non-UUID bank account is 404, not a 500", async () => {
    expect((await call({ ...BASE, bankAccountId: "nope" })).status).toBe(404);
  });
});
