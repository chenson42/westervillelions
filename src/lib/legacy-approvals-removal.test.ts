/** DECISION-130: the Approvals screen and its routes are gone; old links redirect. */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

describe("removed surfaces", () => {
  it.each([
    "src/app/(dashboard)/admin/ledger/approvals",
    "src/app/api/admin/ledger/transactions/[id]/approve",
    "src/app/api/admin/ledger/transactions/[id]/reject",
    "src/app/api/admin/ledger/transactions/[id]/cosign",
  ])("%s no longer exists (the route 404s)", (rel) => {
    expect(existsSync(join(ROOT, rel))).toBe(false);
  });
});

describe("next.config.ts redirects", () => {
  const src = readFileSync(join(ROOT, "next.config.ts"), "utf8");
  for (const source of ["/admin/ledger/approvals", "/admin/ledger/approvals/:path*"]) {
    it(`${source} is a temporary (307) redirect to /admin/ledger`, () => {
      const at = src.indexOf(`source: "${source}"`);
      expect(at).toBeGreaterThan(-1);
      const block = src.slice(at, src.indexOf("}", at));
      expect(block).toContain('destination: "/admin/ledger"');
      expect(block).toContain("permanent: false");
    });
  }
});
