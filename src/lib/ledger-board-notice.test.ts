import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { boardNoticeToast, exceedsNoticeThreshold, formatCentsUsd, type BoardNoticeResult } from "./ledger-board-notice";

describe("exceedsNoticeThreshold", () => {
  it("is strictly greater: equal does not notify, +1 does", () => {
    expect(exceedsNoticeThreshold(25000, 25000)).toBe(false);
    expect(exceedsNoticeThreshold(25001, 25000)).toBe(true);
    expect(exceedsNoticeThreshold(24999, 25000)).toBe(false);
  });
  it("a threshold of 0 notifies on one cent and never on zero", () => {
    expect(exceedsNoticeThreshold(1, 0)).toBe(true);
    expect(exceedsNoticeThreshold(0, 0)).toBe(false);
  });
});

describe("formatCentsUsd", () => {
  it("formats integer cents", () => {
    expect(formatCentsUsd(0)).toBe("$0.00");
    expect(formatCentsUsd(5)).toBe("$0.05");
    expect(formatCentsUsd(25001)).toBe("$250.01");
    expect(formatCentsUsd(123456789)).toBe("$1,234,567.89");
    expect(formatCentsUsd(-1050)).toBe("-$10.50");
  });
});

describe("boardNoticeToast", () => {
  const results: BoardNoticeResult[] = ["not_needed", "queued", "failed"];
  it("says nothing for not_needed, info for queued and a warning for failed", () => {
    expect(boardNoticeToast("not_needed")).toEqual({ level: "none", text: null });
    expect(boardNoticeToast("queued").level).toBe("info");
    expect(boardNoticeToast("failed").level).toBe("warning");
  });
  it("never says approved or delivered", () => {
    for (const r of results) {
      expect(boardNoticeToast(r).text ?? "").not.toMatch(/approved|delivered/i);
    }
  });
});

describe("carrier is client-safe", () => {
  it("imports nothing from the database or server modules", () => {
    const src = readFileSync(join(__dirname, "ledger-board-notice.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "");
    expect(src).not.toMatch(/from\s+["']@\/lib\/db/);
    expect(src).not.toMatch(/^import /m);
  });
});
