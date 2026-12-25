/**
 * Book-side outstanding items for a reconciliation session (2026-12-03).
 *
 * The session page is driven by the bank file; this answers the other half
 * of a bank reconciliation: what is recorded in the books on this account,
 * dated on or before the statement's last day, that no bank row has cleared.
 * Income is a deposit in transit, an expense an outstanding payment (an
 * uncashed check, a pending debit). Items dated after the period are not
 * outstanding for this statement and are left out.
 *
 * Input is exactly getCandidateTransactionsForMatching()'s list (posted,
 * unreconciled, matched in no session, on this bank account), which the page
 * already loads for the Match picker: no new query. Pure and client-safe.
 */

export type OutstandingInput = {
  id: string;
  txnDate: string; // YYYY-MM-DD
  flow: string; // 'income' | 'expense'
  amountCents: number; // positive
  party: string | null;
  memo: string | null;
  checkNumber: string | null;
  paymentMethod: string | null;
};

export type OutstandingItem = OutstandingInput & {
  /** Dated before this statement's first day: outstanding for over a month. */
  fromEarlierPeriod: boolean;
};

export type OutstandingSummary = {
  depositsInTransit: OutstandingItem[];
  outstandingPayments: OutstandingItem[];
  depositsInTransitCents: number;
  outstandingPaymentsCents: number;
  /** Statement closing balance + deposits in transit − outstanding payments:
   *  the balance the books should show for this account at period end.
   *  null while the closing balance is blank. */
  adjustedBankBalanceCents: number | null;
};

export function summarizeOutstanding(
  candidates: OutstandingInput[],
  period: { start: string; end: string; closingBalanceCents: number | null },
): OutstandingSummary {
  const inScope = candidates
    .filter((c) => c.txnDate <= period.end)
    .map((c) => ({ ...c, fromEarlierPeriod: c.txnDate < period.start }))
    .sort((a, b) => a.txnDate.localeCompare(b.txnDate) || a.id.localeCompare(b.id));

  const depositsInTransit = inScope.filter((c) => c.flow !== "expense");
  const outstandingPayments = inScope.filter((c) => c.flow === "expense");
  const depositsInTransitCents = depositsInTransit.reduce((s, c) => s + c.amountCents, 0);
  const outstandingPaymentsCents = outstandingPayments.reduce((s, c) => s + c.amountCents, 0);

  return {
    depositsInTransit,
    outstandingPayments,
    depositsInTransitCents,
    outstandingPaymentsCents,
    adjustedBankBalanceCents:
      period.closingBalanceCents === null
        ? null
        : period.closingBalanceCents + depositsInTransitCents - outstandingPaymentsCents,
  };
}
