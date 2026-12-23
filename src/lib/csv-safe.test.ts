import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { csvCellSafe } from "./csv-safe";

describe("csvCellSafe", () => {
  it.each(["=1+1", "+1", "-1", "@SUM(A1)"])("defuses %s", (value) => {
    expect(csvCellSafe(value).startsWith("\t")).toBe(true);
  });
});

describe("GET /api/admin/dues/export", () => {
  it("guards the columns members type themselves", () => {
    const source = readFileSync("src/app/api/admin/dues/export/route.ts", "utf8");
    expect(source).not.toMatch(/function csvCell/);
    for (const column of ["lastName", "firstName", "email"]) {
      expect(source).toContain(`csvCellSafe(m.${column})`);
    }
  });
});
