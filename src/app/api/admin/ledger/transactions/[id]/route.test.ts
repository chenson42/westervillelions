/**
 * Unit tests for PATCH /api/admin/ledger/transactions/[id]. Covers:
 *
 *   - the bank-account-immutability fix for Transfer/Sweep pairs
 *     (DECISION-058, docs/work-log/2026-07-29-ledger-account-transfers.md):
 *     prior to that fix, `?both=true` force-applied an edited `bankAccountId`
 *     to BOTH legs of a transfer pair — correct under the old same-entity,
 *     one-bank-account-per-pair invariant, but silent data corruption the
 *     moment a pair can legitimately have two different bankAccountId values
 *     (an Account Transfer or a cross-entity Sweep). Fix: bankAccountId is
 *     silently ignored (not 400ed) for ANY row with a non-null
 *     transferGroupId, regardless of the `both` query param.
 *
 *   - the reconciled-lock donor-link carve-out (DECISION-099,
 *     docs/work-log/2026-09-21-reconciled-donor-link-carveout.md Phase 3,
 *     named tests 8-17): a request whose body's key set is EXACTLY
 *     `{ donorId }` now passes the reconciled-row lock; anything else — an
 *     unrelated field alone, or donorId bundled with any other field — still
 *     403s exactly as before. approvedAt/rejected guards are untouched by
 *     the carve-out. The transfer-pair `?both=true` branch is skipped
 *     entirely for a carve-out-shaped edit. A successful carve-out edit
 *     writes one attributed ledgerAuditLog row; an ordinary edit on a
 *     non-reconciled row writes none.
 *
 * Hermetic: mocks @/lib/auth, @/lib/permissions-server, @/lib/db, and
 * @/lib/receipt-storage — importing the real @/lib/db module throws at
 * import time without DATABASE_URL (see the header comment in
 * src/lib/ledger-queries.test.ts for the same rationale). @/lib/db/schema is
 * imported directly (real, unmocked) purely for table-reference identity —
 * it does not touch a DB connection at import time (only src/lib/db/index.ts
 * does), same pattern as src/lib/ledger-category-queries.test.ts.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));

// B-172 Inc 2a: the sweep-link loaders are DB reads; tests drive them through
// this state (everything else in the module stays real).
const { sweepState } = vi.hoisted(() => ({
  sweepState: {
    role: { isLeg: false, hasLiveCopy: false, hasAnyCopy: false },
    receiptSentAt: null as Date | null,
  },
}));
vi.mock("@/lib/ledger-sweep-link", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ledger-sweep-link")>()),
  loadSweepRole: vi.fn(async () => ({ ...sweepState.role })),
  getSweptSourceReceiptSentAt: vi.fn(async () => sweepState.receiptSentAt),
}));
vi.mock("@/lib/reconciliation-queries", () => ({ getMatchForTransaction: vi.fn() }));
vi.mock("@/lib/receipt-storage", () => ({
  RECEIPT_KEY_REGEX: /^receipts\/.+$/,
  getReceiptStorage: vi.fn(() => ({ delete: vi.fn(() => Promise.resolve()) })),
}));

const { mockDbState } = vi.hoisted(() => ({
  mockDbState: {
    existing: null as Record<string, unknown> | null,
    /** Answers the partner-group select in the ?both=true + transferGroupId branch, and any other non-donor select (funds/categories). */
    partnerRows: [] as Record<string, unknown>[],
    /** Answers the donor-existence select (`db.select(...).from(ledgerDonors)...`) specifically. */
    donorRows: [] as Record<string, unknown>[],
    /** Answers the bank-account lookup (`from(ledgerBankAccounts)`) used to validate a changed bankAccountId. */
    bankRows: [] as Record<string, unknown>[],
    updates: [] as { set: Record<string, unknown> }[],
    inserts: [] as { table: unknown; values: Record<string, unknown> }[],
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    query: {
      ledgerTransactions: {
        findFirst: vi.fn(() => Promise.resolve(mockDbState.existing)),
      },
    },
    select: vi.fn(() => ({
      from: (table: unknown) => {
        // `ledgerDonors` below is the real, unmocked @/lib/db/schema export —
        // the same module instance route.ts itself imports — so this
        // identity check is safe even though this closure is defined inside
        // the @/lib/db mock factory: it isn't evaluated until a test
        // actually invokes PATCH(), by which point every module in the
        // graph (including this file's own `ledgerDonors` import below) is
        // fully resolved.
        const rows =
          table === ledgerDonors
            ? mockDbState.donorRows
            : table === ledgerBankAccounts
              ? mockDbState.bankRows
              : mockDbState.partnerRows;
        const thenable = Promise.resolve(rows) as Promise<unknown[]> & {
          limit: () => Promise<unknown[]>;
        };
        thenable.limit = () => Promise.resolve(rows);
        return {
          where: () => thenable,
        };
      },
    })),
    update: vi.fn(() => ({
      set: (set: Record<string, unknown>) => ({
        where: () => {
          mockDbState.updates.push({ set });
          return Promise.resolve(undefined);
        },
      }),
    })),
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => {
      const tx = {
        update: () => ({
          set: (set: Record<string, unknown>) => ({
            where: () => {
              mockDbState.updates.push({ set });
              return Promise.resolve(undefined);
            },
          }),
        }),
        insert: (table: unknown) => ({
          values: (values: Record<string, unknown>) => {
            mockDbState.inserts.push({ table, values });
            return Promise.resolve(undefined);
          },
        }),
      };
      return cb(tx);
    }),
  },
}));

