import { describe, expect, it, vi } from "vitest";
import {
  CREATE_CODE_KIND,
  DRIFT_MESSAGE,
  NOT_RECORDED_MESSAGE,
  UNCONFIRMED_MESSAGE,
  UNKNOWN_OUTCOME_MESSAGE,
  canSubmitSweep,
  createSweepPostController,
  describeSweepConfirm,
  formatSweepMoney,
  describeFoundationReceipt,
  interpretCreateFailure,
  interpretVerification,
  isFutureSweepDate,
  reviewDrifted,
  reviewSignature,
  selectAllIds,
  sweepTierLine,
  type SweepPostBody,
  type SweepSubmitState,
} from "./sweep-builder-logic";
import {
  formatSweepMoney as carrierFormatSweepMoney,
  SWEEP_BATCH_MAX,
  SWEEP_ERROR_COPY,
  SWEEP_INT4_MAX,
  type SweepErrorCode,
  type SweepPreviewResponse,
  type SweepPreviewRow,
} from "@/lib/ledger-sweep";
import { DEFAULT_FUND_LABELS } from "@/lib/ledger-fund-labels";

const LABELS = { ...DEFAULT_FUND_LABELS, activity: "Community Fund" };
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function row(over: Partial<SweepPreviewRow> = {}): SweepPreviewRow {
  return {
    sourceId: A,
    giftDate: "2026-09-01",
    amountCents: 5000,
    party: "Example Donor",
    categoryName: "Donations",
    foundationCategoryId: "cat-1",
    foundationCategoryName: "Foundation donations",
    foundationReceipt: "may_be_needed",
    receiptSentOn: null,
    flags: [],
    refusal: null,
    ...over,
  };
}

function preview(over: Partial<SweepPreviewResponse> = {}): SweepPreviewResponse {
  return {
    rows: [row()],
    totalCents: 5000,
    count: 1,
    tier: "record",
    willNotifyBoard: false,
    thresholdCents: 10000,
    fiscalYears: [2026],
    sentStatementMonths: [],
    warnings: [],
    fundBalance: { beforeCents: 100000, afterCents: 95000 },
    canPost: true,
    ...over,
  };
}

describe("sweepTierLine (B2)", () => {
  it("is null for count 0", () => {
    expect(sweepTierLine(preview({ rows: [], count: 0, totalCents: 0, canPost: false }))).toBeNull();
  });

  it("is null for an all-refused preview, even when the server says manage", () => {
    const refused = preview({
      rows: [row({ refusal: "manage_required" })],
      count: 0,
      totalCents: 0,
      tier: "manage",
      canPost: false,
    });
    expect(sweepTierLine(refused)).toBeNull();
  });

  it("says whether the board is emailed, and adds the tier line only for manage", () => {
    const posted = sweepTierLine(preview());
    expect(posted?.statusLine).toContain("The entries post right away. The total is within the notice threshold of $100.00");
    expect(posted?.tierLine).toBeNull();
    const notified = sweepTierLine(preview({ willNotifyBoard: true, tier: "manage" }));
    expect(notified?.statusLine).toContain("the board is emailed because the total is more than");
    expect(notified?.tierLine).toContain("Manage Ledger");
    expect(notified?.tierLine).not.toMatch(/reason/i);
  });
});

