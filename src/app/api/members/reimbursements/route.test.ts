/**
 * Unit tests for POST /api/members/reimbursements submit notification
 * (DECISION-106; B-48 submit half). Hermetic; example addresses only.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  dupes: [] as unknown[],
  present: null as Set<string> | null, // null = every key exists
}));

vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => h.dupes }) }) }),
    transaction: vi.fn(),
  },
}));
vi.mock("@/lib/ledger-reimbursement-receipts", () => ({
  createReimbursementWithReceipts: vi.fn(),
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
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/ledger-queries", () => ({
  listReimbursementsForMember: vi.fn(),
  getEmailsForFeature: vi.fn(),
  getReimbursementWithMember: vi.fn(),
}));
vi.mock("@/lib/email", () => ({ sendBulkMemberEmail: vi.fn(), sendEmail: vi.fn() }));
vi.mock("@/lib/board-positions", () => ({ resolveTreasurer: vi.fn() }));
vi.mock("@/lib/email-compose", () => ({
  escapeHtml: (s: string) => s.replace(/</g, "&lt;").replace(/>/g, "&gt;"),
  getFromEmail: () => "Club <noreply@example.com>",
  getAppUrl: () => "https://app.example.com",
}));

import { GET, POST } from "./route";
import { createReimbursementWithReceipts } from "@/lib/ledger-reimbursement-receipts";
import { listReimbursementsForMember } from "@/lib/ledger-queries";
import { auth } from "@/lib/auth";
import { FEATURES } from "@/lib/permissions";
import { getEmailsForFeature, getReimbursementWithMember } from "@/lib/ledger-queries";
import { sendBulkMemberEmail, sendEmail } from "@/lib/email";
import { resolveTreasurer } from "@/lib/board-positions";
import { BOARD_EMAIL } from "@/lib/club-contacts";

const treasurerOk = {
  ok: true as const,
  memberId: "m-t",
  firstName: "T",
  lastName: "R",
  email: "treasurer@example.com",
};

const KEY1 = "receipts/11111111-1111-1111-1111-111111111111/r.pdf";
const KEY2 = "receipts/22222222-2222-2222-2222-222222222222/s.png";
const KEY3 = "receipts/33333333-3333-3333-3333-333333333333/t.jpg";

function req(over: Record<string, unknown> = {}): NextRequest {
  return {
    json: async () => ({
      amountCents: 4500,
      description: "Supplies",
      receiptStorageKeys: [KEY1],
      ...over,
    }),
  } as unknown as NextRequest;
}

function allLogArgs(spy: ReturnType<typeof vi.spyOn>): string {
  return JSON.stringify(spy.mock.calls);
}

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  h.dupes = [];
  h.present = null;
  vi.mocked(createReimbursementWithReceipts).mockReset();
  vi.mocked(createReimbursementWithReceipts).mockResolvedValue({ id: "r-new" });
  vi.mocked(auth).mockResolvedValue({
    user: { id: "u-sub", memberId: "m-sub", email: "sub@example.com" },
  } as never);
  vi.mocked(getReimbursementWithMember).mockResolvedValue({
    memberFirstName: "Pat",
    memberLastName: "Member",
  } as never);
  vi.mocked(getEmailsForFeature).mockReset();
  vi.mocked(getEmailsForFeature).mockResolvedValue(["treasurer@example.com", "admin@example.com", "sub@example.com"]);
  vi.mocked(resolveTreasurer).mockReset();
  vi.mocked(resolveTreasurer).mockResolvedValue(treasurerOk);
  vi.mocked(sendBulkMemberEmail).mockReset();
  vi.mocked(sendBulkMemberEmail).mockResolvedValue({
    results: [{ to: "treasurer@example.com", success: true }],
  } as never);
  vi.mocked(sendEmail).mockReset();
  vi.mocked(sendEmail).mockResolvedValue({ success: true } as never);
  vi.restoreAllMocks();
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("auth", () => {
  it("401 without a session", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await POST(req())).status).toBe(401);
  });
  it("403 without a memberId", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "u" } } as never);
    expect((await POST(req())).status).toBe(403);
  });
});

describe("happy path", () => {
  it("201, one bulk send to the treasurer, escaped body, no 'board review'", async () => {
    const res = await POST(req({ description: "<script>alert(1)</script>" }));
    expect(res.status).toBe(201);
    expect(sendBulkMemberEmail).toHaveBeenCalledTimes(1);
    const arg = vi.mocked(sendBulkMemberEmail).mock.calls[0][0];
    expect(arg.recipients.map((r) => r.to)).toEqual(["treasurer@example.com"]);
    const html = arg.recipients[0].html;
    expect(html).toContain("Pat Member");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("$45.00");
    expect(html).toContain("https://app.example.com/admin/ledger/reimbursements");
    expect(html).not.toContain("board review");
    expect(arg.subject).toContain("$45.00");
    expect(getEmailsForFeature).toHaveBeenCalledWith(FEATURES.LEDGER_RECORD);
    expect(getEmailsForFeature).not.toHaveBeenCalledWith(FEATURES.LEDGER_APPROVE);
  });
});

describe("fallback recipients", () => {
  const cases: [string, () => void][] = [
    ["resolver none", () => vi.mocked(resolveTreasurer).mockResolvedValue({ ok: false, reason: "none" })],
    ["resolver multiple", () => vi.mocked(resolveTreasurer).mockResolvedValue({ ok: false, reason: "multiple" })],
    [
      "resolver no_board_group",
      () => vi.mocked(resolveTreasurer).mockResolvedValue({ ok: false, reason: "no_board_group" }),
    ],
    [
      "treasurer is the submitter",
      () => vi.mocked(resolveTreasurer).mockResolvedValue({ ...treasurerOk, memberId: "m-sub" }),
    ],
    [
      "treasurer lacks ledger.record",
      () => vi.mocked(resolveTreasurer).mockResolvedValue({ ...treasurerOk, email: "nobody@example.com" }),
    ],
  ];

  it.each(cases)("%s: holders minus the submitter, warns without addresses", async (_n, setup) => {
    setup();
    const res = await POST(req());
    expect(res.status).toBe(201);
    const to = vi.mocked(sendBulkMemberEmail).mock.calls[0][0].recipients.map((r) => r.to);
    expect(to).toEqual(["treasurer@example.com", "admin@example.com"]);
    const logged = allLogArgs(warn);
    expect(logged).toContain("fallback");
    expect(logged).not.toContain("@");
  });
});

describe("failure isolation", () => {
  it("zero recipients: console.error with the id, no send, still 201", async () => {
    vi.mocked(getEmailsForFeature).mockResolvedValue([]);
    const res = await POST(req());
    expect(res.status).toBe(201);
    expect(sendBulkMemberEmail).not.toHaveBeenCalled();
    expect(allLogArgs(error)).toContain("r-new");
    expect(allLogArgs(error)).not.toContain("@");
  });

  it("a throwing send is still 201 and warns", async () => {
    vi.mocked(sendBulkMemberEmail).mockRejectedValue(new Error("boom"));
    const res = await POST(req());
    expect(res.status).toBe(201);
    expect(allLogArgs(warn)).toContain("threw");
  });

  it("a success:false result warns with counts and no address", async () => {
    vi.mocked(sendBulkMemberEmail).mockResolvedValue({
      results: [{ to: "treasurer@example.com", success: false, error: "x" }],
    } as never);
    const res = await POST(req());
    expect(res.status).toBe(201);
    const logged = allLogArgs(warn);
    expect(logged).toContain("send failed");
    expect(logged).toContain('"failed":1');
    expect(logged).not.toContain("@");
  });

  it("a blocked (success:true) result does not warn", async () => {
    vi.mocked(sendBulkMemberEmail).mockResolvedValue({
      results: [{ to: "treasurer@example.com", success: true, blocked: true }],
    } as never);
    await POST(req());
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("board notice (2026-12-03)", () => {
  it("sends one informational message to the BOARD_EMAIL constant, escaped", async () => {
    const res = await POST(req({ description: "<b>x</b>", beneficiaryCause: "<i>c</i>" }));
    expect(res.status).toBe(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const arg = vi.mocked(sendEmail).mock.calls[0][0];
    expect(arg.to).toBe(BOARD_EMAIL);
    expect(arg).not.toHaveProperty("cc");
    expect(arg).not.toHaveProperty("bcc");
    expect(arg.subject).toContain("$45.00");
    expect(arg.html).toContain("Pat Member");
    expect(arg.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(arg.html).toContain("&lt;i&gt;c&lt;/i&gt;");
    expect(arg.html).not.toContain("<b>x");
    expect(arg.html).toContain("no action is needed from the board");
    // The treasurer's action email is unchanged and separate.
    expect(sendBulkMemberEmail).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendBulkMemberEmail).mock.calls[0][0].recipients.map((r) => r.to)).not.toContain(BOARD_EMAIL);
  });

  it("is still sent when the treasurer email throws, and still 201", async () => {
    vi.mocked(sendBulkMemberEmail).mockRejectedValue(new Error("boom"));
    const res = await POST(req());
    expect(res.status).toBe(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("is still sent when there are no treasurer recipients", async () => {
    vi.mocked(getEmailsForFeature).mockResolvedValue([]);
    vi.mocked(resolveTreasurer).mockResolvedValue({ ok: false, reason: "none" });
    await POST(req());
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("falls back to 'A member' when the member row is missing", async () => {
    vi.mocked(getReimbursementWithMember).mockResolvedValue(null as never);
    await POST(req());
    expect(vi.mocked(sendEmail).mock.calls[0][0].html).toContain("A member has submitted");
  });

  it("a throwing or failed board send is still 201 and logs the id without an address", async () => {
    vi.mocked(sendEmail).mockRejectedValue(new Error("boom"));
    expect((await POST(req())).status).toBe(201);
    vi.mocked(sendEmail).mockResolvedValue({ success: false, error: "x" } as never);
    expect((await POST(req())).status).toBe(201);
    const logged = allLogArgs(error);
    expect(logged).toContain("board notice threw");
    expect(logged).toContain("board notice failed");
    expect(logged).toContain("r-new");
    expect(logged).not.toContain("@");
  });
});

describe("multiple receipts (DECISION-132)", () => {
  it("201 with three keys calls createReimbursementWithReceipts once with the keys in order and returns { id, receiptCount: 3 }", async () => {
    const res = await POST(req({ receiptStorageKeys: [KEY1, KEY2, KEY3] }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "r-new", receiptCount: 3 });
    expect(createReimbursementWithReceipts).toHaveBeenCalledTimes(1);
    const [, values, keys] = vi.mocked(createReimbursementWithReceipts).mock.calls[0];
    expect(keys).toEqual([KEY1, KEY2, KEY3]);
    expect(values).toMatchObject({
      submittedByMemberId: "m-sub",
      submittedByUserId: "u-sub",
      amountCents: 4500,
      description: "Supplies",
    });
  });

  it("accepts the legacy single receiptStorageKey as one receipt (stale-tab compat)", async () => {
    const res = await POST(req({ receiptStorageKeys: undefined, receiptStorageKey: KEY2 }));
    expect(res.status).toBe(201);
    expect(vi.mocked(createReimbursementWithReceipts).mock.calls[0][2]).toEqual([KEY2]);
    expect((await res.json()).receiptCount).toBe(1);
  });

  it.each([
    ["no keys", { receiptStorageKeys: [] }],
    ["21 keys", { receiptStorageKeys: Array.from({ length: 21 }, (_, i) => `receipts/${String(i).padStart(8, "0")}-1111-1111-1111-111111111111/r.pdf`) }],
    ["a duplicate", { receiptStorageKeys: [KEY1, KEY1] }],
    ["a bad key shape", { receiptStorageKeys: [KEY1, "../../x"] }],
    ["neither field", { receiptStorageKeys: undefined }],
  ])("400 for %s and writes nothing", async (_n, over) => {
    const res = await POST(req(over));
    expect(res.status).toBe(400);
    expect(createReimbursementWithReceipts).not.toHaveBeenCalled();
    expect(sendBulkMemberEmail).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("400 when existingKeys omits one key, and writes nothing", async () => {
    h.present = new Set([KEY1]);
    const res = await POST(req({ receiptStorageKeys: [KEY1, KEY2] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(
      "One of your receipts did not finish uploading. Remove it and attach the file again.",
    );
    expect(createReimbursementWithReceipts).not.toHaveBeenCalled();
  });

  it("treasurer email and board notice both say 'Receipts: 3 attached', with no attachment and no file link", async () => {
    await POST(req({ receiptStorageKeys: [KEY1, KEY2, KEY3] }));
    const bulk = vi.mocked(sendBulkMemberEmail).mock.calls[0][0];
    const board = vi.mocked(sendEmail).mock.calls[0][0];
    for (const html of [bulk.recipients[0].html, board.html]) {
      expect(html).toContain("Receipts:</strong> 3 attached");
      expect(html).not.toContain("/receipt");
      expect(html).not.toContain("receipts/");
    }
    expect(bulk).not.toHaveProperty("attachments");
    expect(board).not.toHaveProperty("attachments");
  });

  it("201 is unaffected when both emails throw", async () => {
    vi.mocked(sendBulkMemberEmail).mockRejectedValue(new Error("boom"));
    vi.mocked(sendEmail).mockRejectedValue(new Error("boom"));
    expect((await POST(req({ receiptStorageKeys: [KEY1, KEY2] }))).status).toBe(201);
  });

  it("409 duplicate guard unchanged and writes nothing", async () => {
    h.dupes = [{ id: "r-old" }];
    const res = await POST(req());
    expect(res.status).toBe(409);
    expect(createReimbursementWithReceipts).not.toHaveBeenCalled();
  });
});

describe("GET list", () => {
  it("returns the receipts and receiptCount it is given for each row, and no storage key", async () => {
    vi.mocked(listReimbursementsForMember).mockResolvedValue([
      {
        id: "r-1",
        description: "Party",
        receipts: [
          { id: "a", displayName: "a.pdf", sortOrder: 0, available: true },
          { id: "b", displayName: "b.pdf", sortOrder: 1, available: true },
        ],
        receiptCount: 2,
      },
    ] as never);
    const res = await GET({} as NextRequest);
    const body = await res.json();
    expect(body.reimbursements[0].receiptCount).toBe(2);
    expect(body.reimbursements[0].receipts).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain("receiptStorageKey");
    expect(JSON.stringify(body)).not.toContain("receipts/");
  });
});
