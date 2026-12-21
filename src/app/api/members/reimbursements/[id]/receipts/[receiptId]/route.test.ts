/**
 * GET /api/members/reimbursements/[id]/receipts/[receiptId] (DECISION-132).
 * Hermetic: the resolver is mocked; the routes' job is the order of checks and
 * the identical 404.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ stored: null as { bytes: Buffer; contentType: string } | null }));

vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({ resolveReceiptForMember: vi.fn() }));
vi.mock("@/lib/receipt-storage", async (orig) => {
  const actual = await orig<typeof import("@/lib/receipt-storage")>();
  return { ...actual, getReceiptStorage: () => ({ read: async () => h.stored }) };
});

import { GET } from "./route";
import { auth } from "@/lib/auth";
import { resolveReceiptForMember } from "@/lib/ledger-reimbursement-receipts";

const RID = "11111111-1111-4111-8111-111111111111";
const SID = "33333333-3333-4333-8333-333333333333";
const ctx = (id = RID, receiptId = SID) => ({ params: Promise.resolve({ id, receiptId }) });
const call = (id?: string, receiptId?: string) => GET({} as NextRequest, ctx(id, receiptId));

beforeEach(() => {
  h.stored = { bytes: Buffer.from("PDFBYTES"), contentType: "application/pdf" };
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-1", memberId: "m-1" } } as never);
  vi.mocked(resolveReceiptForMember).mockReset();
  vi.mocked(resolveReceiptForMember).mockResolvedValue({ key: "receipts/x/a.pdf" });
});

describe("member receipt by id", () => {
  it("401 without a session and 403 without a member link, resolver never called", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
    expect((await call()).status).toBe(403);
    expect(resolveReceiptForMember).not.toHaveBeenCalled();
  });

  it("the resolver is called once with the request id, receipt id and member id together", async () => {
    await call();
    expect(resolveReceiptForMember).toHaveBeenCalledTimes(1);
    expect(vi.mocked(resolveReceiptForMember).mock.calls[0][1]).toEqual({
      reimbursementId: RID,
      receiptId: SID,
      memberId: "m-1",
    });
  });

  it("404 with the identical body for not-owned, nonexistent request, nonexistent receipt, another request's receipt and malformed ids", async () => {
    vi.mocked(resolveReceiptForMember).mockResolvedValue(null);
    const bodies: string[] = [];
    for (const [id, rid] of [[RID, SID], ["nope", SID], [RID, "nope"], [SID, RID], ["", ""]]) {
      const res = await call(id, rid);
      expect(res.status).toBe(404);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toBe(JSON.stringify({ error: "Not found" }));
  });

  it("404 'Receipt file not found' only after ownership passed", async () => {
    h.stored = null;
    const res = await call();
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Receipt file not found");
  });

  it("200 streams the bytes with the four headers", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe("inline");
    expect(res.headers.get("content-length")).toBe("8");
    expect(res.headers.get("cache-control")).toBe("no-store, no-cache, must-revalidate");
    expect(await res.text()).toBe("PDFBYTES");
  });
});
