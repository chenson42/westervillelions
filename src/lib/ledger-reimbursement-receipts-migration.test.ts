import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { ledgerReimbursementReceipts, ledgerReimbursements } from "@/lib/db/schema";

/**
 * Static guards for the receipts migration (DECISION-132). Migrations replay on every deploy,
 * so the backfill must never resurrect a removed receipt and must survive the legacy column's
 * later drop (B-229). Located by name, not number.
 */
const DIR = join(process.cwd(), "drizzle/migrations");
const file = readdirSync(DIR).find(
  (f) => f.endsWith(".sql") && f.includes("ledger_reimbursement_receipts"),
);

function sql(): string {
  return readFileSync(join(DIR, file as string), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n");
}

describe("ledger_reimbursement_receipts migration", () => {
  it("should exist", () => {
    expect(file).toBeDefined();
  });

  it("should create the table, unique index and FK idempotently with the short FK name", () => {
    const t = sql();
    expect(t).toMatch(/CREATE TABLE IF NOT EXISTS ledger_reimbursement_receipts/i);
    expect(t).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_reimb_receipts_reimb_key/i);
    expect(t).toMatch(
      /IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'ledger_reimb_receipts_reimbursement_fk'\)/i,
    );
    expect(t).toMatch(/ADD CONSTRAINT ledger_reimb_receipts_reimbursement_fk/i);
    const create = t.match(/CREATE TABLE IF NOT EXISTS[\s\S]*?\);/i)?.[0] ?? "";
    expect(create).not.toMatch(/REFERENCES/i);
  });

  it("should keep the schema.ts FK name identical to the migration's and under 64 chars", () => {
    const cfg = getTableConfig(ledgerReimbursementReceipts);
    const names = cfg.foreignKeys.map((f) => f.getName());
    expect(names).toEqual(["ledger_reimb_receipts_reimbursement_fk"]);
    expect(names[0].length).toBeLessThan(64);
    expect(cfg.indexes.map((i) => i.config.name)).toContain("ux_ledger_reimb_receipts_reimb_key");
  });

  it("should guard the backfill with a column-exists check on receipt_storage_key", () => {
    const t = sql();
    const guard = t.search(
      /IF EXISTS \(\s*SELECT 1 FROM information_schema\.columns[\s\S]*?column_name = 'receipt_storage_key'\s*\)\s*THEN/i,
    );
    expect(guard).toBeGreaterThan(-1);
    expect(t.indexOf("INSERT INTO ledger_reimbursement_receipts")).toBeGreaterThan(guard);
    expect(t.search(/ALTER COLUMN receipt_storage_key DROP NOT NULL/i)).toBeGreaterThan(guard);
  });

  it("should filter the backfill NOT EXISTS on reimbursement_id only, never storage_key — regression for a replay resurrecting a removed receipt", () => {
    const t = sql();
    const insert = t.match(/INSERT INTO ledger_reimbursement_receipts[\s\S]*?ON CONFLICT DO NOTHING;/i)?.[0] ?? "";
    const sub = insert.match(/NOT EXISTS\s*\(([\s\S]*?)\)\s*ON CONFLICT/i)?.[1] ?? "";
    expect(sub).toMatch(/x\.reimbursement_id\s*=\s*r\.id/i);
    expect(sub).not.toMatch(/storage_key/i);
  });

  it("should drop NOT NULL on the legacy column and never DROP COLUMN", () => {
    const t = sql();
    expect(t).toMatch(/ALTER COLUMN receipt_storage_key DROP NOT NULL/i);
    expect(t).not.toMatch(/DROP COLUMN/i);
    expect(getTableConfig(ledgerReimbursements).columns.find((c) => c.name === "receipt_storage_key")?.notNull).toBe(false);
  });

  it("should have no unguarded CREATE or ALTER ... ADD", () => {
    const t = sql();
    for (const m of t.match(/CREATE (UNIQUE )?(TABLE|INDEX)[^;]*/gi) ?? []) {
      expect(m).toMatch(/IF NOT EXISTS/i);
    }
    const adds = t.match(/ADD (CONSTRAINT|COLUMN)/gi) ?? [];
    expect(adds).toHaveLength(1);
    expect(t.indexOf("pg_constraint")).toBeLessThan(t.search(/ADD CONSTRAINT/i));
  });
});
