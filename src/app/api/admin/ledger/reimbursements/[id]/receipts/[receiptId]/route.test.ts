/**
 * GET /api/admin/ledger/reimbursements/[id]/receipts/[receiptId] (DECISION-132).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ stored: null as { bytes: Buffer; contentType: string } | null }));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({ resolveReceiptForAdmin: vi.fn() }));
vi.mock("@/lib/receipt-storage", async (orig) => {
  const actual = await orig<typeof import("@/lib/receipt-storage")>();
  return { ...actual, getReceiptStorage: () => ({ read: async () => h.stored }) };
});

import { GET } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { resolveReceiptForAdmin } from "@/lib/ledger-reimbursement-receipts";

const RID = "11111111-1111-4111-8111-111111111111";
const SID = "33333333-3333-4333-8333-333333333333";
const call = (id = RID, receiptId = SID) =>
  GET({} as NextRequest, { params: Promise.resolve({ id, receiptId }) });

beforeEach(() => {
  h.stored = { bytes: Buffer.from("PDFBYTES"), contentType: "application/pdf" };
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
  vi.mocked(hasFeature).mockReset();
  vi.mocked(hasFeature).mockResolvedValue(true);
  vi.mocked(resolveReceiptForAdmin).mockReset();
  vi.mocked(resolveReceiptForAdmin).mockResolvedValue({ key: "receipts/x/a.pdf" });
});

describe("admin receipt by id", () => {
  it("401, then 403 with the resolver never called", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
    vi.mocked(hasFeature).mockResolvedValue(false);
    expect((await call()).status).toBe(403);
    expect(hasFeature).toHaveBeenCalledWith("u-1", FEATURES.LEDGER_VIEW);
    expect(resolveReceiptForAdmin).not.toHaveBeenCalled();
  });

  it("404 for malformed ids, an unknown receipt and a receipt of a different request (the resolver is handed both ids)", async () => {
    vi.mocked(resolveReceiptForAdmin).mockResolvedValue(null);
    for (const [id, rid] of [["nope", SID], [RID, "nope"], [RID, RID], [SID, SID]]) {
      const res = await call(id, rid);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(JSON.stringify({ error: "Receipt not found" }));
    }
    expect(vi.mocked(resolveReceiptForAdmin).mock.calls[0][1]).toEqual({ reimbursementId: "nope", receiptId: SID });
  });

  it("file missing gives 404 'Receipt file not found'; 200 streams with the four headers", async () => {
    h.stored = null;
    const missing = await call();
    expect(missing.status).toBe(404);
    expect((await missing.json()).error).toBe("Receipt file not found");

    h.stored = { bytes: Buffer.from("PDFBYTES"), contentType: "application/pdf" };
    const ok = await call();
    expect(ok.status).toBe(200);
    expect([...ok.headers.keys()].sort()).toEqual([
      "cache-control",
      "content-disposition",
      "content-length",
      "content-type",
    ]);
    expect(await ok.text()).toBe("PDFBYTES");
  });
});
