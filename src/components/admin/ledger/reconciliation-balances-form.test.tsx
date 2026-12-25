/** X6: balances form and prior-month notice (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationBalancesForm, { changedBalances } from "./reconciliation-balances-form";

const suggestion = { cents: 100000, priorPeriodStart: "2001-02-01" };
function render(over: Partial<Parameters<typeof ReconciliationBalancesForm>[0]> = {}) {
  return renderToStaticMarkup(
    <ReconciliationBalancesForm
      sessionId="s1"
      openingBalanceCents={null}
      closingBalanceCents={null}
      suggestion={suggestion}
      isOpen
      canRecord
      locked={false}
      {...over}
    />,
  );
}

describe("ReconciliationBalancesForm", () => {
  it("blank opening: notice, button and empty labelled fields", () => {
    const html = render();
    expect(html).toContain("February closed at $1000.00.");
    expect(html).toContain("Use $1000.00");
    expect(html).toContain('for="rb-opening"');
    expect(html).toContain('for="rb-closing"');
    expect(html).not.toContain('value="0.00"');
    expect(html).not.toContain('type="number"');
  });
  it("different opening: mismatch notice", () => {
    expect(render({ openingBalanceCents: 90000 })).toContain(
      "Opening $900.00 does not match February&#x27;s closing $1000.00.",
    );
  });
  it("no notice when it agrees or there is no suggestion", () => {
    expect(render({ openingBalanceCents: 100000 })).not.toContain("February");
    expect(render({ suggestion: null })).not.toContain("February");
  });
  it("closed: notice without a button or form", () => {
    const html = render({ isOpen: false });
    expect(html).toContain("February closed at $1000.00.");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<form");
    expect(render({ isOpen: false, suggestion: null })).toBe("");
  });
  it("reopened without manage: disabled, with the reason, no Use button", () => {
    const html = render({ locked: true });
    expect(html).toContain("Only a ledger manager can change balances on a month that was reopened.");
    expect(html).not.toContain("Use $1000.00");
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });
});

describe("changedBalances", () => {
  const stored = { openingBalanceCents: 100000, closingBalanceCents: null };
  it("sends only edited fields that differ", () => {
    expect(changedBalances(stored, { opening: null, closing: null })).toEqual({
      ok: true,
      patch: {},
    });
    expect(changedBalances(stored, { opening: "1000", closing: "" })).toEqual({
      ok: true,
      patch: {},
    });
    expect(changedBalances(stored, { opening: null, closing: "0" })).toEqual({
      ok: true,
      patch: { closingBalanceCents: 0 },
    });
  });
  it("a cleared field sends null", () => {
    expect(changedBalances(stored, { opening: "", closing: null })).toEqual({
      ok: true,
      patch: { openingBalanceCents: null },
    });
  });
  it("refuses text that is not an amount", () => {
    expect(changedBalances(stored, { opening: "abc", closing: null })).toEqual({ ok: false });
  });
});
