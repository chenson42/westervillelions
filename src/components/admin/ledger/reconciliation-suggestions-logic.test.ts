/** Suggested-matches panel rules (DECISION-136). Invented data only. */

import { describe, it, expect } from "vitest";
import type { Suggestion } from "@/lib/reconciliation-suggest";
import {
  NO_PERMISSION_MESSAGE,
  SESSION_GONE_MESSAGE,
  UNKNOWN_FAILURE_MESSAGE,
  confirmFailure,
  confirmNotice,
  dateWarning,
  isTicked,
  joinSuggestions,
  pairKey,
  pairLabel,
  reasonLine,
  tickedPairs,
  type PairChoice,
} from "./reconciliation-suggestions-logic";

const s = (n: number, over: Partial<Suggestion> = {}): Suggestion => ({
  bankLineId: `l${n}`,
  transactionId: `t${n}`,
  basis: "amount",
  daysBefore: 4,
  preTicked: true,
  ...over,
});
const none = new Map<string, PairChoice>();

describe("ticks", () => {
  it("start from the server's default", () => {
    expect(isTicked(s(1), none)).toBe(true);
    expect(isTicked(s(2, { preTicked: false }), none)).toBe(false);
  });
  it("keep the treasurer's choices over a new list, and a new pair takes its default", () => {
    const choices = new Map<string, PairChoice>([
      [pairKey(s(1)), "unticked"],
      [pairKey(s(2)), "ticked"],
      ["gone:gone", "ticked"],
    ]);
    const next = [s(1), s(2, { preTicked: false }), s(3)];
    expect(next.map((x) => isTicked(x, choices))).toEqual([false, true, true]);
    expect(tickedPairs(next, choices)).toEqual([
      { bankLineId: "l2", transactionId: "t2" },
      { bankLineId: "l3", transactionId: "t3" },
    ]);
  });
  it("leave an unmatched pair unticked", () => {
    expect(isTicked(s(1), new Map([[pairKey(s(1)), "unmatched" as const]]))).toBe(false);
  });
  it("send the two ids and nothing else", () => {
    expect(Object.keys(tickedPairs([s(1)], none)[0])).toEqual(["bankLineId", "transactionId"]);
  });
  it("join only pairs whose row and entry are on the page", () => {
    const rows = joinSuggestions([s(1), s(2)], [{ id: "l1" }, { id: "l2" }], [{ id: "t2" }]);
    expect(rows.map((r) => r.line.id)).toEqual(["l2"]);
  });
});

describe("why a pair is listed", () => {
  it("says the check number, or how the dates differ, with singulars", () => {
    expect(reasonLine(s(1, { basis: "check_number" }), "1052")).toBe("Check number 1052 matches.");
    const at = (daysBefore: number) => reasonLine(s(1, { daysBefore }), null);
    const head = "One unmatched entry fits this amount, dated ";
    expect(at(4)).toBe(`${head}4 days earlier.`);
    expect(at(1)).toBe(`${head}1 day earlier.`);
    expect(at(0)).toBe(`${head}the same day.`);
    expect(at(-1)).toBe(`${head}1 day later.`);
    expect(at(-2)).toBe(`${head}2 days later.`);
  });
  it("warns only on a pair that is not ticked by default", () => {
    expect(dateWarning(s(1))).toBeNull();
    expect(dateWarning(s(1, { preTicked: false, daysBefore: 45 }))).toBe(
      "Entry is dated 45 days before the bank row. Check it before ticking.",
    );
    expect(dateWarning(s(1, { preTicked: false, daysBefore: -7 }))).toBe(
      "Entry is dated 7 days after the bank row. Check it before ticking.",
    );
  });
});

describe("confirmNotice", () => {
  const pair = (n: number) => ({ bankLineId: `l${n}`, transactionId: `t${n}` });
  const label = () => pairLabel({ amountCents: 2500, postingDate: "2001-03-08" });

  it("is a toast for a clean result", () => {
    expect(confirmNotice({ matched: [pair(1), pair(2)], skipped: [] }, label)).toEqual({
      toast: "Matched 2.",
      notice: null,
    });
  });
  it("treats pairs already matched as done", () => {
    const already = { ...pair(1), reason: "already_this_pair" as const };
    expect(confirmNotice({ matched: [], skipped: [already] }, label).toast).toBe(
      "Those rows were already matched.",
    );
    expect(confirmNotice({ matched: [pair(2)], skipped: [already] }, label).toast).toBe(
      "Matched 1. 1 was already matched.",
    );
  });
  it("lists each skipped pair on screen", () => {
    const out = confirmNotice(
      {
        matched: [pair(1)],
        skipped: [
          { ...pair(2), reason: "already_this_pair" },
          { ...pair(3), reason: "already_this_pair" },
          { ...pair(4), reason: "row_already_matched" },
        ],
      },
      label,
    );
    expect(out.toast).toBeNull();
    expect(out.notice).toEqual({
      headline: "Matched 1. 2 were already matched. 1 was not matched:",
      items: ["$25.00, bank row of Mar 8, 2001: that row is already matched."],
    });
  });
  it("says when nothing was matched, with every reason", () => {
    const out = confirmNotice(
      {
        matched: [],
        skipped: [
          { ...pair(1), reason: "row_gone" },
          { ...pair(2), reason: "entry_unavailable" },
          { ...pair(3), reason: "no_longer_clear" },
        ],
      },
      () => "X",
    );
    expect(out.notice).toEqual({
      headline: "Nothing was matched. 3 were not matched:",
      items: [
        "X: that bank row is no longer there.",
        "X: that entry is already matched elsewhere, or was changed or deleted.",
        "X: no longer a clear match; use Match on that row.",
      ],
    });
  });
});

describe("confirmFailure", () => {
  it("knows a session that is no longer open", () => {
    const gone = { message: SESSION_GONE_MESSAGE, sessionGone: true };
    expect(confirmFailure(409, { code: "session_not_open" })).toEqual(gone);
    expect(confirmFailure(404, {})).toEqual(gone);
  });
  it("passes on try-again, and never a raw error otherwise", () => {
    expect(confirmFailure(409, { code: "try_again", error: "Try again." }).message).toBe("Try again.");
    expect(confirmFailure(403, { error: "Forbidden" }).message).toBe(NO_PERMISSION_MESSAGE);
    expect(confirmFailure(500, { error: "boom" }).message).toBe(UNKNOWN_FAILURE_MESSAGE);
    expect(confirmFailure(400, { error: "bad" }).message).toBe(UNKNOWN_FAILURE_MESSAGE);
  });
});