describe("reviewSignature and reviewDrifted (B7)", () => {
  it("an identical preview does not drift", () => {
    expect(reviewDrifted(preview(), preview())).toBe(false);
  });

  it("a moved fund balance drifts", () => {
    const moved = preview({ fundBalance: { beforeCents: 100000, afterCents: 94000 } });
    expect(reviewSignature(preview())).not.toBe(reviewSignature(moved));
    expect(reviewDrifted(preview(), moved)).toBe(true);
    expect(JSON.parse(reviewSignature(preview()))).not.toHaveProperty("needsReason");
  });

  it("a changed Foundation category drifts", () => {
    const changed = preview({ rows: [row({ foundationCategoryId: "cat-2", foundationCategoryName: "Other" })] });
    expect(reviewDrifted(preview(), changed)).toBe(true);
  });

  it("a changed receipt state drifts", () => {
    expect(reviewDrifted(preview(), preview({ rows: [row({ foundationReceipt: "not_needed" })] }))).toBe(true);
  });

  it("a new refusal drifts", () => {
    const refused = preview({ rows: [row({ refusal: "already_swept" })], count: 0, totalCents: 0, canPost: false });
    expect(reviewDrifted(preview(), refused)).toBe(true);
  });

  it("a total change drifts", () => {
    expect(reviewDrifted(preview(), preview({ totalCents: 5001 }))).toBe(true);
  });

  it("a notice flip drifts", () => {
    expect(reviewDrifted(preview(), preview({ willNotifyBoard: true }))).toBe(true);
  });

  it("a new flag or warning drifts", () => {
    expect(reviewDrifted(preview(), preview({ rows: [row({ flags: ["no_donor"] })] }))).toBe(true);
    expect(
      reviewDrifted(preview(), preview({ warnings: [{ code: "no_donor", count: 1 }] })),
    ).toBe(true);
  });

  it("the flag order does not matter", () => {
    const a = preview({ rows: [row({ flags: ["no_donor", "prior_fiscal_year"] })] });
    const b = preview({ rows: [row({ flags: ["prior_fiscal_year", "no_donor"] })] });
    expect(reviewSignature(a)).toBe(reviewSignature(b));
  });
});

describe("isFutureSweepDate (B5)", () => {
  it("refuses tomorrow and allows today and the past", () => {
    expect(isFutureSweepDate("2026-10-20", "2026-10-19")).toBe(true);
    expect(isFutureSweepDate("2026-10-19", "2026-10-19")).toBe(false);
    expect(isFutureSweepDate("2026-10-01", "2026-10-19")).toBe(false);
  });
});

describe("canSubmitSweep", () => {
  const ready: SweepSubmitState = {
    preview: preview(),
    sweepDate: "2026-10-19",
    today: "2026-10-19",
    submitting: false,
    previewLoading: false,
  };

  it("is true when everything is in order", () => {
    expect(canSubmitSweep(ready)).toBe(true);
  });

  it("gates on each requirement", () => {
    expect(canSubmitSweep({ ...ready, preview: null })).toBe(false);
    expect(canSubmitSweep({ ...ready, preview: preview({ canPost: false }) })).toBe(false);
    expect(canSubmitSweep({ ...ready, preview: preview({ rows: [], count: 0, totalCents: 0 }) })).toBe(false);
    expect(canSubmitSweep({ ...ready, sweepDate: "2026-10-20" })).toBe(false);
    expect(canSubmitSweep({ ...ready, sweepDate: "" })).toBe(false);
    expect(canSubmitSweep({ ...ready, submitting: true })).toBe(false);
    expect(canSubmitSweep({ ...ready, previewLoading: true })).toBe(false);
  });

  it("refuses a total above the integer limit even if the preview says canPost (B1)", () => {
    const huge = preview({ totalCents: SWEEP_INT4_MAX + 1, canPost: true });
    expect(canSubmitSweep({ ...ready, preview: huge })).toBe(false);
  });
});

