import { describe, it, expect } from "vitest";
import type { SQL } from "drizzle-orm";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import { lockDecisionGroup } from "./ledger-board-decision";

const dialect = new PgDialect();
const root = join(__dirname);
const strip = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("module boundaries", () => {
  const src = strip(readFileSync(join(root, "ledger-board-decision.ts"), "utf8"));
  it("has no runtime @/lib/db import", () => {
    const runtime = src.split("\n").filter((l) => /from\s+["']@\/lib\/db["']/.test(l) && !/^\s*import\s+type\b/.test(l));
    expect(runtime).toEqual([]);
  });
  it("no longer carries the board-decision predicates (DECISION-130)", () => {
    expect(src).not.toContain("boardDecisionPredicate");
    expect(src).not.toContain("boardApprovalPredicate");
    expect(src).not.toContain("approvedAt");
  });
});

describe("lockDecisionGroup", () => {
  function fakeTx(rows: { id: string }[]) {
    const seen: { where?: SQL; orderBy?: unknown; mode?: string } = {};
    const chain = {
      from: () => chain,
      where: (w: SQL) => {
        seen.where = w;
        return chain;
      },
      orderBy: (o: unknown) => {
        seen.orderBy = o;
        return chain;
      },
      for: (mode: string) => {
        seen.mode = mode;
        return Promise.resolve(rows);
      },
    };
    return { tx: { select: () => chain } as never, seen };
  }
  const ID = "11111111-1111-4111-8111-111111111111";

  it('"update" calls .for("update")', async () => {
    const { tx, seen } = fakeTx([{ id: ID }]);
    await lockDecisionGroup(tx, ID, "update");
    expect(seen.mode).toBe("update");
  });
  it('"share" calls .for("share")', async () => {
    const { tx, seen } = fakeTx([{ id: ID }]);
    await lockDecisionGroup(tx, ID, "share");
    expect(seen.mode).toBe("share");
  });
  it("orders by id", async () => {
    const { tx, seen } = fakeTx([]);
    await lockDecisionGroup(tx, ID, "share");
    const r = dialect.sqlToQuery(seen.orderBy as SQL);
    expect(r.sql.toLowerCase()).toMatch(/"id" asc/);
  });
  it("renders id = ... OR transfer_group_id = (select transfer_group_id ...)", async () => {
    const { tx, seen } = fakeTx([]);
    await lockDecisionGroup(tx, ID, "update");
    const r = dialect.sqlToQuery(seen.where as SQL);
    const text = r.sql.toLowerCase();
    expect(text).toContain('"id" = $');
    expect(text).toContain(" or ");
    expect(text).toContain('"transfer_group_id" = (select transfer_group_id from ledger_transactions where id = $');
    expect(r.params).toContain(ID);
  });
  it("also matches a batch's copies through sweep_leg_txn_id", async () => {
    const { tx, seen } = fakeTx([]);
    await lockDecisionGroup(tx, ID, "update");
    const text = dialect.sqlToQuery(seen.where as SQL).sql.toLowerCase();
    expect(text).toContain('"sweep_leg_txn_id" = $');
  });
  it("issues exactly one select statement", async () => {
    let selects = 0;
    const chain: Record<string, unknown> = {};
    chain.from = () => chain;
    chain.where = () => chain;
    chain.orderBy = () => chain;
    chain.for = () => Promise.resolve([]);
    const tx = {
      select: () => {
        selects += 1;
        return chain;
      },
    } as never;
    await lockDecisionGroup(tx, ID, "update");
    await lockDecisionGroup(tx, ID, "share");
    expect(selects).toBe(2);
  });
  it("returns the locked rows in the order the database gave them", async () => {
    const rows = [{ id: "a" }, { id: "b" }];
    const { tx } = fakeTx(rows);
    expect(await lockDecisionGroup(tx, ID, "share")).toEqual(rows);
  });
});

describe("no lockDecisionPair remains", () => {
  it("is absent from every non-test source file", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name)) {
          if (strip(readFileSync(full, "utf8")).includes("lockDecisionPair")) hits.push(full);
        }
      }
    };
    walk(join(root, ".."));
    expect(hits).toEqual([]);
  });
});
