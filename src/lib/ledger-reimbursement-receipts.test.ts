/**
 * The reimbursement receipts reader/writer (DECISION-132). A fake executor
 * records every builder call (precedent: ledger-reimbursement-link.test.ts); there
 * is no database in unit tests.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

vi.mock("@/lib/db", () => ({ db: {} }));
const existingKeys = vi.fn();
vi.mock("@/lib/receipt-storage", () => ({
  getReceiptStorage: () => ({ existingKeys }),
}));

import {
  createReimbursementWithReceipts,
  getReceiptFingerprint,
  listReceiptsForRequests,
  lockReimbursementRow,
  replaceReimbursementReceipts,
  resolveFirstReceipt,
  resolveReceiptForAdmin,
  resolveReceiptForMember,
} from "./ledger-reimbursement-receipts";

const RID = "11111111-1111-4111-8111-111111111111";
const RID2 = "22222222-2222-4222-8222-222222222222";
const SID = "33333333-3333-4333-8333-333333333333";
const MID = "44444444-4444-4444-8444-444444444444";
const dialect = new PgDialect();
const render = (w: SQL) => dialect.sqlToQuery(w);

type Call = {
  where?: SQL;
  orderBy?: unknown[];
  forMode?: string;
  limit?: number;
  join?: boolean;
  cols?: Record<string, unknown>;
};

/** A select-only exec whose Nth select() resolves results[N]. */
function fakeExec(results: unknown[][]) {
  const calls: Call[] = [];
  let n = 0;
  const exec = {
    select: (cols?: Record<string, unknown>) => {
      const call: Call = { cols };
      calls.push(call);
      const result = results[n++] ?? [];
      const chain: Record<string, unknown> = {
        from: () => chain,
        innerJoin: () => {
          call.join = true;
          return chain;
        },
        where: (w: SQL) => {
          call.where = w;
          return chain;
        },
        orderBy: (...o: unknown[]) => {
          call.orderBy = o;
          return chain;
        },
        limit: (l: number) => {
          call.limit = l;
          return chain;
        },
        for: (mode: string) => {
          call.forMode = mode;
          return chain;
        },
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
          Promise.resolve(result).then(res, rej),
      };
      return chain;
    },
  };
  return { exec: exec as never, calls };
}

/** A transaction handle recording the order of every builder entry point. */
function fakeDatabase(opts: { lockRow?: { id: string; status: string } | null; parentId?: string } = {}) {
  const order: string[] = [];
  const captured: { insertValues: unknown[]; updateSet?: Record<string, unknown> } = { insertValues: [] };
  const lock = opts.lockRow === undefined ? { id: RID, status: "submitted" } : opts.lockRow;
  let insertCount = 0;
  const tx = {
    select: () => {
      order.push("select");
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: () => chain,
        for: (m: string) => {
          order.push(`for:${m}`);
          return chain;
        },
        then: (res: (v: unknown) => unknown) => Promise.resolve(lock ? [lock] : []).then(res),
      };
      return chain;
    },
    delete: () => {
      order.push("delete");
      return { where: async () => undefined };
    },
    insert: () => {
      order.push("insert");
      const idx = insertCount++;
      return {
        values: (v: unknown) => {
          captured.insertValues.push(v);
          const p = Promise.resolve(undefined) as Promise<unknown> & { returning?: unknown };
          p.returning = async () => [{ id: opts.parentId ?? RID }];
          void idx;
          return p;
        },
      };
    },
    update: () => {
      order.push("update");
      return {
        set: (s: Record<string, unknown>) => {
          captured.updateSet = s;
          return { where: async () => undefined };
        },
      };
    },
  };
  let txCount = 0;
  const database = {
    transaction: async (cb: (t: unknown) => Promise<unknown>) => {
      txCount++;
      return cb(tx);
    },
  };
  return { database: database as never, tx: tx as never, order, captured, txCount: () => txCount };
}

beforeEach(() => {
  existingKeys.mockReset();
  existingKeys.mockImplementation(async (keys: string[]) => new Set(keys));
});

