import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ReceiptsList } from "./receipts-dialog";
import type { ReceiptRef } from "@/lib/reimbursement-receipts";

const base = "/api/admin/ledger/reimbursements/r1";
const ref = (n: number, available = true): ReceiptRef => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  displayName: `lunch${n}.jpg`,
  sortOrder: n,
  available,
});

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("ReceiptsList", () => {
  it("lists Receipt k of N entries as new-tab links to the per-receipt route, never a key", () => {
    const html = renderToStaticMarkup(<ReceiptsList base={base} receipts={[ref(1), ref(2)]} />);
    expect(html).toContain("Receipt 1 of 2, lunch1.jpg");
    expect(html).toContain("Receipt 2 of 2, lunch2.jpg");
    expect(html).toContain(`href="${base}/receipts/00000000-0000-4000-8000-000000000002"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("receipts/" + "x");
  });

  it("renders File not found instead of a link for an unavailable ref", () => {
    const html = renderToStaticMarkup(<ReceiptsList base={base} receipts={[ref(1), ref(2, false)]} />);
    expect(html).toContain("File not found");
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("has an empty state", () => {
    expect(renderToStaticMarkup(<ReceiptsList base={base} receipts={[]} />)).toContain(
      "No receipts on this request.",
    );
  });
});

describe("receipt surfaces", () => {
  it("the admin table and the register choose their cell through receiptCellKind", () => {
    const table = read("src/app/(dashboard)/admin/ledger/reimbursements/page.tsx");
    const register = read("src/app/(dashboard)/admin/ledger/[fundSlug]/page.tsx");
    expect(table).toContain("receiptCellKind(receipts)");
    expect(table).toContain("Receipts ({receipts.length})");
    expect(register).toContain("receiptCellKind(receipts)");
    expect(register).toContain("listReceiptsForRequests(db");
  });

  it("PayReimbursementDialog shows the receipt count line", () => {
    const src = read("src/components/admin/ledger/pay-reimbursement-dialog.tsx");
    expect(src).toContain("receiptCountLabel(receiptCount)");
  });

  it("transaction-form passes the admin upload URL and environment capture to ReceiptFileInput", () => {
    const src = read("src/components/admin/ledger/transaction-form.tsx");
    expect(src).toContain('uploadUrl="/api/admin/ledger/transactions/upload"');
    expect(src).toContain('capture="environment"');
  });

  it("ReceiptFileInput takes a required uploadUrl and delegates to the shared client module", () => {
    const src = read("src/components/admin/ledger/receipt-file-input.tsx");
    expect(src).toMatch(/uploadUrl: string;/);
    expect(src).toContain("@/lib/receipt-upload-client");
    expect(src).not.toContain("createImageBitmap");
  });
});
