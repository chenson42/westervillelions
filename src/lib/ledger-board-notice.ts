/**
 * Client-safe carrier for the large-payment board notice (DECISION-130).
 *
 * No database or server import lives here: the transaction form, the sweep
 * builder and the pay-reimbursement dialog import `BoardNoticeResult` and
 * `boardNoticeToast`, and the sweep preview imports `exceedsNoticeThreshold`.
 *
 * `exceedsNoticeThreshold` is the ONE place the threshold comparison is
 * written. Strictly greater: an amount equal to the threshold does not notify,
 * and a threshold of 0 notifies on every payment of at least one cent.
 */

/** What the notifier did. Never persisted: nothing records that a notice was sent. */
export type BoardNoticeResult = "not_needed" | "queued" | "failed";

export function exceedsNoticeThreshold(amountCents: number, thresholdCents: number): boolean {
  return amountCents > thresholdCents;
}

/** `$1,234.56` from integer cents. Used by the notice subject and body. */
export function formatCentsUsd(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rem = (abs % 100).toString().padStart(2, "0");
  return `${negative ? "-" : ""}$${dollars}.${rem}`;
}

/**
 * The one copy table for what the recorder is told. `queued` never says
 * "delivered" (a blocked non-production send is still `queued`).
 */
export function boardNoticeToast(result: BoardNoticeResult): {
  level: "none" | "info" | "warning";
  text: string | null;
} {
  switch (result) {
    case "queued":
      return { level: "info", text: "The board has been emailed about this large payment." };
    case "failed":
      return {
        level: "warning",
        text: "Recorded, but the board notice could not be queued. Please tell the board about this payment directly.",
      };
    case "not_needed":
      return { level: "none", text: null };
    default: {
      const never: never = result;
      return never;
    }
  }
}