describe("listReceiptsForRequests", () => {
  it("issues one rows query for many ids and orders by sort_order then id (no per-request query)", async () => {
    const { exec, calls } = fakeExec([
      [
        { reimbursementId: RID, id: "a", storageKey: "receipts/x/1.pdf", sortOrder: 0 },
        { reimbursementId: RID2, id: "b", storageKey: "receipts/x/2.pdf", sortOrder: 0 },
      ],
    ]);
    const out = await listReceiptsForRequests(exec, [RID, RID2, RID]);
    expect(calls).toHaveLength(1);
    expect(calls[0].orderBy).toHaveLength(2);
    expect(render(calls[0].where as SQL).params.filter((p) => p === RID)).toHaveLength(1); // de-duplicated
    expect(out.get(RID)?.[0].id).toBe("a");
    expect(out.get(RID2)?.[0].id).toBe("b");
  });

  it("returns a synthetic id-null ref from the legacy column for a request with zero rows and issues the legacy select only for those ids", async () => {
    const { exec, calls } = fakeExec([
      [{ reimbursementId: RID, id: "a", storageKey: "receipts/x/1.pdf", sortOrder: 0 }],
      [{ id: RID2, key: "receipts/y/old.pdf" }],
    ]);
    const out = await listReceiptsForRequests(exec, [RID, RID2]);
    expect(calls).toHaveLength(2);
    const legacyParams = render(calls[1].where as SQL).params;
    expect(legacyParams).toContain(RID2);
    expect(legacyParams).not.toContain(RID);
    expect(out.get(RID2)).toEqual([{ id: null, displayName: "old.pdf", sortOrder: 0, available: true }]);
  });

  it("omits the legacy ref when the legacy value is null", async () => {
    const { exec } = fakeExec([[], [{ id: RID, key: null }]]);
    const out = await listReceiptsForRequests(exec, [RID]);
    expect(out.get(RID)).toBeUndefined();
  });

  it("returned refs never contain a key (checked with Object.keys on every ref)", async () => {
    const { exec } = fakeExec([
      [
        { reimbursementId: RID, id: "a", storageKey: "receipts/x/1.pdf", sortOrder: 0 },
        { reimbursementId: RID, id: "b", storageKey: "receipts/x/2.pdf", sortOrder: 1 },
      ],
    ]);
    const out = await listReceiptsForRequests(exec, [RID]);
    for (const r of out.get(RID) ?? []) {
      expect(Object.keys(r).sort()).toEqual(["available", "displayName", "id", "sortOrder"]);
      expect(JSON.stringify(r)).not.toContain("receipts/");
    }
  });

  it("available is false for a key existingKeys omits, and existingKeys is called once per list call", async () => {
    existingKeys.mockResolvedValue(new Set(["receipts/x/1.pdf"]));
    const { exec } = fakeExec([
      [
        { reimbursementId: RID, id: "a", storageKey: "receipts/x/1.pdf", sortOrder: 0 },
        { reimbursementId: RID, id: "b", storageKey: "receipts/x/2.pdf", sortOrder: 1 },
        { reimbursementId: RID2, id: "c", storageKey: "receipts/x/3.pdf", sortOrder: 0 },
      ],
    ]);
    const out = await listReceiptsForRequests(exec, [RID, RID2]);
    expect(existingKeys).toHaveBeenCalledTimes(1);
    expect(out.get(RID)?.map((r) => r.available)).toEqual([true, false]);
    expect(out.get(RID2)?.[0].available).toBe(false);
  });

  it("a throwing existingKeys leaves every ref available (fail-open)", async () => {
    existingKeys.mockRejectedValue(new Error("storage down"));
    const { exec } = fakeExec([
      [{ reimbursementId: RID, id: "a", storageKey: "receipts/x/1.pdf", sortOrder: 0 }],
    ]);
    const out = await listReceiptsForRequests(exec, [RID]);
    expect(out.get(RID)?.[0].available).toBe(true);
  });

  it("issues no query for empty input", async () => {
    const { exec, calls } = fakeExec([]);
    expect((await listReceiptsForRequests(exec, [])).size).toBe(0);
    expect(calls).toHaveLength(0);
  });
});