describe("interpretCreateFailure (B6)", () => {
  const base = { priorAttempt: false, labels: LABELS };

  it("201 is created", () => {
    const created = { legId: "leg", transferGroupId: "g", copyIds: [], boardNotice: "not_needed", totalCents: 1, count: 1 };
    expect(interpretCreateFailure({ ...base, status: 201, body: created })).toEqual({ kind: "created", created });
  });

  it("rows_claimed with no earlier attempt means someone else got there first", () => {
    const out = interpretCreateFailure({
      ...base,
      status: 409,
      body: { error: "x", code: "rows_claimed" },
    });
    expect(out.kind).toBe("refresh");
  });

  it("rows_claimed after our own attempt is an unknown outcome, never a failure", () => {
    const out = interpretCreateFailure({
      ...base,
      priorAttempt: true,
      status: 409,
      body: { error: "x", code: "rows_claimed" },
    });
    expect(out).toEqual({ kind: "verify" });
  });

  it("rows_refused keeps the per-row codes", () => {
    const rows = [{ sourceId: A, code: "already_swept" as const }];
    const out = interpretCreateFailure({ ...base, status: 409, body: { error: "x", code: "rows_refused", rows } });
    expect(out).toMatchObject({ kind: "refresh", rows });
  });

  it("total_changed is a stale total that names both figures", () => {
    const out = interpretCreateFailure({
      ...base,
      status: 409,
      body: { error: SWEEP_ERROR_COPY.total_changed(LABELS), code: "total_changed", derivedCents: 5000, expectedCents: 4000 },
    });
    expect(out).toMatchObject({ kind: "stale_total" });
    expect((out as { message: string }).message).toContain("$50.00");
    expect((out as { message: string }).message).toContain("$40.00");
  });

  it("invalid_amount is a fix with the reload copy, and CREATE_CODE_KIND pins the new kinds", () => {
    const out = interpretCreateFailure({
      ...base,
      status: 400,
      body: { error: SWEEP_ERROR_COPY.invalid_amount(LABELS), code: "invalid_amount" },
    });
    expect(out).toMatchObject({ kind: "fix" });
    expect((out as { message: string }).message).toMatch(/reload/i);
    expect(CREATE_CODE_KIND.total_changed).toBe("stale");
    expect(CREATE_CODE_KIND.invalid_amount).toBe("fix");
    expect(Object.keys(CREATE_CODE_KIND).sort()).toEqual(Object.keys(SWEEP_ERROR_COPY).sort());
  });

  it("not_in_bank rows pass through a rows_refused", () => {
    const rows = [{ sourceId: A, code: "not_in_bank" as const }];
    const out = interpretCreateFailure({ ...base, status: 409, body: { error: "x", code: "rows_refused", rows } });
    expect(out).toMatchObject({ kind: "refresh", rows });
  });

  it("an old server's total_mismatch is an unknown code and verifies", () => {
    expect(
      interpretCreateFailure({ ...base, status: 400, body: { error: "x", code: "total_mismatch" } }),
    ).toEqual({ kind: "verify" });
  });

  it("manage_required is denied", () => {
    expect(
      interpretCreateFailure({ ...base, status: 403, body: { error: "no", code: "manage_required" } }),
    ).toMatchObject({ kind: "denied" });
  });

  it("a network error and a 500 are unknown outcomes", () => {
    expect(interpretCreateFailure({ ...base, status: null, body: null })).toEqual({ kind: "verify" });
    expect(interpretCreateFailure({ ...base, status: 500, body: { error: "boom" } })).toEqual({ kind: "verify" });
    expect(interpretCreateFailure({ ...base, status: 504, body: null })).toEqual({ kind: "verify" });
  });

  it("every SweepErrorCode is mapped, and each maps to a sentence", () => {
    for (const code of Object.keys(SWEEP_ERROR_COPY) as SweepErrorCode[]) {
      expect(CREATE_CODE_KIND[code], code).toBeDefined();
      const out = interpretCreateFailure({
        ...base,
        status: 400,
        body: { error: "", code },
      });
      expect(out.kind === "verify", code).toBe(false);
      if (out.kind !== "created" && out.kind !== "verify") expect(out.message.length, code).toBeGreaterThan(0);
    }
  });
});

describe("interpretVerification (B6)", () => {
  it("all already_swept is the neutral batch panel", () => {
    expect(
      interpretVerification(preview({ rows: [row({ refusal: "already_swept" })], count: 0, totalCents: 0 })),
    ).toBe("already_in_batch");
  });
  it("nothing swept and nothing refused means it was not recorded", () => {
    expect(interpretVerification(preview())).toBe("not_recorded");
  });
  it("a mix, or no answer, is unconfirmed", () => {
    expect(
      interpretVerification(
        preview({ rows: [row({ refusal: "already_swept" }), row({ sourceId: B })], count: 1 }),
      ),
    ).toBe("unconfirmed");
    expect(interpretVerification(null)).toBe("unconfirmed");
  });
});

