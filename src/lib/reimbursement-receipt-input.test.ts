import { describe, it, expect } from "vitest";
import { parseReceiptKeysInput } from "./reimbursement-receipt-input";

const key = (n: number) =>
  `receipts/${String(n).padStart(8, "0")}-1111-1111-1111-111111111111/r${n}.pdf`;
const keys = (n: number) => Array.from({ length: n }, (_, i) => key(i + 1));

describe("parseReceiptKeysInput", () => {
  it("accepts 1 and 20 valid keys in order", () => {
    expect(parseReceiptKeysInput({ receiptStorageKeys: keys(1) }, { required: true })).toEqual({ ok: true, keys: keys(1) });
    expect(parseReceiptKeysInput({ receiptStorageKeys: keys(20) }, { required: true })).toEqual({ ok: true, keys: keys(20) });
  });

  it("rejects an empty array with 'Attach at least one receipt.'", () => {
    expect(parseReceiptKeysInput({ receiptStorageKeys: [] }, { required: false })).toEqual({
      ok: false,
      error: "Attach at least one receipt.",
    });
  });

  it("rejects 21 keys with the 20-receipt message, and rejects a 10,000-element array on length alone (no element is inspected)", () => {
    const r = parseReceiptKeysInput({ receiptStorageKeys: keys(21) }, { required: true });
    expect(r).toEqual({
      ok: false,
      error: "You can attach up to 20 receipts per request. Submit these, then start another request.",
    });
    let touched = 0;
    const huge = new Proxy(new Array(10_000).fill(0), {
      get(t, p, rcv) {
        if (typeof p === "string" && /^\d+$/.test(p)) touched++;
        return Reflect.get(t, p, rcv);
      },
    });
    const big = parseReceiptKeysInput({ receiptStorageKeys: huge }, { required: true });
    expect(big.ok).toBe(false);
    expect(touched).toBe(0);
  });

  it("rejects a non-array receiptStorageKeys", () => {
    expect(parseReceiptKeysInput({ receiptStorageKeys: key(1) }, { required: true })).toEqual({
      ok: false,
      error: "receiptStorageKeys must be a list",
    });
  });

  it("rejects a non-string element and a key failing RECEIPT_KEY_REGEX", () => {
    expect(parseReceiptKeysInput({ receiptStorageKeys: [key(1), 5] }, { required: true }).ok).toBe(false);
    expect(parseReceiptKeysInput({ receiptStorageKeys: ["../etc/passwd"] }, { required: true }).ok).toBe(false);
  });

  it("rejects an in-array duplicate", () => {
    expect(parseReceiptKeysInput({ receiptStorageKeys: [key(1), key(1)] }, { required: true })).toEqual({
      ok: false,
      error: "The same receipt was attached twice. Remove one.",
    });
  });

  it("accepts the legacy single receiptStorageKey string as a one-element list (stale-tab compat)", () => {
    expect(parseReceiptKeysInput({ receiptStorageKey: key(1) }, { required: true })).toEqual({ ok: true, keys: [key(1)] });
  });

  it("rejects an array on the legacy field name", () => {
    expect(parseReceiptKeysInput({ receiptStorageKey: [key(1)] }, { required: true })).toEqual({
      ok: false,
      error: "receiptStorageKey must be a single key; use receiptStorageKeys for several",
    });
  });

  it("when both fields are present the array wins even if the legacy value is malformed", () => {
    expect(
      parseReceiptKeysInput({ receiptStorageKeys: [key(2)], receiptStorageKey: { bad: true } }, { required: true }),
    ).toEqual({ ok: true, keys: [key(2)] });
  });

  it("required: true rejects a body with neither field; required: false returns keys: null", () => {
    expect(parseReceiptKeysInput({}, { required: true })).toEqual({ ok: false, error: "Attach at least one receipt." });
    expect(parseReceiptKeysInput({}, { required: false })).toEqual({ ok: true, keys: null });
  });
});
