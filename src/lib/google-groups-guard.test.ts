/**
 * Google Group syncs are deny-by-default outside production.
 * docs/work-log/2026-12-10-google-group-sync-production-guard.md
 *
 * googleapis is mocked so any attempt to build a client or an OAuth client is
 * observable; @/lib/db records sync-log inserts and group updates.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { calls } = vi.hoisted(() => ({
  calls: {
    admin: 0,
    oauth: 0,
    logRows: [] as Record<string, unknown>[],
    groupUpdates: 0,
  },
}));

vi.mock("googleapis", () => {
  class OAuth2 {
    constructor() {
      calls.oauth++;
    }
    setCredentials() {}
  }
  return {
    google: {
      auth: { OAuth2 },
      admin: () => {
        calls.admin++;
        // Every API method rejects, so a production run ends in the catch path
        // without needing a full fake of the Directory API.
        const reject = () => Promise.reject(new Error("fake directory api"));
        return {
          groups: { get: reject, insert: reject, update: reject },
          members: { list: reject, insert: reject, delete: reject },
        };
      },
    },
  };
});

vi.mock("@/lib/db", () => ({
  db: {
    query: {
      groups: {
        findFirst: vi.fn(() =>
          Promise.resolve({ id: "g-1", name: "Board", emailPrefix: "board" })
        ),
      },
    },
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        calls.logRows.push(v);
        return Promise.resolve();
      },
    }),
    update: () => ({
      set: () => ({
        where: () => {
          calls.groupUpdates++;
          return Promise.resolve();
        },
      }),
    }),
    select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
  },
}));

import {
  SYNC_SKIPPED_NON_PRODUCTION,
  googleGroupWritesAllowed,
  syncClubMembersList,
  syncGoogleGroup,
} from "./google-groups";

beforeEach(() => {
  calls.admin = 0;
  calls.oauth = 0;
  calls.logRows = [];
  calls.groupUpdates = 0;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("googleGroupWritesAllowed", () => {
  it("is true only for NODE_ENV=production", () => {
    expect(googleGroupWritesAllowed({ NODE_ENV: "production" })).toBe(true);
    expect(googleGroupWritesAllowed({ NODE_ENV: "development" })).toBe(false);
    expect(googleGroupWritesAllowed({ NODE_ENV: "test" })).toBe(false);
    expect(googleGroupWritesAllowed({})).toBe(false);
  });
});

describe.each(["development", "test"])("NODE_ENV=%s", (nodeEnv) => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", nodeEnv);
  });

  it("syncClubMembersList never contacts Google, logs a skipped row, returns success", async () => {
    const result = await syncClubMembersList({ triggeredByUserId: "u-1", triggerSource: "member_added" });
    expect(result).toEqual({ success: true, skipped: true, added: [], removed: [], failed: [] });
    expect(calls.admin).toBe(0);
    expect(calls.oauth).toBe(0);
    expect(calls.logRows).toHaveLength(1);
    expect(calls.logRows[0]).toMatchObject({
      groupEmail: "club@westervillelions.org",
      triggerSource: "member_added",
      success: true,
      error: SYNC_SKIPPED_NON_PRODUCTION,
    });
  });

  it("syncGoogleGroup never contacts Google and does not stamp the group as synced", async () => {
    const result = await syncGoogleGroup("g-1", { triggerSource: "manual" });
    expect(result.skipped).toBe(true);
    expect(result.success).toBe(true);
    expect(calls.admin).toBe(0);
    expect(calls.oauth).toBe(0);
    expect(calls.groupUpdates).toBe(0);
    expect(calls.logRows[0]).toMatchObject({
      groupEmail: "board@westervillelions.org",
      error: SYNC_SKIPPED_NON_PRODUCTION,
    });
  });
});

describe("NODE_ENV=production", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
  });

  it("syncClubMembersList does call Google", async () => {
    const result = await syncClubMembersList();
    expect(calls.admin).toBe(1);
    expect(result.skipped).toBeUndefined();
    expect(calls.logRows[0]?.error).not.toBe(SYNC_SKIPPED_NON_PRODUCTION);
  });

  it("syncGoogleGroup does call Google", async () => {
    const result = await syncGoogleGroup("g-1");
    expect(calls.admin).toBe(1);
    expect(result.skipped).toBeUndefined();
  });
});