import { PATCH } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { ledgerAuditLog, ledgerDonors, ledgerBankAccounts } from "@/lib/db/schema";
import { getMatchForTransaction } from "@/lib/reconciliation-queries";
import { RECONCILED_LOCK_CARVEOUT_FIELDS } from "@/lib/ledger";

function makeRequest(body: unknown, url: string): NextRequest {
  return { json: async () => body, url } as unknown as NextRequest;
}
function makeParams(id = "txn-source") {
  return { params: Promise.resolve({ id }) };
}

const BANK_OLD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BANK_NEW = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const BASE_URL = "http://localhost/api/admin/ledger/transactions/txn-source";

const SWEEP_SOURCE_LEG = {
  id: "txn-source",
  entityId: "entity-club",
  fundId: "fund-activity",
  flow: "expense",
  transferGroupId: "group-1",
  approvedAt: null,
  status: "pending",
  reconciledSessionId: null,
  receiptStorageKey: null,
};

const SWEEP_DEST_LEG = {
  id: "txn-dest",
  approvedAt: null,
  reconciledSessionId: null,
};

const ORDINARY_TXN = {
  id: "txn-ordinary",
  entityId: "entity-club",
  fundId: "fund-admin",
  flow: "expense",
  transferGroupId: null,
  approvedAt: null,
  status: "posted",
  reconciledSessionId: null,
  receiptStorageKey: null,
};

const RECONCILED_TXN = {
  id: "txn-reconciled",
  entityId: "entity-club",
  fundId: "fund-admin",
  flow: "expense",
  transferGroupId: null,
  approvedAt: null,
  status: "posted",
  reconciledSessionId: "session-1",
  receiptStorageKey: null,
  donorId: null,
  budgetLineId: null,
};

beforeEach(() => {
  sweepState.role = { isLeg: false, hasLiveCopy: false, hasAnyCopy: false };
  sweepState.receiptSentAt = null;
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
  mockDbState.existing = null;
  mockDbState.partnerRows = [];
  mockDbState.donorRows = [];
  mockDbState.bankRows = [];
  vi.mocked(getMatchForTransaction).mockReset();
  vi.mocked(getMatchForTransaction).mockResolvedValue(null);
  mockDbState.updates = [];
  mockDbState.inserts = [];
});

