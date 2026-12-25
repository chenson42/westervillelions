/** X1: uploadResultText (design tests, node env). Invented data only. */

import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import ReconciliationCsvUpload, {
  uploadResultText,
  wrongAccountDescription,
} from "./reconciliation-csv-upload";
import type { UploadResponse } from "@/lib/reconciliation";

const base: UploadResponse = {
  sessionId: "s1",
  rowsInFile: 15,
  added: 3,
  alreadyLoaded: 12,
  markedNotInFile: 0,
  pendingNotLoaded: 0,
  olderFile: false,
  noneInPeriod: false,
  loadedThrough: "2001-03-09",
};
const text = (over: Partial<UploadResponse>) =>
  uploadResultText({ ...base, ...over }, "March 2001");

describe("uploadResultText", () => {
  it("empty file", () => {
    expect(text({ rowsInFile: 0, added: 0, alreadyLoaded: 0 })).toBe(
      "No transactions in this file.",
    );
  });
  it("added and already loaded", () => {
    expect(text({})).toBe("3 new rows added, 12 already loaded.");
    expect(text({ added: 1 })).toBe("1 new row added, 12 already loaded.");
  });
  it("nothing new", () => {
    expect(text({ added: 0 })).toBe("No new rows. Loaded through Mar 9.");
    expect(text({ added: 0, loadedThrough: null })).toBe("No new rows.");
  });
  it("marked rows", () => {
    expect(text({ markedNotInFile: 1 })).toContain("1 row is marked Not in the latest download.");
    expect(text({ markedNotInFile: 2 })).toContain(
      "2 rows are marked Not in the latest download.",
    );
  });
  it("pending rows, including a file of only pending rows", () => {
    expect(text({ pendingNotLoaded: 2 })).toContain(
      "2 pending rows were not loaded. They load once the bank posts them.",
    );
    expect(text({ rowsInFile: 0, added: 0, pendingNotLoaded: 1 })).toBe(
      "No new rows. Loaded through Mar 9. 1 pending row was not loaded. It loads once the bank posts it.",
    );
  });
  it("older file and nothing in the month", () => {
    expect(text({ olderFile: true })).toContain(
      "This file ends before what is already loaded, so it does not count as the latest download.",
    );
    expect(text({ noneInPeriod: true })).toContain(
      "None of the rows in this file are dated in March 2001.",
    );
  });
});

describe("upload card", () => {
  it("words both wrong-account reasons", () => {
    expect(wrongAccountDescription("account_digits", "Test Checking", "0000")).toBe(
      "The file name is for a different account than Test Checking (…0000). Load it only if you are sure this is the right file.",
    );
    expect(wrongAccountDescription("no_overlap", "Test Checking", null)).toContain(
      "None of the rows already loaded for these dates are in this file. It may be for a different account than Test Checking.",
    );
  });
  it("has a labelled file input and no one-per-session wording", () => {
    const html = renderToStaticMarkup(
      <ReconciliationCsvUpload
        sessionId="s1"
        accountName="Test Checking"
        accountLast4="0000"
        periodLabel="March 2001"
      />,
    );
    expect(html).toContain("Upload latest activity");
    expect(html).toContain('for="csv-upload-s1"');
    expect(html).not.toContain("per session");
  });
});
