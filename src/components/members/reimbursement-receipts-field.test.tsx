/** Static render (node env, no jsdom) plus source scans for the member receipts field and form. */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ReimbursementReceiptsField from "./reimbursement-receipts-field";
import { ReimbursementSubmitForm } from "./reimbursement-form";

const fieldSrc = readFileSync(join(__dirname, "reimbursement-receipts-field.tsx"), "utf8");
const formSrc = readFileSync(join(__dirname, "reimbursement-form.tsx"), "utf8");

describe("ReimbursementReceiptsField", () => {
  const html = renderToStaticMarkup(
    <ReimbursementReceiptsField onChange={() => {}} resetSignal={0} />,
  );

  it("renders a multiple file input that accepts .heic and has no capture attribute", () => {
    expect(html).toContain("multiple");
    expect(html).toContain(".heic");
    expect(html).not.toContain("capture");
  });

  it("shows the empty state and the honest size wording", () => {
    expect(html).toContain("No receipts attached yet.");
    expect(html).toContain("a PDF must be under 4 MB");
  });

  it("rows carry 44px Retry and Remove buttons and role=alert errors, with an aria-live list", () => {
    expect(fieldSrc).toContain("min-h-[44px] min-w-[44px]");
    expect(fieldSrc).toContain('role="alert"');
    expect(fieldSrc).toContain('aria-live="polite"');
  });

  it("uploads one file at a time through nextToUpload and aborts on Remove", () => {
    expect(fieldSrc).toContain("nextToUpload(state)");
    expect(fieldSrc).toContain("controllers.current.get(entry.localId)?.abort()");
  });
});

describe("ReimbursementSubmitForm", () => {
  it("disables Submit until a receipt is ready and says why", () => {
    const html = renderToStaticMarkup(<ReimbursementSubmitForm />);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(html).toContain("Attach at least one receipt.");
  });

  it("submits receiptStorageKeys in attach order and never the legacy field", () => {
    expect(formSrc).toContain("receiptStorageKeys: receipts.keys");
    expect(formSrc).not.toMatch(/receiptStorageKey\b(?!s)/);
    expect(formSrc).toContain("SubmitReimbursementRequest");
  });

  it("keeps the uploaded keys on a failed POST and resets the field only on success", () => {
    const failIdx = formSrc.indexOf("catch (err)");
    const resetIdx = formSrc.indexOf("setResetSignal");
    expect(resetIdx).toBeGreaterThan(-1);
    expect(resetIdx).toBeLessThan(failIdx);
    expect(formSrc).not.toContain("members/reimbursements/upload");
  });
});

describe("member components do not import admin components", () => {
  it("nothing under components/members imports from components/admin", () => {
    const dir = __dirname;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (!statSync(p).isFile() || /\.test\./.test(name)) continue;
      expect(readFileSync(p, "utf8"), name).not.toMatch(/components\/admin/);
    }
  });
});