describe("PATCH .../[id] — bank-account immutability for Transfer/Sweep pairs (DECISION-058)", () => {
  it("editing a Sweep pair's amount/date/memo via ?both=true no longer touches bankAccountId on either leg even if the request body includes one", async () => {
    mockDbState.existing = { ...SWEEP_SOURCE_LEG };
    mockDbState.partnerRows = [SWEEP_DEST_LEG];

    const res = await PATCH(
      makeRequest(
        {
          amountCents: 6000,
          txnDate: "2026-08-01",
          memo: "updated memo",
          bankAccountId: "bank-attempted-change",
        },
        `${BASE_URL}?both=true`,
      ),
      makeParams("txn-source"),
    );

    expect(res.status).toBe(200);
    expect(mockDbState.updates).toHaveLength(2);
    const [targetUpdate, partnerUpdate] = mockDbState.updates;

    // amount/date/memo DID apply to both legs...
    expect(targetUpdate.set.amountCents).toBe(6000);
    expect(targetUpdate.set.txnDate).toBe("2026-08-01");
    expect(targetUpdate.set.memo).toBe("updated memo");
    expect(partnerUpdate.set.amountCents).toBe(6000);
    expect(partnerUpdate.set.txnDate).toBe("2026-08-01");
    expect(partnerUpdate.set.memo).toBe("updated memo");

    // ...but bankAccountId was NOT propagated to either leg's update payload.
    expect("bankAccountId" in targetUpdate.set).toBe(false);
    expect("bankAccountId" in partnerUpdate.set).toBe(false);
  });

  it("attempting to change bankAccountId on a single Sweep/Transfer leg WITHOUT ?both=true is also silently ignored (immutable post-creation for any pair)", async () => {
    mockDbState.existing = { ...SWEEP_SOURCE_LEG };

    const res = await PATCH(
      makeRequest({ memo: "just a memo edit", bankAccountId: "bank-attempted-change" }, BASE_URL),
      makeParams("txn-source"),
    );

    expect(res.status).toBe(200);
    expect(mockDbState.updates).toHaveLength(1);
    expect("bankAccountId" in mockDbState.updates[0].set).toBe(false);
    expect(mockDbState.updates[0].set.memo).toBe("just a memo edit");
  });

  it("regression: an ordinary (non-pair) transaction's bankAccountId can still be changed normally", async () => {
    mockDbState.existing = { ...ORDINARY_TXN, bankAccountId: BANK_OLD };
    mockDbState.bankRows = [{ id: BANK_NEW, entityId: "entity-club", isActive: true }];

    const res = await PATCH(
      makeRequest({ bankAccountId: BANK_NEW }, BASE_URL),
      makeParams("txn-ordinary"),
    );

    expect(res.status).toBe(200);
    expect(mockDbState.updates).toHaveLength(1);
    expect(mockDbState.updates[0].set.bankAccountId).toBe(BANK_NEW);
  });

  it("regression: a blank/missing bankAccountId on a non-pair transaction still 400s", async () => {
    mockDbState.existing = { ...ORDINARY_TXN };

    const res = await PATCH(makeRequest({ bankAccountId: "" }, BASE_URL), makeParams("txn-ordinary"));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Select a bank account before saving this transaction.");
    expect(mockDbState.updates).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Reconciled-lock donor-link carve-out (DECISION-099) — Phase 3 named tests
// 8-17 (docs/work-log/2026-09-21-reconciled-donor-link-carveout.md).
// ---------------------------------------------------------------------------

describe("PATCH .../[id] — reconciled-lock donor-link carve-out (DECISION-099)", () => {
  it("test 8: a reconciled row accepts a donorId-only PATCH — 200, donorId updated", async () => {
    mockDbState.existing = { ...RECONCILED_TXN };
    mockDbState.donorRows = [{ id: "donor-1" }];

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );

    expect(res.status).toBe(200);
    const txnUpdate = mockDbState.updates.find((u) => "donorId" in u.set);
    expect(txnUpdate?.set.donorId).toBe("donor-1");
  });

  it("test 9: a reconciled row accepts donorId: null (unlink) — 200, donorId cleared", async () => {
    mockDbState.existing = { ...RECONCILED_TXN, donorId: "donor-old" };

    const res = await PATCH(
      makeRequest(
        { donorId: null },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );

    expect(res.status).toBe(200);
    const txnUpdate = mockDbState.updates.find((u) => "donorId" in u.set);
    expect(txnUpdate?.set.donorId).toBeNull();
  });

  it("test 10: a reconciled row rejects donorId bundled with amountCents — 403, the WHOLE request fails, nothing applied", async () => {
    mockDbState.existing = { ...RECONCILED_TXN };
    mockDbState.donorRows = [{ id: "donor-1" }];

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1", amountCents: 100 },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe(
      "This transaction was cleared by a closed reconciliation session — reopen it to edit or delete this row",
    );
    expect(mockDbState.updates).toHaveLength(0);
    expect(mockDbState.inserts).toHaveLength(0);
  });

  it("test 11: a reconciled row rejects an unrelated field alone (categoryId) — still 403", async () => {
    mockDbState.existing = { ...RECONCILED_TXN };

    const res = await PATCH(
      makeRequest(
        { categoryId: "cat-1" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );

    expect(res.status).toBe(403);
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("test 12: an APPROVED row (also reconciled) still 403s a donorId-only PATCH — the approvedAt guard fires before the carve-out is ever reached", async () => {
    mockDbState.existing = {
      ...RECONCILED_TXN,
      approvedAt: new Date("2026-08-01T00:00:00Z"),
    };

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe(
      "Approved transactions cannot be edited. Record a refund entry to correct one.",
    );
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("test 13: a REJECTED row (also reconciled) still 403s a donorId-only PATCH — the rejected guard fires before the carve-out is ever reached", async () => {
    mockDbState.existing = { ...RECONCILED_TXN, status: "rejected" };

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe("Rejected transactions cannot be edited");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("test 14: a successful carve-out edit writes exactly one attributed ledgerAuditLog row", async () => {
    mockDbState.existing = {
      ...RECONCILED_TXN,
      donorId: "donor-old",
      reconciledSessionId: "session-42",
    };
    mockDbState.donorRows = [{ id: "donor-new" }];

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-new" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );

    expect(res.status).toBe(200);
    const auditInserts = mockDbState.inserts.filter((i) => i.table === ledgerAuditLog);
    expect(auditInserts).toHaveLength(1);
    const row = auditInserts[0].values;
    expect(row.action).toBe("donor_linked_on_reconciled_transaction");
    expect(row.targetTransactionId).toBe("txn-reconciled");
    expect(row.actorUserId).toBe("user-1");
    expect(JSON.parse(row.before as string)).toEqual({ donorId: "donor-old" });
    expect(JSON.parse(row.after as string)).toEqual({ donorId: "donor-new" });
    expect(row.details).toContain("session-42");
  });

  it("C19: neither donor-link write site (reconciled carve-out and ordinary) ever sets the acknowledgment's donee_entity_id (write-once, DECISION-112)", async () => {
    mockDbState.donorRows = [{ id: "donor-1" }];
    for (const existing of [RECONCILED_TXN, { ...RECONCILED_TXN, reconciledSessionId: null }]) {
      mockDbState.updates = [];
      mockDbState.existing = existing;
      const res = await PATCH(
        makeRequest({ donorId: "donor-1" }, "http://localhost/api/admin/ledger/transactions/txn-reconciled"),
        makeParams("txn-reconciled"),
      );
      expect(res.status).toBe(200);
      expect(mockDbState.updates.length).toBeGreaterThan(0);
      for (const u of mockDbState.updates) expect(Object.keys(u.set)).not.toContain("doneeEntityId");
    }
  });

  it("test 15: a non-reconciled row's donorId edit is unchanged from today's behavior — 200, no audit row", async () => {
    mockDbState.existing = { ...RECONCILED_TXN, reconciledSessionId: null };
    mockDbState.donorRows = [{ id: "donor-1" }];

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1" },
        "http://localhost/api/admin/ledger/transactions/txn-reconciled",
      ),
      makeParams("txn-reconciled"),
    );

    expect(res.status).toBe(200);
    const txnUpdate = mockDbState.updates.find((u) => "donorId" in u.set);
    expect(txnUpdate?.set.donorId).toBe("donor-1");
    expect(mockDbState.inserts).toHaveLength(0);
  });

  it("test 16: a carve-out edit on a reconciled transfer leg skips the transfer-pair branch entirely, even with ?both=true — 200, not the partner's 403, partner never touched", async () => {
    mockDbState.existing = {
      ...RECONCILED_TXN,
      id: "txn-transfer-source",
      transferGroupId: "group-recon",
      reconciledSessionId: "session-1",
    };
    mockDbState.donorRows = [{ id: "donor-1" }];
    // The partner leg is ALSO reconciled — if the transfer-pair branch ran
    // despite the carve-out, this would 403 ("The paired transfer
    // transaction was cleared by a closed reconciliation session..."). A 200
    // here is only possible if that branch was never entered.
    mockDbState.partnerRows = [
      { id: "txn-transfer-dest", approvedAt: null, reconciledSessionId: "session-1" },
    ];

    const res = await PATCH(
      makeRequest(
        { donorId: "donor-1" },
        "http://localhost/api/admin/ledger/transactions/txn-transfer-source?both=true",
      ),
      makeParams("txn-transfer-source"),
    );

    expect(res.status).toBe(200);
    // Single-row path only: the requested row's update + the acknowledgment
    // donor-link update. No third update (a symmetric partner-leg update)
    // ever appears — proving the partner was never touched.
    expect(mockDbState.updates).toHaveLength(2);
    expect(mockDbState.updates.every((u) => u.set.donorId === "donor-1")).toBe(true);
  });

  it("test 17: regression — a non-reconciled transfer leg's ?both=true bundle (amountCents + donorId) still takes the transfer-pair path unchanged", async () => {
    mockDbState.existing = { ...SWEEP_SOURCE_LEG, donorId: null };
    mockDbState.partnerRows = [SWEEP_DEST_LEG];
    mockDbState.donorRows = [{ id: "donor-1" }];

    const res = await PATCH(
      makeRequest({ amountCents: 6000, donorId: "donor-1" }, `${BASE_URL}?both=true`),
      makeParams("txn-source"),
    );

    expect(res.status).toBe(200);
    // Both legs' amountCents update still fired — the new `&& !carveout`
    // clause changes nothing here: this body isn't carve-out-shaped (donorId
    // bundled with amountCents), so carveout is false regardless, exactly as
    // it was before this feature existed.
    const legUpdates = mockDbState.updates.filter((u) => "amountCents" in u.set);
    expect(legUpdates).toHaveLength(2);
    expect(legUpdates[0].set.amountCents).toBe(6000);
    expect(legUpdates[1].set.amountCents).toBe(6000);
  });
});


// ---------------------------------------------------------------------------
// DECISION-109 — T23 (fundId is never editable here) and T24 (bank-account
// validation + open-session-match guard).
// ---------------------------------------------------------------------------

describe("PATCH .../[id] — fundId is rejected (T23)", () => {
  it("400 'Use Move to another fund.' on an ordinary row, writing nothing", async () => {
    mockDbState.existing = { ...ORDINARY_TXN };
    const res = await PATCH(makeRequest({ fundId: "fund-activity", memo: "x" }, BASE_URL), makeParams("txn-ordinary"));
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe("Use Move to another fund.");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("400 on a reconciled row (the fundId check precedes the reconciled lock)", async () => {
    mockDbState.existing = { ...RECONCILED_TXN };
    const res = await PATCH(makeRequest({ fundId: "fund-activity" }, BASE_URL), makeParams("txn-reconciled"));
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe("Use Move to another fund.");
  });

  it("{ donorId, fundId } is 400, never the donorId-only 200 carve-out", async () => {
    mockDbState.existing = { ...RECONCILED_TXN };
    mockDbState.donorRows = [{ id: "donor-1" }];
    const res = await PATCH(
      makeRequest({ donorId: "donor-1", fundId: "fund-activity" }, BASE_URL),
      makeParams("txn-reconciled"),
    );
    expect(res.status).toBe(400);
    expect(mockDbState.updates).toHaveLength(0);
    expect(mockDbState.inserts).toHaveLength(0);
  });

  it("RECONCILED_LOCK_CARVEOUT_FIELDS is still exactly ['donorId']", () => {
    expect([...RECONCILED_LOCK_CARVEOUT_FIELDS]).toEqual(["donorId"]);
  });
});

describe("PATCH .../[id] — bankAccountId validation (T24)", () => {
  const ROW = { ...ORDINARY_TXN, bankAccountId: BANK_OLD };

  it("malformed id is 400, with no bank-account lookup and no write", async () => {
    mockDbState.existing = { ...ROW };
    const res = await PATCH(makeRequest({ bankAccountId: "bank-new" }, BASE_URL), makeParams("txn-ordinary"));
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe("Select a valid bank account.");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("nonexistent id is 400 (not an FK 500)", async () => {
    mockDbState.existing = { ...ROW };
    mockDbState.bankRows = [];
    const res = await PATCH(makeRequest({ bankAccountId: BANK_NEW }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(400);
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("cross-entity account is 400", async () => {
    mockDbState.existing = { ...ROW };
    mockDbState.bankRows = [{ id: BANK_NEW, entityId: "entity-foundation", isActive: true }];
    const res = await PATCH(makeRequest({ bankAccountId: BANK_NEW }, BASE_URL), makeParams("txn-ordinary"));
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe("Bank account does not belong to this entity.");
  });

  it("inactive account is 400 when the value is changed", async () => {
    mockDbState.existing = { ...ROW };
    mockDbState.bankRows = [{ id: BANK_NEW, entityId: "entity-club", isActive: false }];
    const res = await PATCH(makeRequest({ bankAccountId: BANK_NEW }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(400);
  });

  it("an UNCHANGED value skips validation: an inactive current account does not block an unrelated edit", async () => {
    mockDbState.existing = { ...ROW };
    mockDbState.bankRows = [{ id: BANK_OLD, entityId: "entity-club", isActive: false }];
    vi.mocked(getMatchForTransaction).mockResolvedValue({ id: "match-1" } as never);
    const res = await PATCH(
      makeRequest({ bankAccountId: BANK_OLD, memo: "fix typo" }, BASE_URL),
      makeParams("txn-ordinary"),
    );
    expect(res.status).toBe(200);
    expect(getMatchForTransaction).not.toHaveBeenCalled();
    expect(mockDbState.updates[0].set.memo).toBe("fix typo");
  });

  it("a row matched in an open session is 403 when the account CHANGES", async () => {
    mockDbState.existing = { ...ROW };
    mockDbState.bankRows = [{ id: BANK_NEW, entityId: "entity-club", isActive: true }];
    vi.mocked(getMatchForTransaction).mockResolvedValue({ id: "match-1" } as never);
    const res = await PATCH(makeRequest({ bankAccountId: BANK_NEW }, BASE_URL), makeParams("txn-ordinary"));
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.error).toContain("Unmatch it before changing its bank account");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("a transfer leg still ignores bankAccountId (DECISION-058), even a malformed one", async () => {
    mockDbState.existing = { ...SWEEP_SOURCE_LEG };
    const res = await PATCH(
      makeRequest({ memo: "m", bankAccountId: "garbage" }, BASE_URL),
      makeParams("txn-source"),
    );
    expect(res.status).toBe(200);
    expect("bankAccountId" in mockDbState.updates[0].set).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// B-108 / T1 — behavior pin for the shared normalizeCheckNumber migration
// ---------------------------------------------------------------------------

describe("PATCH .../[id] — checkNumber normalizer (T1 pin)", () => {
  it("a 21-character check number is still 400 with the same message, writing nothing", async () => {
    mockDbState.existing = { ...ORDINARY_TXN, bankAccountId: BANK_OLD };
    const res = await PATCH(
      makeRequest({ checkNumber: "1".repeat(21) }, BASE_URL),
      makeParams("txn-ordinary"),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("checkNumber must not exceed 20 characters");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("omitting checkNumber leaves the column untouched", async () => {
    mockDbState.existing = { ...ORDINARY_TXN, bankAccountId: BANK_OLD };
    const res = await PATCH(makeRequest({ memo: "note" }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(200);
    expect("checkNumber" in mockDbState.updates[0].set).toBe(false);
  });

  it("a padded check number is trimmed and null clears it", async () => {
    mockDbState.existing = { ...ORDINARY_TXN, bankAccountId: BANK_OLD };
    let res = await PATCH(makeRequest({ checkNumber: " 8249 " }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(200);
    expect(mockDbState.updates[0].set.checkNumber).toBe("8249");
    mockDbState.updates = [];
    res = await PATCH(makeRequest({ checkNumber: null }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(200);
    expect(mockDbState.updates[0].set.checkNumber).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// B-108 / DECISION-114 / T22 — the approvedAt guard stays UNCONDITIONAL. The
// dedicated .../correct route is the only write path onto an approved row; none
// of its allowlisted fields may become editable through PATCH.
// ---------------------------------------------------------------------------

describe("PATCH .../[id] — approvedAt guard is still unconditional (T22)", () => {
  const APPROVED_EXPENSE = {
    ...ORDINARY_TXN,
    id: "txn-paid-reimbursement",
    approvedAt: new Date("2026-10-01T09:00:00Z"),
    bankAccountId: null,
    donorId: null,
    budgetLineId: null,
  };

  it.each([
    ["bankAccountId", { bankAccountId: BANK_NEW }],
    ["donorId", { donorId: "11111111-1111-4111-8111-111111111111" }],
    ["categoryId", { categoryId: "22222222-2222-4222-8222-222222222222" }],
    ["checkNumber", { checkNumber: "8249" }],
    ["memo", { memo: "x" }],
    ["txnDate", { txnDate: "2026-09-12" }],
    ["paymentMethod", { paymentMethod: "cash" }],
  ])("a paid-reimbursement-shaped approved row refuses { %s } with 403 and never parses the body", async (_n, body) => {
    mockDbState.existing = { ...APPROVED_EXPENSE };
    mockDbState.bankRows = [{ id: BANK_NEW, entityId: "entity-club", isActive: true }];
    const json = vi.fn(async () => body);
    const res = await PATCH(
      { json, url: BASE_URL } as unknown as NextRequest,
      makeParams("txn-paid-reimbursement"),
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe(
      "Approved transactions cannot be edited. Record a refund entry to correct one.",
    );
    expect(json).not.toHaveBeenCalled();
    expect(mockDbState.updates).toHaveLength(0);
    expect(mockDbState.inserts).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Itemized sweep locks (B-172 Increment 2a, ruling A6)
// ---------------------------------------------------------------------------

describe("PATCH .../[id] — itemized sweep locks", () => {
  const COPY_TXN = {
    id: "txn-copy",
    entityId: "entity-foundation",
    fundId: "fund-charitable",
    flow: "income",
    transferGroupId: null,
    approvedAt: null,
    status: "posted",
    reconciledSessionId: null,
    receiptStorageKey: null,
    donorId: null,
    budgetLineId: null,
    sweptFromTxnId: "txn-source",
    sweepLegTxnId: "txn-leg",
  };
  const LEG_TXN = {
    ...ORDINARY_TXN,
    id: "txn-leg",
    transferGroupId: "group-9",
    status: "pending",
    sweptFromTxnId: null,
    sweepLegTxnId: null,
  };
  const SOURCE_TXN = {
    ...ORDINARY_TXN,
    id: "txn-source",
    flow: "income",
    sweptFromTxnId: null,
    sweepLegTxnId: null,
  };

  it("a copy accepts a donor-only edit (200)", async () => {
    mockDbState.existing = { ...COPY_TXN };
    mockDbState.donorRows = [{ id: "donor-1" }];
    const res = await PATCH(makeRequest({ donorId: "donor-1" }, BASE_URL), makeParams("txn-copy"));
    expect(res.status).toBe(200);
    expect(mockDbState.updates.some((u) => u.set.donorId === "donor-1")).toBe(true);
  });

  it("a copy accepts a memo edit (200)", async () => {
    mockDbState.existing = { ...COPY_TXN };
    const res = await PATCH(makeRequest({ memo: "a note" }, BASE_URL), makeParams("txn-copy"));
    expect(res.status).toBe(200);
  });

  it.each(["amountCents", "txnDate", "categoryId", "party", "flow", "bankAccountId"])(
    "a copy refuses %s with 403 and the swept_copy code",
    async (key) => {
      mockDbState.existing = { ...COPY_TXN };
      const res = await PATCH(makeRequest({ [key]: "x" }, BASE_URL), makeParams("txn-copy"));
      const data = await res.json();
      expect(res.status).toBe(403);
      expect(data.code).toBe("swept_copy");
      expect(mockDbState.updates).toHaveLength(0);
    },
  );

  it("a copy edit mixing donorId with a frozen field is refused whole", async () => {
    mockDbState.existing = { ...COPY_TXN };
    const res = await PATCH(
      makeRequest({ donorId: "donor-1", amountCents: 5 }, BASE_URL),
      makeParams("txn-copy"),
    );
    expect(res.status).toBe(403);
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("the leg is refused outright, ?both=true included, with the sweep_batch code", async () => {
    mockDbState.existing = { ...LEG_TXN };
    sweepState.role = { isLeg: true, hasLiveCopy: false, hasAnyCopy: false };
    const res = await PATCH(
      makeRequest({ memo: "x" }, `${BASE_URL}?both=true`),
      makeParams("txn-leg"),
    );
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.code).toBe("sweep_batch");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it.each([
    ["posted", { status: "posted", approvedAt: null }, /Void it/, /before it is approved/],
    ["pending", { status: "pending", approvedAt: null }, /before approvals were retired/, /void it before/i],
    ["approved", { status: "posted", approvedAt: new Date("2026-10-20T00:00:00Z") }, /correcting entry/, /void it/i],
  ])("the leg's refusal follows the batch's state (%s), never telling an approved batch to be voided", async (_state, over, yes, no) => {
    mockDbState.existing = { ...LEG_TXN, ...over };
    sweepState.role = { isLeg: true, hasLiveCopy: false, hasAnyCopy: false };
    const res = await PATCH(makeRequest({ memo: "x" }, BASE_URL), makeParams("txn-leg"));
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.code).toBe("sweep_batch");
    expect(data.error).toMatch(yes);
    expect(data.error).not.toMatch(no);
  });

  it("a source claimed by a live copy refuses even a donor-only edit", async () => {
    mockDbState.existing = { ...SOURCE_TXN };
    sweepState.role = { isLeg: false, hasLiveCopy: true, hasAnyCopy: true };
    const res = await PATCH(makeRequest({ donorId: "donor-1" }, BASE_URL), makeParams("txn-source"));
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.code).toBe("swept_source");
    expect(mockDbState.updates).toHaveLength(0);
  });

  it("a source whose only copies were rejected is editable again", async () => {
    mockDbState.existing = { ...SOURCE_TXN };
    sweepState.role = { isLeg: false, hasLiveCopy: false, hasAnyCopy: true };
    const res = await PATCH(makeRequest({ memo: "x" }, BASE_URL), makeParams("txn-source"));
    expect(res.status).toBe(200);
  });

  it("the sweep guard answers before the approved message", async () => {
    mockDbState.existing = { ...LEG_TXN, approvedAt: new Date() };
    sweepState.role = { isLeg: true, hasLiveCopy: false, hasAnyCopy: false };
    const res = await PATCH(makeRequest({ memo: "x" }, BASE_URL), makeParams("txn-leg"));
    const data = await res.json();
    expect(res.status).toBe(403);
    expect(data.code).toBe("sweep_batch");
    expect(data.error).not.toMatch(/Approved transactions cannot be edited/);
  });

  it("a row with no sweep relation behaves exactly as before", async () => {
    mockDbState.existing = { ...ORDINARY_TXN };
    const res = await PATCH(makeRequest({ memo: "x" }, BASE_URL), makeParams("txn-ordinary"));
    expect(res.status).toBe(200);
  });
});
