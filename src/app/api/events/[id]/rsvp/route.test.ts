import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { state, write } = vi.hoisted(() => ({ state: { existing: null as unknown }, write: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/db", () => ({
  db: {
    query: {
      events: { findFirst: vi.fn(async () => ({ id: "e1" })) },
      eventRsvps: { findFirst: vi.fn(async () => state.existing) },
    },
    insert: () => ({ values: async (v: unknown) => write(v) }),
    update: () => ({ set: (v: unknown) => ({ where: async () => write(v) }) }),
    delete: () => ({ where: async () => write("delete") }),
  },
}));

import { DELETE, POST } from "./route";

const params = { params: Promise.resolve({ id: "e1" }) };
const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;
const guest = { status: "attending", name: "Pat", email: "pat@example.com" };

beforeEach(() => {
  write.mockClear();
  state.existing = null;
});

describe("anonymous RSVP", () => {
  it.each([-5, 21, 1.5, "3", null])("refuses guestCount %s", async (guestCount) => {
    expect((await POST(req({ ...guest, guestCount }), params)).status).toBe(400);
    expect(write).not.toHaveBeenCalled();
  });

  it("refuses an email or name that is not short text", async () => {
    expect((await POST(req({ ...guest, email: { a: 1 } }), params)).status).toBe(400);
    expect((await POST(req({ ...guest, name: "x".repeat(300) }), params)).status).toBe(400);
  });

  it("never returns the stored row", async () => {
    const created = await POST(req({ ...guest, guestCount: 2 }), params);
    expect([created.status, await created.json()]).toEqual([201, { status: "attending" }]);
    state.existing = { id: "r1", extraAnswer: "private", userId: null };
    const updated = await POST(req(guest), params);
    expect([updated.status, await updated.json()]).toEqual([200, { status: "attending" }]);
  });

  it("cannot delete anyone's RSVP", async () => {
    expect((await DELETE(req({ email: "pat@example.com" }), params)).status).toBe(401);
    expect(write).not.toHaveBeenCalled();
  });
});
