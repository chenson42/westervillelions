/**
 * GET /api/members/reimbursements/[id]/receipt: "the first receipt" (DECISION-132).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ stored: null as { bytes: Buffer; contentType: string } | null, readKeys: [] as string[] }));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({ resolveFirstReceipt: vi.fn() }));
vi.mock("@/lib/receipt-storage", async (orig) => {
  const actual = await orig<typeof import("@/lib/receipt-storage")>();
  return {
    ...actual,
    getReceiptStorage: () => ({
      read: async (k: string) => {
        h.readKeys.push(k);
        return h.stored;
      },
    }),
  };
});

import { GET } from "./route";
import { auth } from "@/lib/auth";
import { resolveFirstReceipt } from "@/lib/ledger-reimbursement-receipts";

const RID = "11111111-1111-4111-8111-111111111111";
const ctx = { params: Promise.resolve({ id: RID }) };

beforeEach(() => {
  h.readKeys.length = 0;
  h.stored = { bytes: Buffer.from("IMG"), contentType: "image/png" };
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-1", memberId: "m-1" } } as never);
  vi.mocked(resolveFirstReceipt).mockReset();
  vi.mocked(resolveFirstReceipt).mockResolvedValue({ key: "receipts/x/first.png" });
});

describe("member /receipt (first receipt)", () => {
  it("401 and 403 before any lookup", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await GET({} as NextRequest, ctx)).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
    expect((await GET({} as NextRequest, ctx)).status).toBe(403);
    expect(resolveFirstReceipt).not.toHaveBeenCalled();
  });

  it("serves the first receipt (the resolver, which also covers the synthetic legacy receipt) scoped to the member", async () => {
    const res = await GET({} as NextRequest, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("IMG");
    expect(vi.mocked(resolveFirstReceipt).mock.calls[0][1]).toEqual({ reimbursementId: RID, memberId: "m-1" });
    expect(h.readKeys).toEqual(["receipts/x/first.png"]);
  });

  it("404 'Not found' when the resolver finds nothing, and 'Receipt file not found' when storage lost the file", async () => {
    vi.mocked(resolveFirstReceipt).mockResolvedValue(null);
    const a = await GET({} as NextRequest, ctx);
    expect(a.status).toBe(404);
    expect((await a.json()).error).toBe("Not found");
    vi.mocked(resolveFirstReceipt).mockResolvedValue({ key: "receipts/x/first.png" });
    h.stored = null;
    const b = await GET({} as NextRequest, ctx);
    expect(b.status).toBe(404);
    expect((await b.json()).error).toBe("Receipt file not found");
  });
});