describe("createSweepPostController (B6, B7)", () => {
  const body: SweepPostBody = {
    sourceIds: [A],
    sourceBankAccountId: "s",
    destBankAccountId: "d",
    sweepDate: "2026-10-19",
    expectedTotalCents: 5000,
  };
  const created = { legId: "leg", transferGroupId: "g", copyIds: ["c"], boardNotice: "not_needed", totalCents: 5000, count: 1 };

  function fakeFetch(handler: (url: string, n: number) => { status: number; body: unknown } | "throw") {
    let calls = 0;
    const log: string[] = [];
    const fn = vi.fn(async (url: string) => {
      calls += 1;
      log.push(url);
      const out = handler(url, calls);
      if (out === "throw") throw new Error("network");
      return { status: out.status, json: async () => out.body };
    });
    return { fn, log };
  }

  it("two synchronous Post calls send exactly one create", async () => {
    const f = fakeFetch((url) =>
      url.endsWith("/preview") ? { status: 200, body: preview() } : { status: 201, body: created },
    );
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    const [first, second] = await Promise.all([
      c.post({ body, reviewed: preview() }),
      c.post({ body, reviewed: preview() }),
    ]);
    expect(first.kind).toBe("created");
    expect(second.kind).toBe("ignored");
    expect(f.log.filter((u) => u.endsWith("/sweep-batches"))).toHaveLength(1);
    // And a later call after a success is still ignored.
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("ignored");
    expect(f.log.filter((u) => u.endsWith("/sweep-batches"))).toHaveLength(1);
  });

  it("writes nothing and reports drift when the pre-post preview differs", async () => {
    const changed = preview({ rows: [row({ foundationCategoryId: "cat-2" })] });
    const f = fakeFetch(() => ({ status: 200, body: changed }));
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    const out = await c.post({ body, reviewed: preview() });
    expect(out).toEqual({ kind: "drifted", preview: changed });
    expect(f.log.every((u) => u.endsWith("/preview"))).toBe(true);
    expect(DRIFT_MESSAGE).toContain("changed while you were reviewing");
  });

  it("a network error on create becomes the neutral panel when the gifts are already swept", async () => {
    const swept = preview({ rows: [row({ refusal: "already_swept" })], count: 0, totalCents: 0, canPost: false });
    let previews = 0;
    const f = fakeFetch((url) => {
      if (url.endsWith("/preview")) {
        previews += 1;
        return { status: 200, body: previews === 1 ? preview() : swept };
      }
      return "throw";
    });
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    const out = await c.post({ body, reviewed: preview() });
    expect(out).toEqual({ kind: "already_in_batch", message: UNKNOWN_OUTCOME_MESSAGE });
    // No retry from an unknown outcome.
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("ignored");
  });

  it("a 500 whose check shows nothing landed allows a retry", async () => {
    let creates = 0;
    const f = fakeFetch((url) => {
      if (url.endsWith("/preview")) return { status: 200, body: preview() };
      creates += 1;
      return creates === 1 ? { status: 500, body: { error: "boom" } } : { status: 201, body: created };
    });
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    expect(await c.post({ body, reviewed: preview() })).toEqual({ kind: "not_recorded", message: NOT_RECORDED_MESSAGE });
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("created");
  });

  it("an unreadable check is unconfirmed, never failed", async () => {
    let previews = 0;
    const f = fakeFetch((url) => {
      if (url.endsWith("/preview")) {
        previews += 1;
        return previews === 1 ? { status: 200, body: preview() } : { status: 500, body: null };
      }
      return { status: 502, body: null };
    });
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    expect(await c.post({ body, reviewed: preview() })).toEqual({ kind: "unconfirmed", message: UNCONFIRMED_MESSAGE });
  });

  it("rows_claimed on the first send is someone else (refresh); a later retry reads as our own", async () => {
    const claimed = { status: 409, body: { error: "x", code: "rows_claimed" } };
    const f = fakeFetch((url) => (url.endsWith("/preview") ? { status: 200, body: preview() } : claimed));
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("refresh");
    // A second send from the same page: the claim now reads as our own earlier attempt.
    const second = await c.post({ body, reviewed: preview() });
    expect(["not_recorded", "already_in_batch", "unconfirmed"]).toContain(second.kind);
  });

  it("sends expectedTotalCents and none of the removed keys to both URLs", async () => {
    const f = fakeFetch((url) =>
      url.endsWith("/preview") ? { status: 200, body: preview() } : { status: 201, body: created },
    );
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    await c.post({ body, reviewed: preview() });
    expect(f.fn).toHaveBeenCalledTimes(2);
    for (const call of f.fn.mock.calls as unknown as [string, RequestInit][]) {
      const sent = JSON.parse(call[1].body as string);
      expect(sent.expectedTotalCents).toBe(5000);
      expect(sent).not.toHaveProperty("bankAmountCents");
      expect(sent).not.toHaveProperty("boardMinute");
      expect(sent).not.toHaveProperty("priorYearReason");
    }
  });

  it("a stale_total result re-arms the controller", async () => {
    let creates = 0;
    const f = fakeFetch((url) => {
      if (url.endsWith("/preview")) return { status: 200, body: preview() };
      creates += 1;
      return creates === 1
        ? { status: 409, body: { error: "x", code: "total_changed", derivedCents: 5100, expectedCents: 5000 } }
        : { status: 201, body: created };
    });
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("stale_total");
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("created");
    expect(creates).toBe(2);
  });

  it("a server fix error keeps the review open and allows another try", async () => {
    let creates = 0;
    const f = fakeFetch((url) => {
      if (url.endsWith("/preview")) return { status: 200, body: preview() };
      creates += 1;
      return creates === 1
        ? { status: 400, body: { error: SWEEP_ERROR_COPY.future_date(LABELS), code: "future_date" } }
        : { status: 201, body: created };
    });
    const c = createSweepPostController({ fetch: f.fn, labels: LABELS });
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("fix");
    expect((await c.post({ body, reviewed: preview() })).kind).toBe("created");
  });
});

