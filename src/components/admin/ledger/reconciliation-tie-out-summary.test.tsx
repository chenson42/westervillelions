/** X2: tie-out with blank balances (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationTieOutSummary from "./reconciliation-tie-out-summary";
import { computeTieOut, type CloseBlocker } from "@/lib/reconciliation";

function render(opening: number | null, closing: number | null, blockers: CloseBlocker[]) {
  return renderToStaticMarkup(
    <ReconciliationTieOutSummary
      sessionId="s1"
      tieOut={computeTieOut({
        openingBalanceCents: opening,
        closingBalanceCents: closing,
        matchedLineAmountsCents: [],
      })}
      isOpen
      canRecord
      blockers={blockers}
    />,
  );
}

describe("ReconciliationTieOutSummary", () => {
  it("blank balances are never money, NaN or a mismatch", () => {
    const html = render(null, null, [
      { code: "balance_missing", missing: ["opening", "closing"] },
      { code: "unmatched_lines", bankLineIds: ["a", "b", "c"] },
    ]);
    expect(html.match(/Not entered/g)).toHaveLength(2);
    expect(html).toContain("—");
    expect(html).toContain("Enter the closing balance when the statement arrives.");
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("Does not balance");
    // Only the cleared total, which really is zero.
    expect(html.match(/\$0\.00/g)).toHaveLength(1);
  });

  it("lists the reasons as visible text and disables Close with no tooltip", () => {
    const html = render(null, null, [
      { code: "balance_missing", missing: ["opening", "closing"] },
      { code: "unmatched_lines", bankLineIds: ["a", "b", "c"] },
    ]);
    expect(html).toContain("Before you can close:");
    expect(html).toContain("<li>Enter the statement opening and closing balances.</li>");
    expect(html).toContain("<li>3 bank rows are still unmatched.</li>");
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain("title=");
  });

  it("only the opening blank", () => {
    expect(render(null, 0, [])).toContain("Enter the opening balance to check the totals.");
  });

  it("an entered 0.00 is a value", () => {
    const html = render(0, 0, []);
    expect(html).not.toContain("Not entered");
    expect(html).toContain("Balanced");
    expect(html).not.toMatch(/<button[^>]*disabled=""/);
    expect(html).not.toContain("Before you can close:");
  });
});
