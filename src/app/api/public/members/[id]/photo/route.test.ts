import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { state } = vi.hoisted(() => ({ state: { board: ["m1"], picture: null as string | null } }));
vi.mock("@/lib/db", () => ({
  db: { query: { members: { findFirst: vi.fn(async () => ({ profilePicture: state.picture })) } } },
}));
vi.mock("@/lib/board-positions", () => ({
  getBoardMemberships: vi.fn(async () => state.board.map((memberId) => ({ memberId }))),
}));

import { GET } from "./route";

const get = (id: string) => GET({} as NextRequest, { params: Promise.resolve({ id }) });
const uri = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString("base64")}`;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(12)]);

beforeEach(() => {
  state.picture = uri("image/jpeg", JPEG);
});

describe("GET /api/public/members/[id]/photo", () => {
  it("serves a board member's picture", async () => {
    const res = await get("m1");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });

  it("404s for a member who is not on the board", async () => {
    expect((await get("m2")).status).toBe(404);
  });

  it("404s for a stored SVG, even for a board member", async () => {
    state.picture = uri("image/svg+xml", Buffer.from("<svg><script>alert(1)</script></svg>"));
    expect((await get("m1")).status).toBe(404);
  });
});
