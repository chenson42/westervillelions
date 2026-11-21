/**
 * notifyBoardOfLargePayment(): the one board-notice path (DECISION-130).
 * Hermetic: the database lookups and sendEmail are mocked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const { m } = vi.hoisted(() => ({
  m: {
    selects: 0,
    funds: [] as Record<string, unknown>[],
    recorder: [{ name: "Pat Treasurer" }] as Record<string, unknown>[],
    lookupError: null as Error | null,
    sent: [] as Record<string, unknown>[],
    sendResult: { success: true, emailQueueId: "q1" } as { success: boolean; error?: string; emailQueueId: string },
    sendError: null as Error | null,
  },
}));

vi.mock("@/lib/db", async () => {
  const { getTableName } = await import("drizzle-orm");
  const select = () => {
    let table = "";
    const chain: Record<string, unknown> = {
      from: (t: unknown) => {
        table = getTableName(t as never);
        return chain;
      },
      innerJoin: () => chain,
      where: () => chain,
      limit: () => chain,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        m.selects += 1;
        if (m.lookupError) return Promise.reject(m.lookupError).then(res, rej);
        return Promise.resolve(table === "users" ? m.recorder : m.funds).then(res, rej);
      },
    };
    return chain;
  };
  return { db: { select } };
});
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async (args: Record<string, unknown>) => {
    if (m.sendError) throw m.sendError;
    m.sent.push(args);
    return m.sendResult;
  }),
}));

import { notifyBoardOfLargePayment, type LargePaymentNoticeInput } from "./ledger-large-payment-notice";
import { BOARD_EMAIL } from "./club-contacts";

const SRC = "00000000-0000-4000-8000-000000000001";
const DEST = "00000000-0000-4000-8000-000000000002";
const ctx = { thresholdCents: 25000, recordedByUserId: "u1" };

const expense = (over: Partial<Extract<LargePaymentNoticeInput, { kind: "expense" }>> = {}): LargePaymentNoticeInput => ({
  kind: "expense",
  fundId: SRC,
  amountCents: 25001,
  txnDate: "2026-11-20",
  party: "Acme Hall",
  memo: "Rent",
  ...over,
});

beforeEach(() => {
  m.selects = 0;
  m.funds = [
    { id: SRC, name: "Administrative Fund", slug: "administrative", entitySlug: "club" },
    { id: DEST, name: "Reserve Fund", slug: "reserve", entitySlug: "club" },
  ];
  m.recorder = [{ name: "Pat Treasurer" }];
  m.lookupError = null;
  m.sent = [];
  m.sendResult = { success: true, emailQueueId: "q1" };
  m.sendError = null;
  process.env.NEXTAUTH_URL = "https://example.com";
  delete process.env.RESEND_FROM_EMAIL;
});
afterEach(() => vi.restoreAllMocks());

describe("threshold", () => {
  it("not_needed at the threshold makes no database read and no send", async () => {
    expect(await notifyBoardOfLargePayment(expense({ amountCents: 25000 }), ctx)).toBe("not_needed");
    expect(m.selects).toBe(0);
    expect(m.sent).toEqual([]);
  });
  it("threshold + 1 notifies; threshold 0 notifies on one cent", async () => {
    expect(await notifyBoardOfLargePayment(expense({ amountCents: 25001 }), ctx)).toBe("queued");
    expect(await notifyBoardOfLargePayment(expense({ amountCents: 1 }), { ...ctx, thresholdCents: 0 })).toBe("queued");
    expect(m.sent).toHaveLength(2);
  });
});

describe("the send", () => {
  it("sends exactly once to BOARD_EMAIL with the exact subject and no cc, bcc or replyTo", async () => {
    expect(await notifyBoardOfLargePayment(expense({ amountCents: 227500 }), ctx)).toBe("queued");
    expect(m.sent).toHaveLength(1);
    const msg = m.sent[0];
    expect(msg.to).toBe(BOARD_EMAIL);
    expect(msg.from).toBe("noreply@westervillelions.org");
    expect(msg.subject).toBe("Large payment recorded - $2,275.00");
    for (const k of ["cc", "bcc", "replyTo"]) expect(msg).not.toHaveProperty(k);
    expect(String(msg.html)).toContain("https://example.com/admin/ledger/administrative?entity=club");
  });

  it("a Transfer sends exactly one message naming both funds", async () => {
    const r = await notifyBoardOfLargePayment(
      { kind: "transfer", sourceFundId: SRC, destFundId: DEST, amountCents: 50000, txnDate: "2026-11-20", memo: null },
      ctx,
    );
    expect(r).toBe("queued");
    expect(m.sent).toHaveLength(1);
    expect(String(m.sent[0].html)).toContain("Administrative Fund");
    expect(String(m.sent[0].html)).toContain("Reserve Fund");
  });

  it("a sweep_batch body has count, total, date and funds and none of a rogue party or memo", async () => {
    const input = {
      kind: "sweep_batch",
      sourceFundId: SRC,
      destFundId: DEST,
      totalCents: 123456,
      count: 4,
      sweepDate: "2026-11-20",
      party: "Test Donor",
      memo: "Secret",
    } as unknown as LargePaymentNoticeInput;
    expect(await notifyBoardOfLargePayment(input, ctx)).toBe("queued");
    const html = String(m.sent[0].html);
    expect(html).toContain("4 gifts");
    expect(html).toContain("$1,234.56");
    expect(html).toContain("2026-11-20");
    expect(html).not.toContain("Test Donor");
    expect(html).not.toContain("Secret");
  });

  it("escapes a <script> payee, memo, fund name and recorder name", async () => {
    m.funds = [{ id: SRC, name: "<script>f</script>", slug: "administrative", entitySlug: "club" }];
    m.recorder = [{ name: "<script>r</script>" }];
    await notifyBoardOfLargePayment(expense({ party: "<script>p</script>", memo: "<script>m</script>" }), ctx);
    const html = String(m.sent[0].html);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("a blank or email-shaped recorder name renders the fixed phrase", async () => {
    for (const name of ["", "pat@example.com"]) {
      m.sent = [];
      m.recorder = [{ name }];
      await notifyBoardOfLargePayment(expense(), ctx);
      expect(String(m.sent[0].html)).toContain("a Ledger user");
      expect(String(m.sent[0].html)).not.toContain("pat@example.com");
    }
  });

  it("free text cannot reach the subject", async () => {
    await notifyBoardOfLargePayment(expense({ party: "A\r\nBcc: x@example.com", memo: "M\nSubject: y" }), ctx);
    expect(m.sent[0].subject).toBe("Large payment recorded - $250.01");
  });
});

describe("failure is isolated and visible", () => {
  it("sendEmail success:false returns failed and logs", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.sendResult = { success: false, error: "api rejected", emailQueueId: "q1" };
    expect(await notifyBoardOfLargePayment(expense(), ctx)).toBe("failed");
    expect(spy.mock.calls[0][0]).toMatch(/^\[Ledger email\]/);
  });
  it("a throw from sendEmail returns failed, logs and never rethrows", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.sendError = new Error("queue down");
    await expect(notifyBoardOfLargePayment(expense(), ctx)).resolves.toBe("failed");
    expect(spy.mock.calls[0][0]).toMatch(/^\[Ledger email\]/);
  });
  it("a throw from the lookup returns failed, logs and sends nothing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.lookupError = new Error("db down");
    await expect(notifyBoardOfLargePayment(expense(), ctx)).resolves.toBe("failed");
    expect(spy.mock.calls[0][0]).toMatch(/^\[Ledger email\]/);
    expect(m.sent).toEqual([]);
  });
  it("an unknown fund returns failed rather than sending guessed names", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.funds = [];
    expect(await notifyBoardOfLargePayment(expense(), ctx)).toBe("failed");
    expect(m.sent).toEqual([]);
  });
});

describe("source scan", () => {
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const src = strip(readFileSync(join(__dirname, "ledger-large-payment-notice.ts"), "utf8"));
  it("addresses BOARD_EMAIL only and is not a bulk or durable-claim send", () => {
    expect(src).toContain("BOARD_EMAIL");
    expect(src).not.toMatch(/@westervillelions\.org|@example/);
    expect(src).not.toContain("sendBulkMemberEmail");
    expect(src).not.toContain("sendEmailForDurableClaim");
    expect(src).toContain("console.error");
  });
  it("writes nothing (no insert, update or delete)", () => {
    expect(src).not.toMatch(/\.(insert|update|delete)\(/);
  });
  it("does not write the threshold comparison itself", () => {
    expect(src).not.toMatch(/>\s*ctx\.thresholdCents/);
  });
});
