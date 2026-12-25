import { formatCalendarDate } from "@/lib/format-date";
import type { OutstandingItem, OutstandingSummary } from "@/lib/reconciliation-outstanding";

function formatDollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function describe(item: OutstandingItem): string {
  const who = item.party || item.memo || "";
  const check = item.checkNumber ? `Check ${item.checkNumber}` : "";
  return [who, check].filter(Boolean).join(" · ") || "—";
}

function ItemList({ title, items, totalCents, emptyText }: {
  title: string;
  items: OutstandingItem[];
  totalCents: number;
  emptyText: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-2">
        <h3 className="text-sm font-semibold text-gray-900">
          {title} <span className="font-normal text-gray-500">({items.length})</span>
        </h3>
        <span className="text-sm font-semibold tabular-nums">{formatDollars(totalCents)}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4 px-3 py-2 text-sm">
              <div className="min-w-0 text-gray-700">
                <span className="tabular-nums">{formatCalendarDate(item.txnDate)}</span>
                {" · "}
                <span className="truncate">{describe(item)}</span>
                {item.fromEarlierPeriod && (
                  <span className="ml-2 inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold px-2 py-0.5">
                    From an earlier month
                  </span>
                )}
              </div>
              <span className="shrink-0 font-semibold tabular-nums">{formatDollars(item.amountCents)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The book side of the reconciliation (2026-12-03): entries recorded on this
 * bank account, dated on or before the statement's last day, that no bank row
 * has cleared. Read-only; nothing here blocks Close (the tie-out is still
 * bank-driven). Fed by summarizeOutstanding() over the Match picker's list.
 */
export default function ReconciliationOutstandingPanel({
  summary,
  closingBalanceCents,
  periodEndLabel,
  loadedThroughLabel = null,
}: {
  summary: OutstandingSummary;
  closingBalanceCents: number | null;
  periodEndLabel: string;
  /** Set on an open session with rows: how far the bank activity goes. */
  loadedThroughLabel?: string | null;
}) {
  return (
    <section className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <div className="p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            Recorded in the books, not on this statement
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Entries on this account dated on or before {periodEndLabel} that no bank row has
            cleared. A deposit usually appears on next month&rsquo;s statement; one still here
            after a month may never have been deposited, or may have been recorded twice.
          </p>
          {loadedThroughLabel && (
            <p className="mt-1 text-sm text-gray-600">
              {`Bank activity is loaded through ${loadedThroughLabel}. Entries newer than that will look outstanding.`}
            </p>
          )}
        </div>

        <ItemList
          title="Deposits in transit"
          items={summary.depositsInTransit}
          totalCents={summary.depositsInTransitCents}
          emptyText="None. Every deposit recorded through this date is on a bank statement."
        />
        <ItemList
          title="Outstanding payments"
          items={summary.outstandingPayments}
          totalCents={summary.outstandingPaymentsCents}
          emptyText="None. Every payment recorded through this date has cleared the bank."
        />

        {closingBalanceCents === null || summary.adjustedBankBalanceCents === null ? (
          <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
            Enter the statement closing balance to see the balance the books should show.
          </p>
        ) : (
          <dl className="rounded-lg bg-gray-50 px-4 py-3 text-sm space-y-1">
            <div className="flex justify-between">
              <dt className="text-gray-600">Statement closing balance</dt>
              <dd className="tabular-nums">{formatDollars(closingBalanceCents)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-600">+ Deposits in transit</dt>
              <dd className="tabular-nums">{formatDollars(summary.depositsInTransitCents)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-gray-600">&minus; Outstanding payments</dt>
              <dd className="tabular-nums">{formatDollars(summary.outstandingPaymentsCents)}</dd>
            </div>
            <div className="flex justify-between border-t border-gray-200 pt-1 font-semibold text-gray-900">
              <dt>Balance the books should show</dt>
              <dd className="tabular-nums">{formatDollars(summary.adjustedBankBalanceCents)}</dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}
