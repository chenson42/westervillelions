/**
 * GET /api/admin/ledger/reimbursements: rows pass through the receipts their
 * query attaches and never carry a storage key (DECISION-132).
 */
import { describe, it, expect, vi } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/ledger-queries", () => ({ listReimbursementsForAdmin: vi.fn() }));

import { GET } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { listReimbursementsForAdmin } from "@/lib/ledger-queries";

describe("GET admin list", () => {
  it("passes through receipts and receiptCount and contains no key", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "u-1" } } as never);
    vi.mocked(hasFeature).mockResolvedValue(true);
    vi.mocked(listReimbursementsForAdmin).mockResolvedValue({
      total: 1,
      reimbursements: [
        {
          id: "r-1",
          receiptCount: 2,
          receipts: [
            { id: "a", displayName: "a.pdf", sortOrder: 0, available: true },
            { id: "b", displayName: "b.pdf", sortOrder: 1, available: false },
          ],
        },
      ],
    } as never);
    const res = await GET(new Request("http://localhost/api/admin/ledger/reimbursements") as unknown as NextRequest);
    const body = await res.json();
    expect(body.reimbursements[0].receiptCount).toBe(2);
    expect(body.reimbursements[0].receipts).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain("receiptStorageKey");
    expect(JSON.stringify(body)).not.toContain("receipts/");
  });
});
