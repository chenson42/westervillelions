/** X3: outstanding panel (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationOutstandingPanel from "./reconciliation-outstanding-panel";
import { summarizeOutstanding } from "@/lib/reconciliation-outstanding";

function render(closing: number | null, loadedThroughLabel: string | null = null) {
  return renderToStaticMarkup(
    <ReconciliationOutstandingPanel
      summary={summarizeOutstanding([], {
        start: "2001-03-01",
        end: "2001-03-31",
        closingBalanceCents: closing,
      })}
      closingBalanceCents={closing}
      periodEndLabel="March 31, 2001"
      loadedThroughLabel={loadedThroughLabel}
    />,
  );
}

describe("ReconciliationOutstandingPanel", () => {
  it("replaces the calculation when closing is blank", () => {
    const html = render(null);
    expect(html).toContain(
      "Enter the statement closing balance to see the balance the books should show.",
    );
    expect(html).not.toContain("<dl");
    expect(html).not.toContain("NaN");
  });
  it("shows the calculation for an entered 0.00", () => {
    expect(render(0)).toContain("<dl");
  });
  it("says how far the activity is loaded", () => {
    expect(render(null, "March 9, 2001")).toContain(
      "Bank activity is loaded through March 9, 2001. Entries newer than that will look outstanding.",
    );
    expect(render(null)).not.toContain("Bank activity is loaded");
  });
});
