/**
 * T44 (query half): listReimbursementsForAdmin returns `paidTransaction` for the
 * Paid tab (B-108 / DECISION-114): the posted row's bank account, check number
 * and reconciled state, with the join columns stripped from the row.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { st } = vi.hoisted(() => ({
  st: { rows: [] as Record<string, unknown>[], receipts: new Map<string, unknown[]>(), cols: [] as unknown[] },
}));

// The receipts reader is mocked: these tests are about what the queries attach.
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({
  listReceiptsForRequests: vi.fn(async (_exec: unknown, ids: string[]) => {
    const m = new Map<string, unknown[]>();
    for (const id of ids) if (st.receipts.has(id)) m.set(id, st.receipts.get(id)!);
    return m;
  }),
}));

vi.mock("@/lib/db", () => {
  const chain = (): unknown => {
    const obj: Record<string, unknown> = {
      from: () => obj,
      innerJoin: () => obj,
      leftJoin: () => obj,
      where: () => obj,
      // Awaited directly by the member list; the admin list continues to limit/offset.
      orderBy: () => Object.assign(Promise.resolve(st.rows), { limit: () => obj }),
      limit: () => obj,
      offset: () => Promise.resolve(st.rows),
    };
    return obj;
  };
  return {
    db: {
      select: (cols?: unknown) => {
        st.cols.push(cols);
        return chain();
      },
      execute: async () => [{ count: String(st.rows.length) }],
    },
  };
});

import {
  getReimbursement,
  getReimbursementWithMember,
  listReimbursementsForAdmin,
  listReimbursementsForMember,
} from "./ledger-queries";
import { listReceiptsForRequests } from "@/lib/ledger-reimbursement-receipts";

const BASE = {
  id: "r-1",
  status: "paid",
  amountCents: 4500,
  memberFirstName: "Pat",
  memberLastName: "Member",
  paidByName: "Treasurer",
  fundName: "Administrative Fund",
  txnId: null as string | null,
  txnBankAccountId: null as string | null,
  txnBankAccountName: null as string | null,
  txnCheckNumber: null as string | null,
  txnReconciled: false,
  txnReconciledSessionId: null as string | null,
};

beforeEach(() => {
  st.rows = [];
  st.receipts = new Map();
  st.cols = [];
  vi.mocked(listReceiptsForRequests).mockClear();
});

describe("listReimbursementsForAdmin paidTransaction (T44)", () => {
  it("is null before payment and the join columns never leak onto the row", async () => {
    st.rows = [{ ...BASE, status: "submitted" }];
    const { reimbursements, total } = await listReimbursementsForAdmin({ status: "submitted" });
    expect(total).toBe(1);
    expect(reimbursements[0].paidTransaction).toBeNull();
    for (const k of ["txnId", "txnBankAccountId", "txnBankAccountName", "txnCheckNumber", "txnReconciled", "txnReconciledSessionId"]) {
      expect(k in reimbursements[0]).toBe(false);
    }
  });

  it("a repaired row carries its account and check number", async () => {
    st.rows = [
      { ...BASE, txnId: "t-1", txnBankAccountId: "b-1", txnBankAccountName: "Checking", txnCheckNumber: "8249" },
    ];
    const { reimbursements } = await listReimbursementsForAdmin({ status: "paid" });
    expect(reimbursements[0].paidTransaction).toEqual({
      id: "t-1",
      bankAccountId: "b-1",
      bankAccountName: "Checking",
      checkNumber: "8249",
      reconciled: false,
    });
  });

  it("a legacy row with no account is null-account and unreconciled (the Needs-bank-account badge)", async () => {
    st.rows = [{ ...BASE, txnId: "t-2" }];
    const { reimbursements } = await listReimbursementsForAdmin({ status: "paid" });
    expect(reimbursements[0].paidTransaction).toMatchObject({
      bankAccountId: null,
      bankAccountName: null,
      checkNumber: null,
      reconciled: false,
    });
  });

  it("reconciled is true for either mark", async () => {
    st.rows = [
      { ...BASE, txnId: "t-3", txnReconciled: true },
      { ...BASE, id: "r-2", txnId: "t-4", txnReconciledSessionId: "s-1" },
    ];
    const { reimbursements } = await listReimbursementsForAdmin({ status: "paid" });
    expect(reimbursements.map((r) => r.paidTransaction?.reconciled)).toEqual([true, true]);
  });
});

describe("receipts attached by the list queries (DECISION-132)", () => {
  const two = [
    { id: "a", displayName: "a.pdf", sortOrder: 0, available: true },
    { id: "b", displayName: "b.pdf", sortOrder: 1, available: true },
  ];

  it("listReimbursementsForAdmin attaches receipts and receiptCount to every row with exactly one listReceiptsForRequests call over the page's ids", async () => {
    st.rows = [
      { ...BASE, id: "r-1" },
      { ...BASE, id: "r-2" },
    ];
    st.receipts.set("r-1", two);
    const { reimbursements } = await listReimbursementsForAdmin({ status: "paid" });
    expect(listReceiptsForRequests).toHaveBeenCalledTimes(1);
    expect(vi.mocked(listReceiptsForRequests).mock.calls[0][1]).toEqual(["r-1", "r-2"]);
    expect(reimbursements[0].receipts).toEqual(two);
    expect(reimbursements[0].receiptCount).toBe(2);
    expect(reimbursements[1].receipts).toEqual([]);
    expect(reimbursements[1].receiptCount).toBe(0);
  });

  it("listReimbursementsForAdmin with an empty page still makes the one (empty) batch call and returns no rows", async () => {
    st.rows = [];
    const { reimbursements } = await listReimbursementsForAdmin();
    expect(reimbursements).toEqual([]);
    expect(vi.mocked(listReceiptsForRequests).mock.calls.every((c) => (c[1] as string[]).length === 0)).toBe(true);
  });

  it("listReimbursementsForMember does the same and its rows carry no receiptStorageKey", async () => {
    st.rows = [{ id: "r-1", description: "Party", amountCents: 100 }];
    st.receipts.set("r-1", two);
    const rows = await listReimbursementsForMember("m-1");
    expect(listReceiptsForRequests).toHaveBeenCalledTimes(1);
    expect(rows[0].receiptCount).toBe(2);
    expect(rows[0].receipts).toEqual(two);
    expect("receiptStorageKey" in rows[0]).toBe(false);
  });

  it("getReimbursement and getReimbursementWithMember select lists never name the legacy key", async () => {
    await getReimbursement("r-1");
    await getReimbursementWithMember("r-1");
    expect(st.cols).toHaveLength(2);
    for (const cols of st.cols) {
      expect(cols).toBeTruthy();
      expect(Object.keys(cols as object)).not.toContain("receiptStorageKey");
      expect(Object.keys(cols as object)).toContain("amountCents");
    }
  });
});
