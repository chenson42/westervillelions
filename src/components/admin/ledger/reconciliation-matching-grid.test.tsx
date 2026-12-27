/** X5: matching grid (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationMatchingGrid, {
  OutOfPeriodBadge,
  removeRowDescription,
} from "./reconciliation-matching-grid";
import type { BankLineWithMatch, CandidateTransactionRow } from "@/lib/reconciliation-queries";

const line = (over: Partial<BankLineWithMatch>) =>
  ({
    id: "l1",
    postingDate: "2001-03-08",
    description: "Test deposit",
    amountCents: 2500,
    checkOrSlipNumber: null,
    inStatementPeriod: true,
    notInLatest: false,
    matchedTransactionIds: [],
    ...over,
  }) as unknown as BankLineWithMatch;

function render(
  over: Partial<BankLineWithMatch>,
  props: { canRemove?: boolean; mismatch?: boolean; canRecord?: boolean; suggest?: boolean } = {},
) {
  return renderToStaticMarkup(
    <ReconciliationMatchingGrid
      sessionId="s1"
      bankLines={[line(over)]}
      candidateTransactions={props.suggest ? [entry] : []}
      matchedTransactions={[]}
      funds={[]}
      categories={[]}
      isOpen
      canRecord={props.canRecord ?? true}
      bankAccountId="a1"
      outOfPeriodStatuses={{}}
      canRemove={props.canRemove ?? true}
      mismatchLineIds={props.mismatch ? ["l1"] : []}
      suggestions={props.suggest ? [suggestion] : []}
      prefills={{}}
    />,
  );
}
const entry = {
  id: "t1",
  txnDate: "2001-03-07",
  flow: "income",
  amountCents: 2500,
  party: "Test payer",
  memo: null,
  checkNumber: null,
  paymentMethod: null,
} as unknown as CandidateTransactionRow;
const suggestion = {
  bankLineId: "l1",
  transactionId: "t1",
  basis: "amount" as const,
  daysBefore: 1,
  preTicked: true,
};
const removeButton = 'aria-label="Remove the Mar 8 row for $25.00"';

describe("ReconciliationMatchingGrid", () => {
  it("flags a row and keeps Match and Create", () => {
    const html = render({ notInLatest: true });
    expect(html).toContain("Not in the latest download");
    expect(html).toContain("Unmatched");
    expect(html).toContain(">Match<");
    expect(html).toContain("Create transaction");
  });
  it("offers Remove with a 44px target on an unmatched row", () => {
    const html = render({});
    expect(html).toContain(removeButton);
    expect(html).toContain("min-h-[44px]");
    expect(html).not.toContain("Not in the latest download");
  });
  it("no Remove for a viewer, a locked reopened month, or a matched unflagged row", () => {
    expect(render({}, { canRecord: false, canRemove: false })).not.toContain(removeButton);
    expect(render({}, { canRemove: false })).not.toContain(removeButton);
    expect(render({ matchedTransactionIds: ["t1"] })).not.toContain(removeButton);
    expect(render({ matchedTransactionIds: ["t1"], notInLatest: true })).toContain(removeButton);
  });
  it("says when entries no longer add up", () => {
    const msg = "Entries no longer add up to this row; unmatch and match again";
    expect(render({ matchedTransactionIds: ["t1"] }, { mismatch: true })).toContain(msg);
    expect(render({})).not.toContain(msg);
  });
  it("shows the suggestions panel only with a suggestion and only to someone who can act", () => {
    expect(render({}, { suggest: true })).toContain("Suggested matches (1)");
    expect(render({}, { suggest: true })).toContain("Unmatched");
    expect(render({})).not.toContain("Suggested matches");
    expect(render({}, { suggest: true, canRecord: false })).not.toContain("Suggested matches");
  });
  it("empty state", () => {
    expect(render({ inStatementPeriod: false })).toContain(
      "No bank rows yet. Upload your first download above.",
    );
    // No upload card for a viewer, so no pointer to one.
    expect(render({ inStatementPeriod: false }, { canRecord: false })).not.toContain("download above");
  });
});

describe("OutOfPeriodBadge", () => {
  it("says Matched, not Reconciled: the other month may still be open", () => {
    const html = renderToStaticMarkup(
      <OutOfPeriodBadge status={{ kind: "reconciled", periodStart: "2001-04-01", sessionId: "s" }} />,
    );
    expect(html).toContain("Matched in April 2001");
  });
  it("shows the month a row belongs to in gray, not the red warning", () => {
    const html = renderToStaticMarkup(
      <OutOfPeriodBadge status={{ kind: "belongs_to", monthStart: "2001-04-01" }} />,
    );
    expect(html).toContain("Belongs to April 2001");
    expect(html).not.toContain("Not in any reconciled month");
    expect(html).not.toContain("red");
  });
  it("keeps red for a closed month that never had it", () => {
    expect(renderToStaticMarkup(<OutOfPeriodBadge status={{ kind: "in_no_period" }} />)).toContain(
      "Not in any reconciled month",
    );
  });
});

describe("removeRowDescription", () => {
  const row = { postingDate: "2001-03-08", amountCents: 2500 };
  const rest =
    " No ledger entry is changed or deleted. If the bank reworded or re-dated this item, match the existing entry to the new row; do not create a second entry. If the row is real, uploading a file that has it brings it back.";
  const head = "This deletes the Mar 8 row for $25.00 from this session.";
  it("covers none, one and several matched entries", () => {
    expect(removeRowDescription({ ...row, matchCount: 0 })).toBe(head + rest);
    expect(removeRowDescription({ ...row, matchCount: 1 })).toBe(
      `${head} Its 1 matched ledger entry goes back to unmatched.${rest}`,
    );
    expect(removeRowDescription({ ...row, matchCount: 3 })).toBe(
      `${head} Its 3 matched ledger entries go back to unmatched.${rest}`,
    );
  });
});