describe("selectAllIds", () => {
  it("caps at one batch", () => {
    const ids = Array.from({ length: SWEEP_BATCH_MAX + 5 }, (_, i) => String(i));
    const out = selectAllIds(ids);
    expect(out.ids).toHaveLength(SWEEP_BATCH_MAX);
    expect(out.capped).toBe(true);
    expect(selectAllIds(["a"]).capped).toBe(false);
  });
});

describe("describeFoundationReceipt", () => {
  it("has a sentence for every state", () => {
    expect(describeFoundationReceipt("may_be_needed", null)).toContain("may need");
    expect(describeFoundationReceipt("not_needed", null)).toBe("No receipt needed.");
    expect(describeFoundationReceipt("already_sent", "2026-03-04")).toContain("Mar 4, 2026");
  });
});

describe("describeSweepConfirm", () => {
  it("prints the count, total and balance after, with no negative sentence when positive", () => {
    const c = describeSweepConfirm(preview(), LABELS);
    expect(c.lead).toContain("1 gift, $50.00.");
    expect(c.lead).not.toContain("board is emailed");
    expect(c.balance).toBe("Community Fund will be $950.00 after this sweep.");
    expect(c.negative).toBeNull();
    expect(c.tail).toContain("does not move until you make the transfer");
  });

  it("adds the amber sentence when the server warned, signed", () => {
    const c = describeSweepConfirm(
      preview({
        totalCents: 91600,
        fundBalance: { beforeCents: 90000, afterCents: -1600 },
        warnings: [{ code: "exceeds_fund_balance", beforeCents: 90000, afterCents: -1600 }],
      }),
      LABELS,
    );
    // The amber sentence carries the balance after; the plain line is not repeated.
    expect(c.balance).toBeNull();
    expect(c.negative).toContain("-$16.00");
    expect(c.negative).toContain("Community Fund");
  });

  it("handles an already-negative balance, the board email and an empty sweep", () => {
    const c = describeSweepConfirm(
      preview({ willNotifyBoard: true, fundBalance: { beforeCents: -400, afterCents: -2000 } }),
      LABELS,
    );
    expect(c.lead).toContain("and the board is emailed");
    expect(c.balance).toContain("is already -$4.00");
    expect(describeSweepConfirm(preview({ count: 0, totalCents: 0, fundBalance: null }), LABELS).balance).toBeNull();
  });
});

describe("formatSweepMoney", () => {
  it("is the carrier's function", () => {
    expect(formatSweepMoney).toBe(carrierFormatSweepMoney);
  });
});
