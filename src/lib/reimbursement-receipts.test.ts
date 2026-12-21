import { describe, it, expect } from "vitest";
import {
  MAX_RECEIPTS_PER_REQUEST,
  receiptCellKind,
  receiptCountLabel,
  receiptDisplayName,
  receiptHref,
  receiptLabel,
  receiptsEmailLine,
  type ReceiptRef,
} from "./reimbursement-receipts";

const ref = (id: string | null, displayName = "a.pdf", sortOrder = 0): ReceiptRef => ({
  id,
  displayName,
  sortOrder,
  available: true,
});

describe("reimbursement-receipts carrier", () => {
  it("receiptDisplayName takes the last key segment and falls back to 'receipt' for an empty one", () => {
    expect(receiptDisplayName("receipts/11111111-1111-1111-1111-111111111111/lunch.jpg")).toBe("lunch.jpg");
    expect(receiptDisplayName("receipts/x/")).toBe("receipt");
    expect(receiptDisplayName("")).toBe("receipt");
  });

  it("receiptLabel reads 'Receipt 2 of 10, name.jpg'", () => {
    expect(receiptLabel(1, 10, { displayName: "name.jpg" })).toBe("Receipt 2 of 10, name.jpg");
  });

  it("receiptCountLabel is singular for 1 and plural otherwise", () => {
    expect(receiptCountLabel(1)).toBe("1 receipt attached");
    expect(receiptCountLabel(10)).toBe("10 receipts attached");
    expect(receiptCountLabel(0)).toBe("0 receipts attached");
  });

  it("receiptsEmailLine reads 'Receipts: 3 attached' for 3 and 'Receipts: 1 attached' for 1", () => {
    expect(receiptsEmailLine(3)).toBe("Receipts: 3 attached");
    expect(receiptsEmailLine(1)).toBe("Receipts: 1 attached");
  });

  it("receiptCellKind is none/single/multiple for 0/1/many", () => {
    expect(receiptCellKind([])).toBe("none");
    expect(receiptCellKind([ref("r1")])).toBe("single");
    expect(receiptCellKind([ref("r1"), ref("r2")])).toBe("multiple");
  });

  it("receiptHref uses /receipt for a single ref (including the synthetic id-null ref) and /receipts/<id> for several", () => {
    const base = "/api/members/reimbursements/q-1";
    expect(receiptHref(base, [ref("r1")], 0)).toBe(`${base}/receipt`);
    expect(receiptHref(base, [ref(null)], 0)).toBe(`${base}/receipt`);
    expect(receiptHref(base, [ref("r1"), ref("r2")], 1)).toBe(`${base}/receipts/r2`);
  });

  it("MAX_RECEIPTS_PER_REQUEST is 20", () => {
    expect(MAX_RECEIPTS_PER_REQUEST).toBe(20);
  });
});
