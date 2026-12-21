/**
 * DECISION-132 source scan (precedent: fund-name-literal-scan.test.ts): the
 * deprecated `ledger_reimbursements.receipt_storage_key` column and the child
 * table `ledger_reimbursement_receipts` are touched ONLY by the reader/writer
 * module and the schema. Routes and pages never query the child table and never
 * read the legacy column (B-229 drops it).
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SRC = path.resolve(__dirname, "..");

/** Files allowed to name the legacy column / child table. Each entry needs a reason. */
const ALLOWED: Record<string, string> = {
  "lib/ledger-reimbursement-receipts.ts": "the one reader/writer module (DECISION-132)",
  "lib/db/schema.ts": "the schema declares both",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

/** Remove block and line comments (a `//` right after `:` is a URL, kept). */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

const rel = (f: string) => path.relative(SRC, f).split(path.sep).join("/");
const files = walk(SRC).map((f) => ({ file: rel(f), code: stripComments(readFileSync(f, "utf8")) }));

const LEGACY = (code: string) =>
  /ledgerReimbursements\.receiptStorageKey/.test(code) ||
  /ledger_reimbursements[^;`]*receipt_storage_key/.test(code);
const CHILD = (code: string) => /\bledgerReimbursementReceipts\b/.test(code);

describe("reimbursement receipts source scan (DECISION-132)", () => {
  it("no file outside the reader module and db/schema.ts reads the legacy receipt_storage_key column of a reimbursement", () => {
    const offenders = files.filter((f) => !(f.file in ALLOWED) && LEGACY(f.code)).map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("only the reader module and db/schema.ts import ledgerReimbursementReceipts (routes and pages never query the child table)", () => {
    const offenders = files.filter((f) => !(f.file in ALLOWED) && CHILD(f.code)).map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("the allowlist entries are still dirty (stale-entry guard)", () => {
    for (const name of Object.keys(ALLOWED)) {
      const f = files.find((x) => x.file === name);
      expect(f, `${name} exists`).toBeTruthy();
      expect(LEGACY(f!.code) || CHILD(f!.code), `${name} still names the column or table`).toBe(true);
    }
  });
});
