/** X7: bank status (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationBankStatus from "./reconciliation-bank-status";
import type { BankBalanceCheck } from "@/lib/reconciliation";

type Props = Parameters<typeof ReconciliationBankStatus>[0];
function render(over: Partial<Props> = {}) {
  return renderToStaticMarkup(
    <ReconciliationBankStatus
      uploadedAt={new Date("2001-03-10T15:00:00Z")}
      loadedThrough="2001-03-09"
      isOpen
      canRecord
      check={{ state: "matches", date: "2001-03-09", bankCents: 108500 }}
      {...over}
    />,
  ).replace(/&#x27;/g, "'");
}
const check = (c: BankBalanceCheck) => render({ check: c });

describe("ReconciliationBankStatus", () => {
  it("loaded with rows", () => {
    expect(render()).toContain(
      "Bank activity loaded through March 9, 2001 (uploaded March 10, 2001).",
    );
  });
  it("loaded with none in the month", () => {
    expect(render({ loadedThrough: null })).toContain(
      "No bank activity for this month yet (uploaded March 10, 2001).",
    );
  });
  it("never uploaded, can record: no check line", () => {
    const html = render({ uploadedAt: null, loadedThrough: null });
    expect(html).toContain("Upload your first download to start matching.");
    expect(html).not.toContain("bank's balance");
  });
  it("never uploaded, otherwise", () => {
    for (const over of [{ canRecord: false }, { isOpen: false }]) {
      expect(render({ uploadedAt: null, loadedThrough: null, ...over })).toContain(
        "No bank activity loaded yet.",
      );
    }
  });
  it("matches", () => {
    expect(render()).toContain("Matches the bank's balance through Mar 9: $1085.00.");
  });
  it("differs", () => {
    expect(
      check({ state: "differs", date: "2001-03-11", bankCents: 113000, differenceCents: 2500 }),
    ).toContain(
      "The rows here differ from the bank's balance by $25.00. The bank shows $1130.00 at Mar 11. The opening balance may be wrong, or a row may be missing or listed twice.",
    );
  });
  it("no opening", () => {
    expect(check({ state: "cannot_check", reason: "no_opening" })).toContain(
      "Enter the opening balance to check these rows against the bank.",
    );
  });
  it("no bank balance", () => {
    expect(check({ state: "cannot_check", reason: "no_bank_balance" })).toContain(
      "The latest download has no bank balance to check against.",
    );
  });
  it("a closed month with nothing to check stays quiet; a real difference still shows", () => {
    const quiet = render({
      isOpen: false,
      check: { state: "cannot_check", reason: "no_bank_balance" },
    });
    expect(quiet).toContain("Bank activity loaded through");
    expect(quiet).not.toContain("no bank balance");
    expect(render({ isOpen: false })).toContain("Matches the bank's balance");
  });
});
