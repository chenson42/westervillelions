/**
 * GET /api/admin/ledger/reimbursements/[id]/receipt: "the first receipt" (DECISION-132).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ stored: null as { bytes: Buffer; contentType: string } | null }));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({ resolveFirstReceipt: vi.fn() }));
vi.mock("@/lib/receipt-storage", async (orig) => {
  const actual = await orig<typeof import("@/lib/receipt-storage")>();
  return { ...actual, getReceiptStorage: () => ({ read: async () => h.stored }) };
});

import { GET } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { resolveFirstReceipt } from "@/lib/ledger-reimbursement-receipts";

const RID = "11111111-1111-4111-8111-111111111111";
const ctx = { params: Promise.resolve({ id: RID }) };

beforeEach(() => {
  h.stored = { bytes: Buffer.from("IMG"), contentType: "image/png" };
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
  vi.mocked(hasFeature).mockReset();
  vi.mocked(hasFeature).mockResolvedValue(true);
  vi.mocked(resolveFirstReceipt).mockReset();
  vi.mocked(resolveFirstReceipt).mockResolvedValue({ key: "receipts/x/first.png" });
});

describe("admin /receipt (first receipt)", () => {
  it("401 and 403 before any lookup", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET({} as NextRequest, ctx)).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
    vi.mocked(hasFeature).mockResolvedValue(false);
    expect((await GET({} as NextRequest, ctx)).status).toBe(403);
    expect(resolveFirstReceipt).not.toHaveBeenCalled();
  });

  it("serves the first receipt, 404 'Reimbursement not found' with no row, 404 'Receipt file not found' when storage lost it", async () => {
    const ok = await GET({} as NextRequest, ctx);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("IMG");
    expect(vi.mocked(resolveFirstReceipt).mock.calls[0][1]).toEqual({ reimbursementId: RID });

    vi.mocked(resolveFirstReceipt).mockResolvedValue(null);
    const a = await GET({} as NextRequest, ctx);
    expect(a.status).toBe(404);
    expect((await a.json()).error).toBe("Reimbursement not found");

    vi.mocked(resolveFirstReceipt).mockResolvedValue({ key: "receipts/x/first.png" });
    h.stored = null;
    const b = await GET({} as NextRequest, ctx);
    expect(b.status).toBe(404);
    expect((await b.json()).error).toBe("Receipt file not found");
  });
});
