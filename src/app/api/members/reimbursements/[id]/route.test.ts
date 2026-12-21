/**
 * Unit tests for PATCH/DELETE /api/members/reimbursements/[id] status guards
 * (DECISION-106, R-5). Hermetic.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({
  updates: [] as { where: unknown }[],
  deletes: [] as { where: unknown }[],
  updateResult: [{ id: "r-1" }] as unknown[],
  deleteResult: [{ id: "r-1" }] as unknown[],
  present: null as Set<string> | null, // null = every key exists
}));

vi.mock("@/lib/db", () => ({
  db: {
    update: () => ({
      set: () => ({
        where: (where: unknown) => {
          h.updates.push({ where });
          return { returning: async () => h.updateResult };
        },
      }),
    }),
    delete: () => ({
      where: (where: unknown) => {
        h.deletes.push({ where });
        return { returning: async () => h.deleteResult };
      },
    }),
  },
}));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ledger-queries", () => ({ getReimbursement: vi.fn() }));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({
  replaceReimbursementReceipts: vi.fn(),
  listReceiptsForRequest: vi.fn(),
}));
vi.mock("@/lib/receipt-storage", async (orig) => {
  const actual = await orig<typeof import("@/lib/receipt-storage")>();
  return {
    ...actual,
    getReceiptStorage: () => ({
      existingKeys: async (keys: string[]) => h.present ?? new Set(keys),
    }),
  };
});

import { GET, PATCH, DELETE } from "./route";
import {
  listReceiptsForRequest,
  replaceReimbursementReceipts,
} from "@/lib/ledger-reimbursement-receipts";
import { auth } from "@/lib/auth";
import { getReimbursement } from "@/lib/ledger-queries";

const ctx = { params: Promise.resolve({ id: "r-1" }) };
const dialect = new PgDialect();
const req = (body: unknown = { description: "New text" }) =>
  ({ json: async () => body }) as unknown as NextRequest;
const row = (status = "submitted", memberId = "m-sub") =>
  ({ id: "r-1", submittedByMemberId: memberId, status }) as never;

beforeEach(() => {
  h.updates.length = 0;
  h.deletes.length = 0;
  h.updateResult = [{ id: "r-1" }];
  h.deleteResult = [{ id: "r-1" }];
  h.present = null;
  vi.mocked(replaceReimbursementReceipts).mockReset();
  vi.mocked(replaceReimbursementReceipts).mockResolvedValue({ ok: true });
  vi.mocked(listReceiptsForRequest).mockReset();
  vi.mocked(listReceiptsForRequest).mockResolvedValue([]);
  vi.mocked(auth).mockResolvedValue({ user: { id: "u-sub", memberId: "m-sub" } } as never);
  vi.mocked(getReimbursement).mockReset();
  vi.mocked(getReimbursement).mockResolvedValue(row());
});

describe("PATCH", () => {
  it("owner edit of a submitted row is 200 and the WHERE pins status = submitted — regression for member edits not being status-conditioned to submitted rows", async () => {
    const res = await PATCH(req(), ctx);
    expect(res.status).toBe(200);
    const q = dialect.sqlToQuery(h.updates[0].where as never);
    expect(q.sql).toContain('"status" =');
    expect(q.params).toContain("submitted");
  });

  it("409 pre-read on a paid row — regression for members editing a paid reimbursement", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("paid"));
    const res = await PATCH(req(), ctx);
    expect(res.status).toBe(409);
    expect(h.updates).toHaveLength(0);
  });

  it("409 when the read says submitted but the atomic update matches zero rows — regression for a read-then-update race letting members edit a row reviewed in between", async () => {
    h.updateResult = [];
    const res = await PATCH(req(), ctx);
    expect(res.status).toBe(409);
  });

  it("404 for another member's row", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("submitted", "m-other"));
    expect((await PATCH(req(), ctx)).status).toBe(404);
  });
});

const K1 = "receipts/11111111-1111-1111-1111-111111111111/a.pdf";
const K2 = "receipts/22222222-2222-2222-2222-222222222222/b.png";

describe("PATCH receipts (DECISION-132)", () => {
  it("with keys calls replaceReimbursementReceipts once with the other fields as parentSet and does not run the plain UPDATE", async () => {
    const res = await PATCH(
      req({ receiptStorageKeys: [K1, K2], description: "Renamed", amountCents: 900, beneficiaryCause: null }),
      ctx,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "r-1" });
    expect(replaceReimbursementReceipts).toHaveBeenCalledTimes(1);
    const arg = vi.mocked(replaceReimbursementReceipts).mock.calls[0][1];
    expect(arg.id).toBe("r-1");
    expect(arg.keys).toEqual([K1, K2]);
    expect(arg.parentSet).toEqual({ description: "Renamed", amountCents: 900, beneficiaryCause: null });
    expect(h.updates).toHaveLength(0);
  });

  it("an empty keys array is 400 and writes nothing", async () => {
    const res = await PATCH(req({ receiptStorageKeys: [] }), ctx);
    expect(res.status).toBe(400);
    expect(replaceReimbursementReceipts).not.toHaveBeenCalled();
    expect(h.updates).toHaveLength(0);
  });

  it("on a paid request is 409 both pre-read and when the replace reports not_submitted (writes nothing)", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("paid"));
    expect((await PATCH(req({ receiptStorageKeys: [K1] }), ctx)).status).toBe(409);
    expect(replaceReimbursementReceipts).not.toHaveBeenCalled();

    vi.mocked(getReimbursement).mockResolvedValue(row("submitted"));
    vi.mocked(replaceReimbursementReceipts).mockResolvedValue({ ok: false, reason: "not_submitted" });
    expect((await PATCH(req({ receiptStorageKeys: [K1] }), ctx)).status).toBe(409);
    expect(h.updates).toHaveLength(0);
  });

  it("replace reporting not_found is 404", async () => {
    vi.mocked(replaceReimbursementReceipts).mockResolvedValue({ ok: false, reason: "not_found" });
    expect((await PATCH(req({ receiptStorageKeys: [K1] }), ctx)).status).toBe(404);
  });

  it("a key missing from storage is 400", async () => {
    h.present = new Set([K1]);
    const res = await PATCH(req({ receiptStorageKeys: [K1, K2] }), ctx);
    expect(res.status).toBe(400);
    expect(replaceReimbursementReceipts).not.toHaveBeenCalled();
  });

  it("without keys keeps the status-conditioned UPDATE and does not call the replace function", async () => {
    const res = await PATCH(req({ description: "Only text" }), ctx);
    expect(res.status).toBe(200);
    expect(replaceReimbursementReceipts).not.toHaveBeenCalled();
    expect(h.updates).toHaveLength(1);
  });

  it("the legacy single receiptStorageKey is accepted as a one-element list", async () => {
    await PATCH(req({ receiptStorageKey: K1 }), ctx);
    expect(vi.mocked(replaceReimbursementReceipts).mock.calls[0][1].keys).toEqual([K1]);
  });

  it("a request owned by another member is 404 and nothing is written", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("submitted", "m-other"));
    expect((await PATCH(req({ receiptStorageKeys: [K1] }), ctx)).status).toBe(404);
    expect(replaceReimbursementReceipts).not.toHaveBeenCalled();
  });
});

describe("GET detail", () => {
  it("returns receipts and receiptCount and never a key", async () => {
    vi.mocked(getReimbursement).mockResolvedValue({
      id: "r-1",
      submittedByMemberId: "m-sub",
      status: "submitted",
    } as never);
    vi.mocked(listReceiptsForRequest).mockResolvedValue([
      { id: "a", displayName: "a.pdf", sortOrder: 0, available: true },
    ]);
    const res = await GET(req(), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reimbursement.receiptCount).toBe(1);
    expect(body.reimbursement.receipts).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain("receiptStorageKey");
    expect(JSON.stringify(body)).not.toContain("receipts/");
  });

  it("404 for another member's row", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("submitted", "m-other"));
    expect((await GET(req(), ctx)).status).toBe(404);
  });
});

describe("DELETE", () => {
  it("owner withdraw of a submitted row is 200", async () => {
    const res = await DELETE(req(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 1 });
  });

  it("409 pre-read on a paid row with the already-processed message — regression for members withdrawing a paid reimbursement", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("paid"));
    const res = await DELETE(req(), ctx);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("already processed");
    expect(h.deletes).toHaveLength(0);
  });

  it("409 when the atomic delete matches zero rows — regression for a read-then-delete race letting members delete a row reviewed in between", async () => {
    h.deleteResult = [];
    const res = await DELETE(req(), ctx);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("already processed");
  });

  it("404 for another member's row", async () => {
    vi.mocked(getReimbursement).mockResolvedValue(row("submitted", "m-other"));
    expect((await DELETE(req(), ctx)).status).toBe(404);
  });
});
