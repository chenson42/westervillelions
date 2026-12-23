import { describe, it, expect, vi, beforeEach } from "vitest";
import { existsSync, readFileSync } from "fs";

const { held } = vi.hoisted(() => ({ held: new Set<string>() }));
vi.mock("@/lib/permissions-server", () => ({
  hasFeature: vi.fn(async (_id: string, feature: string) => held.has(feature)),
}));

import { canViewMemberData } from "./member-access";

beforeEach(() => held.clear());

describe("canViewMemberData", () => {
  it("refuses no user, and a user without members.view", async () => {
    expect(await canViewMemberData(null)).toBe(false);
    expect(await canViewMemberData({ id: "u", memberId: "m" })).toBe(false);
  });

  it("refuses an unlinked account that holds only the default role's key", async () => {
    held.add("members.view");
    expect(await canViewMemberData({ id: "u" })).toBe(false);
  });

  it("allows a linked member, and an unlinked administrator", async () => {
    held.add("members.view");
    expect(await canViewMemberData({ id: "u", memberId: "m" })).toBe(true);
    held.add("members.edit");
    expect(await canViewMemberData({ id: "u" })).toBe(true);
  });

  it.each([
    "src/app/members/page.tsx",
    "src/app/members/groups/page.tsx",
    "src/app/members/groups/[id]/page.tsx",
    "src/app/members/events/page.tsx",
    "src/app/members/events/past/page.tsx",
    "src/app/api/events/[id]/ics/route.ts",
  ])("%s uses it", (file) => {
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("await canViewMemberData(session.user)");
  });
});
