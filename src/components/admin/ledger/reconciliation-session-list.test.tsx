/** X4: session list (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationSessionList from "./reconciliation-session-list";
import type { ReconciliationSessionListRow } from "@/lib/reconciliation-queries";

const row: ReconciliationSessionListRow = {
  id: "s1",
  bankAccountId: "a1",
  bankAccountName: "Test Checking",
  entitySlug: "club",
  statementPeriodStart: "2001-03-01",
  statementPeriodEnd: "2001-03-31",
  openingBalanceCents: null,
  closingBalanceCents: null,
  status: "open",
  uploadedAt: null,
  csvRowCount: null,
  closedAt: null,
  loadedThrough: null,
};
const render = (over: Partial<ReconciliationSessionListRow>) =>
  renderToStaticMarkup(<ReconciliationSessionList sessions={[{ ...row, ...over }]} />);

describe("ReconciliationSessionList", () => {
  it("dashes blank balances and notes a never-uploaded open session", () => {
    const html = render({});
    expect(html.match(/>—</g)).toHaveLength(2);
    expect(html).not.toContain("$");
    expect(html).toContain("no bank activity yet");
    expect(html).toContain("awaiting statement");
  });
  it("shows how far an open session is loaded", () => {
    const uploadedAt = new Date("2001-03-12T12:00:00Z");
    expect(render({ uploadedAt, loadedThrough: "2001-03-11" })).toContain(
      "loaded through Mar 11, 2001",
    );
    expect(render({ uploadedAt })).toContain("no rows in this month yet");
  });
  it("a closed session with balances has no notes; 0.00 is shown", () => {
    const html = render({
      status: "closed",
      uploadedAt: new Date("2001-04-02T12:00:00Z"),
      openingBalanceCents: 0,
      closingBalanceCents: 100,
    });
    expect(html).toContain("$0.00");
    expect(html).not.toContain("loaded through");
    expect(html).not.toContain("awaiting statement");
  });
});
