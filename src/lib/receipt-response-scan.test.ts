/**
 * DECISION-132 / R5 duplication scan: the streamed-receipt Response is built by
 * `receiptResponse()` (src/lib/receipt-storage/index.ts). The routes below still
 * carry their own copy and are on the backlog (B-231); the list must only shrink.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const API = path.resolve(__dirname, "..", "app", "api");

/** Routes that still call receiptBytesToBodyInit() themselves (B-231 empties this). */
const ALLOWLIST = [
  "admin/ledger/transactions/[id]/receipt/route.ts",
  "admin/ledger/acknowledgments/[id]/letter/route.ts",
];

const REIMBURSEMENT_RECEIPT_ROUTES = [
  "members/reimbursements/[id]/receipt/route.ts",
  "members/reimbursements/[id]/receipts/[receiptId]/route.ts",
  "admin/ledger/reimbursements/[id]/receipt/route.ts",
  "admin/ledger/reimbursements/[id]/receipts/[receiptId]/route.ts",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}
const stripComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

const files = walk(API).map((f) => ({
  file: path.relative(API, f).split(path.sep).join("/"),
  code: stripComments(readFileSync(f, "utf8")),
}));

describe("receiptResponse() duplication scan", () => {
  it("no route calls receiptBytesToBodyInit( except the allowlisted two", () => {
    const offenders = files
      .filter((f) => /receiptBytesToBodyInit\(/.test(f.code) && !ALLOWLIST.includes(f.file))
      .map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("the allowlist entries are still dirty (stale-entry guard)", () => {
    for (const name of ALLOWLIST) {
      const f = files.find((x) => x.file === name);
      expect(f, `${name} exists`).toBeTruthy();
      expect(/receiptBytesToBodyInit\(/.test(f!.code), `${name} still has its own copy`).toBe(true);
    }
  });

  it("the four reimbursement receipt routes use receiptResponse", () => {
    for (const name of REIMBURSEMENT_RECEIPT_ROUTES) {
      const f = files.find((x) => x.file === name);
      expect(f, `${name} exists`).toBeTruthy();
      expect(f!.code).toMatch(/receiptResponse\(/);
    }
  });
});
