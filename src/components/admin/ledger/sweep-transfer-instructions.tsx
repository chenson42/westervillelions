"use client";

import CopyableAmount from "@/components/members/copyable-amount";
import type { SweepBankTransfer } from "@/lib/ledger-sweep";

/**
 * The bank transfer the treasurer makes after a sweep posts. Everything printed
 * comes from `describeBankTransfer`; nothing about a person or an entry's notes is ever shown.
 */
export default function SweepTransferInstructions({
  transfer,
  className,
}: {
  transfer: SweepBankTransfer;
  className?: string;
}) {
  return (
    <section
      aria-label="Bank transfer to make"
      data-testid="sweep-transfer-instructions"
      className={`rounded-2xl bg-lions-blue/5 p-4 space-y-3 ${className ?? ""}`}
    >
      <h3 className="text-base font-semibold text-gray-900">{transfer.headline}</h3>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        {transfer.rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-gray-500">{row.label}</dt>
            <dd className="font-semibold text-gray-900 break-words tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
        {transfer.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <CopyableAmount
        value="Copy amount"
        copyText={transfer.copyText}
        className="min-h-[44px] inline-flex items-center border-2 border-lions-blue text-lions-blue rounded-lg font-semibold !px-4 !mx-0"
      />
    </section>
  );
}
