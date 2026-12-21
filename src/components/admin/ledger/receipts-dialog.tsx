"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  receiptHref,
  receiptLabel,
  type ReceiptRef,
} from "@/lib/reimbursement-receipts";

interface ReceiptsDialogProps {
  title: string;
  /** `/api/admin/ledger/reimbursements/<id>`: links never carry a storage key. */
  base: string;
  receipts: ReceiptRef[];
  /** The trigger element. */
  children: React.ReactNode;
}

/**
 * Lists every receipt of one reimbursement request. Each opens in a new tab
 * through the server proxy; an entry whose file is gone says so instead of
 * linking (DECISION-132).
 */
export default function ReceiptsDialog({ title, base, receipts, children }: ReceiptsDialogProps) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40 z-50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-1.5rem)] max-w-md max-h-[90vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Title className="text-lg font-semibold text-gray-900">{title}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-gray-500">
            Each receipt opens in a new tab.
          </Dialog.Description>
          <ReceiptsList base={base} receipts={receipts} />
          <div className="mt-6 flex justify-end">
            <Dialog.Close className="rounded-lg border border-gray-300 px-4 py-2 min-h-[44px] text-sm font-medium text-gray-700 hover:bg-gray-50 transition focus:outline-none focus:ring-2 focus:ring-lions-blue">
              Close
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ReceiptsList({ base, receipts }: { base: string; receipts: ReceiptRef[] }) {
  if (receipts.length === 0) {
    return (
      <div className="mt-4 bg-gray-50 rounded-2xl p-6 text-center text-sm text-gray-500">
        No receipts on this request.
      </div>
    );
  }
  return (
    <ul className="mt-4 space-y-2">
      {receipts.map((r, i) => (
        <li key={r.id ?? `legacy-${i}`}>
          {r.available ? (
            <a
              href={receiptHref(base, receipts, i)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] items-center rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-lions-blue hover:bg-lions-blue/5 transition focus:outline-none focus:ring-2 focus:ring-lions-blue"
            >
              {receiptLabel(i, receipts.length, r)}
            </a>
          ) : (
            <span className="flex min-h-[44px] items-center rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500">
              {receiptLabel(i, receipts.length, r)}: File not found
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