describe("resolvers", () => {
  it("resolveReceiptForMember returns null and issues no query for a malformed receipt id or a malformed reimbursement id", async () => {
    const { exec, calls } = fakeExec([[{ key: "k" }]]);
    expect(await resolveReceiptForMember(exec, { reimbursementId: RID, receiptId: "nope", memberId: MID })).toBeNull();
    expect(await resolveReceiptForMember(exec, { reimbursementId: "nope", receiptId: SID, memberId: MID })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("resolveReceiptForMember uses one query whose WHERE contains the receipt id, the reimbursement id and the member id", async () => {
    const { exec, calls } = fakeExec([[{ key: "receipts/x/1.pdf" }]]);
    const out = await resolveReceiptForMember(exec, { reimbursementId: RID, receiptId: SID, memberId: MID });
    expect(out).toEqual({ key: "receipts/x/1.pdf" });
    expect(calls).toHaveLength(1);
    expect(calls[0].join).toBe(true);
    const q = render(calls[0].where as SQL);
    expect(q.params).toEqual(expect.arrayContaining([RID, SID, MID]));
  });

  it("resolveReceiptForAdmin uses one query containing both ids and no member predicate", async () => {
    const { exec, calls } = fakeExec([[{ key: "k" }]]);
    await resolveReceiptForAdmin(exec, { reimbursementId: RID, receiptId: SID });
    expect(calls).toHaveLength(1);
    const q = render(calls[0].where as SQL);
    expect(q.params).toEqual(expect.arrayContaining([RID, SID]));
    expect(q.sql).not.toContain("submitted_by_member_id");
    expect(calls[0].join).toBeUndefined();
  });

  it("resolveFirstReceipt returns the lowest sort_order receipt, falls back to the legacy key with no rows, and applies the member predicate only when given", async () => {
    const a = fakeExec([[{ key: "receipts/x/first.pdf" }]]);
    expect(await resolveFirstReceipt(a.exec, { reimbursementId: RID })).toEqual({ key: "receipts/x/first.pdf" });
    expect(a.calls[0].orderBy).toHaveLength(2);
    expect(a.calls[0].limit).toBe(1);
    expect(render(a.calls[0].where as SQL).sql).not.toContain("submitted_by_member_id");

    const b = fakeExec([[], [{ key: "receipts/x/legacy.pdf" }]]);
    expect(await resolveFirstReceipt(b.exec, { reimbursementId: RID, memberId: MID })).toEqual({
      key: "receipts/x/legacy.pdf",
    });
    expect(b.calls).toHaveLength(2);
    expect(render(b.calls[0].where as SQL).params).toContain(MID);
    expect(render(b.calls[1].where as SQL).params).toContain(MID);

    const c = fakeExec([[], [{ key: null }]]);
    expect(await resolveFirstReceipt(c.exec, { reimbursementId: RID })).toBeNull();

    const d = fakeExec([]);
    expect(await resolveFirstReceipt(d.exec, { reimbursementId: "bad" })).toBeNull();
    expect(d.calls).toHaveLength(0);
  });
});

describe("getReceiptFingerprint", () => {
  const fp = async (rows: unknown[]) => getReceiptFingerprint(fakeExec([rows]).exec, RID);

  it("changes when a receipt is added, removed, replaced or reordered and is stable otherwise", async () => {
    const base = await fp([{ id: "a" }, { id: "b" }]);
    expect(await fp([{ id: "a" }, { id: "b" }])).toBe(base);
    expect(await fp([{ id: "a" }, { id: "b" }, { id: "c" }])).not.toBe(base);
    expect(await fp([{ id: "a" }])).not.toBe(base);
    expect(await fp([{ id: "a" }, { id: "z" }])).not.toBe(base);
    expect(await fp([{ id: "b" }, { id: "a" }])).not.toBe(base);
  });

  it("for a zero-row request with a legacy key includes the legacy marker and never reads bytes", async () => {
    const { exec, calls } = fakeExec([[], [{ key: "receipts/x/old.pdf" }]]);
    expect(await getReceiptFingerprint(exec, RID)).toBe("legacy:receipts/x/old.pdf");
    expect(calls.every((c) => !("bytes" in (c.cols ?? {})))).toBe(true);
    expect(existingKeys).not.toHaveBeenCalled();
  });

  it("a request-set change between the handler read and the in-transaction read changes the fingerprint (the pay-guard building block)", async () => {
    const atHandler = await getReceiptFingerprint(fakeExec([[{ id: "a" }]]).exec, RID);
    const inTx = await getReceiptFingerprint(fakeExec([[{ id: "a" }, { id: "b" }]]).exec, RID);
    expect(inTx).not.toBe(atHandler);
  });
});

describe("lockReimbursementRow", () => {
  it("issues a select ending in FOR UPDATE", async () => {
    const { exec, calls } = fakeExec([[{ id: RID, status: "submitted" }]]);
    const row = await lockReimbursementRow(exec as never, RID);
    expect(row).toEqual({ id: RID, status: "submitted" });
    expect(calls[0].forMode).toBe("update");
  });
});

describe("createReimbursementWithReceipts", () => {
  it("runs in one transaction, inserts the parent with the first key in the legacy column and the children with sortOrder 0..n-1", async () => {
    const f = fakeDatabase({ parentId: RID });
    const out = await createReimbursementWithReceipts(
      f.database,
      {
        submittedByMemberId: MID,
        submittedByUserId: SID,
        amountCents: 4500,
        description: "Party",
        beneficiaryCause: null,
      },
      ["receipts/x/a.pdf", "receipts/x/b.pdf", "receipts/x/c.pdf"],
    );
    expect(out).toEqual({ id: RID });
    expect(f.txCount()).toBe(1);
    const [parent, children] = f.captured.insertValues as [Record<string, unknown>, Record<string, unknown>[]];
    expect(parent.receiptStorageKey).toBe("receipts/x/a.pdf");
    expect(parent.status).toBe("submitted");
    expect(children.map((c) => [c.storageKey, c.sortOrder, c.reimbursementId])).toEqual([
      ["receipts/x/a.pdf", 0, RID],
      ["receipts/x/b.pdf", 1, RID],
      ["receipts/x/c.pdf", 2, RID],
    ]);
  });
});

describe("replaceReimbursementReceipts", () => {
  const args = { id: RID, keys: ["receipts/x/n1.pdf", "receipts/x/n2.pdf"], parentSet: { description: "New" } };

  it("locks first, then deletes, then inserts, then updates the parent (call order)", async () => {
    const f = fakeDatabase();
    expect(await replaceReimbursementReceipts(f.database, args)).toEqual({ ok: true });
    expect(f.order).toEqual(["select", "for:update", "delete", "insert", "update"]);
    expect(f.txCount()).toBe(1);
  });

  it("sets updatedAt to a new Date and the legacy column to the first key in the parent update", async () => {
    const f = fakeDatabase();
    const before = Date.now();
    await replaceReimbursementReceipts(f.database, args);
    expect(f.captured.updateSet?.updatedAt).toBeInstanceOf(Date);
    expect((f.captured.updateSet?.updatedAt as Date).getTime()).toBeGreaterThanOrEqual(before);
    expect(f.captured.updateSet?.receiptStorageKey).toBe("receipts/x/n1.pdf");
    expect(f.captured.updateSet?.description).toBe("New");
  });

  it("on a non-submitted request returns not_submitted and issues no delete, insert or update", async () => {
    const f = fakeDatabase({ lockRow: { id: RID, status: "paid" } });
    expect(await replaceReimbursementReceipts(f.database, args)).toEqual({ ok: false, reason: "not_submitted" });
    expect(f.order).toEqual(["select", "for:update"]);
  });

  it("returns not_found when the lock finds no row", async () => {
    const f = fakeDatabase({ lockRow: null });
    expect(await replaceReimbursementReceipts(f.database, args)).toEqual({ ok: false, reason: "not_found" });
    expect(f.order).toEqual(["select", "for:update"]);
  });
});
