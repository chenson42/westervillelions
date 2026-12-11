/**
 * PATCH /api/admin/membership-applications/[id]
 * docs/work-log/2026-12-10-membership-application-approval.md
 *
 * Hermetic: @/lib/db is a fake whose transaction records every write in order.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("@/lib/google-groups", () => ({
  syncClubMembersList: vi.fn(() => Promise.resolve({ success: true })),
}));
vi.mock("@/lib/members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/members")>()),
  provisionUserForMember: vi.fn(() => Promise.resolve({ userId: "u-new", wasExisting: false })),
}));

const { state } = vi.hoisted(() => ({
  state: {
    application: null as Record<string, unknown> | null,
    conflict: false,
    lockedFor: [] as string[],
    writes: [] as { op: "update" | "insert"; values: Record<string, unknown> }[],
    insertThrows: false,
  },
}));

vi.mock("@/lib/db", () => {
  const tx = {
    select: () => ({
      from: () => ({
        where: () => {
          // The application lookup ends in .for("update"); the conflict
          // lookup ends in .limit(1).
          return {
            for: (mode: string) => {
              state.lockedFor.push(mode);
              return Promise.resolve(state.application ? [state.application] : []);
            },
            limit: () => Promise.resolve(state.conflict ? [{ id: "m-old" }] : []),
          };
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          state.writes.push({ op: "update", values });
          return Promise.resolve();
        },
      }),
    }),
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        returning: () => {
          if (state.insertThrows) return Promise.reject(new Error("insert failed"));
          state.writes.push({ op: "insert", values });
          return Promise.resolve([{ id: "m-new" }]);
        },
      }),
    }),
  };
  return {
    db: {
      transaction: async (fn: (t: typeof tx) => Promise<unknown>) => {
        const snapshot = state.writes.length;
        try {
          return await fn(tx);
        } catch (e) {
          state.writes.length = snapshot; // rollback
          throw e;
        }
      },
    },
  };
});

import { PATCH } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { after } from "next/server";
import { provisionUserForMember } from "@/lib/members";

function call(body: unknown) {
  return PATCH({ json: async () => body } as unknown as NextRequest, {
    params: Promise.resolve({ id: "app-1" }),
  });
}

const PENDING = {
  id: "app-1",
  status: "pending",
  firstName: "Pat",
  lastName: "Example",
  email: "Pat@Example.com ",
  phone: null,
  address: "1 Main St",
  city: "Westerville",
  state: "OH",
  zip: "43081",
  dateOfBirth: "1980-01-02",
  gender: "Prefer not to say",
  spouseName: "Sam Example",
};

beforeEach(() => {
  vi.mocked(auth).mockResolvedValue({ user: { id: "admin-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
  vi.mocked(after).mockClear();
  vi.mocked(provisionUserForMember).mockClear();
  state.application = { ...PENDING };
  state.conflict = false;
  state.lockedFor = [];
  state.writes = [];
  state.insertThrows = false;
});

describe("guards", () => {
  it("401 without a session, 403 without membership.manage", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await call({ action: "approve" })).status).toBe(401);
    vi.mocked(hasFeature).mockResolvedValueOnce(false);
    expect((await call({ action: "approve" })).status).toBe(403);
  });

  it("400 on an unknown action", async () => {
    expect((await call({ action: "delete" })).status).toBe(400);
  });

  it("locks the application row before deciding", async () => {
    await call({ action: "reject" });
    expect(state.lockedFor).toEqual(["update"]);
  });

  it.each(["approved", "rejected"])(
    "409 already_decided for a %s application, and writes nothing",
    async (status) => {
      state.application = { ...PENDING, status };
      const res = await call({ action: "approve_prospective" });
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe("already_decided");
      expect(state.writes).toEqual([]);
      expect(after).not.toHaveBeenCalled();
    }
  );

  it("409 on an email conflict, and writes nothing", async () => {
    state.conflict = true;
    expect((await call({ action: "approve" })).status).toBe(409);
    expect(state.writes).toEqual([]);
  });
});

describe("approve as prospective", () => {
  it("stores approved, creates a prospective member with every copied field, syncs via after()", async () => {
    const res = await call({ action: "approve_prospective" });
    expect(res.status).toBe(200);
    expect(state.writes.map((w) => w.op)).toEqual(["update", "insert"]);
    expect(state.writes[0].values).toMatchObject({ status: "approved", reviewedBy: "admin-1" });
    expect(state.writes[1].values).toMatchObject({
      membershipStatus: "prospective",
      isActive: false,
      joinDate: null,
      dateOfBirth: "1980-01-02",
      gender: "Prefer not to say",
      spouseName: "Sam Example",
    });
    expect(provisionUserForMember).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });
});

describe("approve as member", () => {
  it("creates an active member, provisions the login, syncs via after()", async () => {
    const res = await call({ action: "approve" });
    expect(res.status).toBe(200);
    expect(state.writes[1].values).toMatchObject({ membershipStatus: "active", isActive: true });
    expect(provisionUserForMember).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: "m-new" })
    );
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("a failed member insert rolls the approval back (no approved application without a member)", async () => {
    state.insertThrows = true;
    await expect(call({ action: "approve" })).rejects.toThrow("insert failed");
    expect(state.writes).toEqual([]);
    expect(provisionUserForMember).not.toHaveBeenCalled();
  });
});

describe("reject", () => {
  it("stores rejected with the notes, creates no member, no sync", async () => {
    const res = await call({ action: "reject", adminNotes: "Moved away" });
    expect(res.status).toBe(200);
    expect(state.writes).toEqual([
      { op: "update", values: expect.objectContaining({ status: "rejected", adminNotes: "Moved away" }) },
    ]);
    expect(after).not.toHaveBeenCalled();
  });
});
