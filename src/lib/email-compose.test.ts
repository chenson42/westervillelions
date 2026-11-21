/**
 * Unit tests for src/lib/email-compose.ts (B-46 consolidation).
 *
 * Covers getFromEmail() with/without RESEND_FROM_EMAIL and with/without a
 * display name, getAppUrl() with a trailing slash / without / unset, and
 * that escapeHtml() is re-exported and applies escaping.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getFromEmail,
  getAppUrl,
  escapeHtml,
  buildPasswordResetEmailHtml,
  buildWelcomeSetPasswordEmailHtml,
  buildLargePaymentNoticeHtml,
  buildLargePaymentRegisterUrl,
  buildLargePaymentSubject,
} from "@/lib/email-compose";

const ORIGINAL_ENV = { ...process.env };

function resetEnv() {
  process.env = { ...ORIGINAL_ENV };
  delete process.env.RESEND_FROM_EMAIL;
  delete process.env.NEXTAUTH_URL;
}

beforeEach(resetEnv);
afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("getFromEmail", () => {
  it("falls back to noreply@westervillelions.org when RESEND_FROM_EMAIL is unset", () => {
    expect(getFromEmail()).toBe("noreply@westervillelions.org");
  });

  it("uses RESEND_FROM_EMAIL when set", () => {
    process.env.RESEND_FROM_EMAIL = "club@westervillelions.org";
    expect(getFromEmail()).toBe("club@westervillelions.org");
  });

  it("wraps the address with a display name when one is given", () => {
    expect(getFromEmail("Westerville Lions Club")).toBe(
      "Westerville Lions Club <noreply@westervillelions.org>",
    );
  });

  it("wraps the RESEND_FROM_EMAIL address (not the fallback) when both are given", () => {
    process.env.RESEND_FROM_EMAIL = "club@westervillelions.org";
    expect(getFromEmail("Westerville Lions Club")).toBe(
      "Westerville Lions Club <club@westervillelions.org>",
    );
  });

  it("returns the bare address with no wrapper when displayName is omitted", () => {
    expect(getFromEmail()).not.toContain("<");
  });
});

describe("getAppUrl", () => {
  it("falls back to the absolute production URL when NEXTAUTH_URL is unset", () => {
    expect(getAppUrl()).toBe("https://westervillelions.org");
  });

  it("trims a trailing slash from NEXTAUTH_URL", () => {
    process.env.NEXTAUTH_URL = "https://westervillelions.org/";
    expect(getAppUrl()).toBe("https://westervillelions.org");
  });

  it("leaves a NEXTAUTH_URL with no trailing slash unchanged", () => {
    process.env.NEXTAUTH_URL = "https://staging.westervillelions.org";
    expect(getAppUrl()).toBe("https://staging.westervillelions.org");
  });

  it("never returns an empty string (the broken relative-URL fallback this replaces)", () => {
    expect(getAppUrl()).not.toBe("");
  });

  it("is safe to interpolate a path onto directly", () => {
    process.env.NEXTAUTH_URL = "http://localhost:3000/";
    expect(`${getAppUrl()}/reset-password?token=abc`).toBe(
      "http://localhost:3000/reset-password?token=abc",
    );
  });
});

describe("escapeHtml (re-exported)", () => {
  it("is the same function as src/lib/html-escape.ts's escapeHtml", () => {
    expect(escapeHtml("<script>")).toBe("&lt;script&gt;");
  });

  it("escapes a value before it could be composed into an email body", () => {
    expect(escapeHtml(`<a href="javascript:alert(1)">click</a>`)).toBe(
      "&lt;a href=&quot;javascript:alert(1)&quot;&gt;click&lt;/a&gt;",
    );
  });
});

describe("credential-bearing email body builders", () => {
  const url = "https://example.com/reset-password?token=abc123";

  it("buildPasswordResetEmailHtml includes the URL exactly once", () => {
    const html = buildPasswordResetEmailHtml(url);
    expect(html.split(url)).toHaveLength(2);
    expect(html).toContain("Password Reset Request");
  });

  it("buildWelcomeSetPasswordEmailHtml includes the URL once and HTML-escapes the member name", () => {
    const html = buildWelcomeSetPasswordEmailHtml({
      name: "<script>alert(1)</script>",
      setPasswordUrl: url,
      appUrl: "https://example.com",
    });
    expect(html.split(url)).toHaveLength(2);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("https://example.com/forgot-password");
  });
});

describe("large payment notice builders (DECISION-130)", () => {
  const URL = "https://example.com/admin/ledger/administrative?entity=club";
  const expense = {
    kind: "expense" as const,
    amountCents: 227500,
    txnDate: "2026-11-20",
    party: "Acme Hall",
    memo: "Rent",
    fundName: "Administrative Fund",
    recordedBy: "Pat Treasurer",
    registerUrl: URL,
  };

  it("subject is the amount only, from integer cents", () => {
    expect(buildLargePaymentSubject(227500)).toBe("Large payment recorded - $2,275.00");
    expect(buildLargePaymentSubject(25001)).toBe("Large payment recorded - $250.01");
  });

  it("register URL encodes both slugs and is not HTML-escaped", () => {
    process.env.NEXTAUTH_URL = "https://example.com/";
    expect(buildLargePaymentRegisterUrl("club", "administrative")).toBe(URL);
    expect(buildLargePaymentRegisterUrl("a&b", "c d")).toBe(
      "https://example.com/admin/ledger/c%20d?entity=a%26b",
    );
    const html = buildLargePaymentNoticeHtml({ ...expense, registerUrl: buildLargePaymentRegisterUrl("a&b", "c") });
    expect(html).toContain('href="https://example.com/admin/ledger/c?entity=a%26b"');
  });

  it("expense body: facts, the fixed no-approval sentence, one link, no banned words", () => {
    const html = buildLargePaymentNoticeHtml(expense);
    expect(html).toContain("A payment of $2,275.00 was recorded on 2026-11-20.");
    expect(html).toContain("<strong>Payee:</strong> Acme Hall");
    expect(html).toContain("<strong>Memo:</strong> Rent");
    expect(html).toContain("<strong>Fund:</strong> Administrative Fund");
    expect(html).toContain("<strong>Recorded by:</strong> Pat Treasurer");
    expect(html).toContain("Recorded and posted. No approval is needed.");
    expect(html).toContain("If this looks wrong, contact the treasurer.");
    expect((html.match(/<a /g) ?? []).length).toBe(1);
    expect(html).not.toMatch(/delivered|pending your approval/i);
  });

  it("omits an empty payee and memo", () => {
    const html = buildLargePaymentNoticeHtml({ ...expense, party: null, memo: "" });
    expect(html).not.toContain("Payee");
    expect(html).not.toContain("Memo");
  });

  it("escapes payee, memo, fund name and recorder name", () => {
    const html = buildLargePaymentNoticeHtml({
      ...expense,
      party: "<script>alert(1)</script>",
      memo: "<img src=x onerror=1>",
      fundName: "<b>Fund</b>",
      recordedBy: "<i>Pat</i>",
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Fund");
    expect(html).not.toContain("<i>Pat");
    expect(html).toContain("&lt;script&gt;");
  });

  it("a blank or email-shaped recorder renders the fixed phrase, never an address", () => {
    for (const r of [null, "", "  ", "pat@example.com"]) {
      const html = buildLargePaymentNoticeHtml({ ...expense, recordedBy: r });
      expect(html).toContain("<strong>Recorded by:</strong> a Ledger user");
      expect(html).not.toContain("@example.com");
    }
  });

  it("reimbursement lead says paid", () => {
    const html = buildLargePaymentNoticeHtml({ ...expense, kind: "reimbursement" });
    expect(html).toContain("A reimbursement of $2,275.00 was paid on 2026-11-20.");
  });

  it("transfer body names source and destination funds and has no payee", () => {
    const html = buildLargePaymentNoticeHtml({
      kind: "transfer",
      amountCents: 50000,
      txnDate: "2026-11-20",
      memo: "Move",
      sourceFundName: "Administrative Fund",
      destFundName: "Reserve Fund",
      recordedBy: "Pat",
      registerUrl: URL,
    });
    expect(html).toContain("A transfer of $500.00 was recorded on 2026-11-20.");
    expect(html).toContain("<strong>From fund:</strong> Administrative Fund");
    expect(html).toContain("<strong>To fund:</strong> Reserve Fund");
    expect(html).not.toContain("Payee");
  });

  it("sweep batch body carries count, total, date and funds, and nothing else free-text", () => {
    const input = {
      kind: "sweep_batch" as const,
      totalCents: 123456,
      count: 3,
      sweepDate: "2026-11-20",
      sourceFundName: "Public Fund",
      destFundName: "Charitable Fund",
      recordedBy: "Pat",
      registerUrl: URL,
      // A rogue donor field smuggled through a cast must never reach the body.
      party: "Test Donor",
      memo: "Secret memo",
    } as unknown as Parameters<typeof buildLargePaymentNoticeHtml>[0];
    const html = buildLargePaymentNoticeHtml(input);
    expect(html).toContain("A sweep of 3 gifts totalling $1,234.56 to Charitable Fund was recorded on 2026-11-20.");
    expect(html).not.toContain("Test Donor");
    expect(html).not.toContain("Secret memo");
    expect(html).not.toContain("Payee");
    expect(html).not.toContain("Memo");
    expect(buildLargePaymentNoticeHtml({ ...(input as object), count: 1 } as never)).toContain("A sweep of 1 gift ");
  });
});
