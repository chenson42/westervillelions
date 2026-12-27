/** Suggested-matches panel markup (DECISION-136). Node env, invented data only. */

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ReconciliationSuggestionsPanel, {
  ConfirmResultNotice,
} from "./reconciliation-suggestions-panel";
import { pairKey, type PairChoice } from "./reconciliation-suggestions-logic";
import type { BankLineWithMatch, CandidateTransactionRow } from "@/lib/reconciliation-queries";

const row = (n: number, entry: Partial<CandidateTransactionRow> = {}, preTicked = true) => ({
  suggestion: {
    bankLineId: `l${n}`,
    transactionId: `t${n}`,
    basis: "amount" as const,
    daysBefore: preTicked ? 1 : 45,
    preTicked,
  },
  line: {
    id: `l${n}`,
    postingDate: "2001-03-08",
    description: "INVENTED DEPOSIT",
    amountCents: 2500,
    checkOrSlipNumber: "7",
  } as unknown as BankLineWithMatch,
  entry: {
    id: `t${n}`,
    txnDate: "2001-03-07",
    party: "Test payer",
    memo: "Test memo",
    checkNumber: null,
    paymentMethod: "cash",
    ...entry,
  } as unknown as CandidateTransactionRow,
});

function render(
  rows: ReturnType<typeof row>[],
  choices = new Map<string, PairChoice>(),
  busy = false,
) {
  return renderToStaticMarkup(
    <ReconciliationSuggestionsPanel
      rows={rows}
      choices={choices}
      busy={busy}
      onChoose={() => {}}
      onConfirm={() => {}}
    />,
  );
}
const button = (html: string, name: string) =>
  new RegExp(`<button([^>]*)>${name}</button>`).exec(html);
const DISABLED = /\sdisabled=""/;

describe("ReconciliationSuggestionsPanel", () => {
  it("renders nothing for an empty list", () => {
    expect(render([])).toBe("");
  });

  it("counts the pairs in the heading and the ticked ones on the button", () => {
    const html = render([row(1), row(2, {}, false)]);
    expect(html).toContain("Suggested matches (2)");
    expect(html).toContain("Nothing is matched until you choose Match.");
    expect(button(html, "Match 1 ticked")![1]).not.toMatch(DISABLED);
    expect(html).toContain("Entry is dated 45 days before the bank row.");
  });

  it("disables the button at none ticked, over 200 and while matching", () => {
    expect(button(render([row(1, {}, false)]), "Match 0 ticked")![1]).toMatch(DISABLED);
    const many = render(Array.from({ length: 201 }, (_, i) => row(i)));
    expect(button(many, "Match 201 ticked")![1]).toMatch(DISABLED);
    expect(many).toContain("Tick 200 or fewer at a time.");
    expect(button(render([row(1)], new Map(), true), "Matching…")![1]).toMatch(DISABLED);
  });

  it("labels both sides and names each checkbox by date and amount", () => {
    const html = render([row(1)]);
    expect(html).toContain(">Bank</p>");
    expect(html).toContain(">Books</p>");
    expect(html).toContain("Match the Mar 8, 2001 bank row for $25.00");
    expect(html).toContain("Test payer · Test memo");
    expect(html).toContain("Cash");
    // A credit's slip number is not shown as a check number.
    expect(html).not.toContain("Check 7");
  });

  it("says when an entry has no payee or memo, and marks an unmatched pair", () => {
    expect(render([row(1, { party: null, memo: null })])).toContain("No payee or memo");
    const html = render([row(1)], new Map([[pairKey(row(1).suggestion), "unmatched"]]));
    expect(html).toContain("You unmatched this");
    expect(button(html, "Match 0 ticked")).not.toBeNull();
  });

  it("never words a suggestion as done or automatic", () => {
    const html = render([row(1)]).replace(/class="[^"]*"/g, "");
    expect(html).not.toMatch(/\bauto|we matched|>Matched\b|certain|%/i);
  });
});

describe("ConfirmResultNotice", () => {
  it("keeps the status wrapper in the page when there is nothing to say", () => {
    expect(renderToStaticMarkup(<ConfirmResultNotice notice={null} onDismiss={() => {}} />)).toBe(
      '<div role="status"></div>',
    );
  });
});
