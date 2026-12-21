import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement } from "react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import SweepTransferInstructions from "./sweep-transfer-instructions";
import CopyableAmount from "@/components/members/copyable-amount";
import { describeBankTransfer } from "@/lib/ledger-sweep";

const transfer = describeBankTransfer({
  totalCents: 91600,
  count: 2,
  sweepDate: "2026-12-21",
  fromLabel: "Club Checking (…1234)",
  toLabel: "Foundation Checking (…5678)",
});

function findCopy(node: unknown): ReactElement<{ value: string; copyText?: string }> | null {
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<{ children?: unknown; value?: string; copyText?: string }>;
  if (el.type === CopyableAmount) return el as ReactElement<{ value: string; copyText?: string }>;
  const kids = el.props?.children;
  for (const k of Array.isArray(kids) ? kids : [kids]) {
    const hit = findCopy(k);
    if (hit) return hit;
  }
  return null;
}

describe("SweepTransferInstructions", () => {
  it("renders the five rows, both steps, the headline and the copy control", () => {
    const html = renderToStaticMarkup(<SweepTransferInstructions transfer={transfer} />);
    for (const row of transfer.rows) {
      expect(html).toContain(`>${row.label}<`);
      expect(html).toContain(row.value.replace(/&/g, "&amp;"));
    }
    for (const step of transfer.steps) expect(html).toContain(step.replace(/'/g, "&#x27;"));
    expect(html).toContain("Transfer $916.00 for 2 gifts");
    expect(html).toContain("Copy amount");
    expect(html).toContain("rounded-2xl");
    expect(html).not.toContain("rounded-full");
  });

  it("stacks to one column below sm and breaks long values", () => {
    const html = renderToStaticMarkup(<SweepTransferInstructions transfer={transfer} />);
    expect(html).toContain("grid-cols-1");
    expect(html).toContain("sm:grid-cols-");
    expect(html).toContain("break-words");
  });

  it("the copy control copies the plain amount only", async () => {
    const tree = SweepTransferInstructions({ transfer });
    const copy = findCopy(tree);
    expect(copy?.props.value).toBe("Copy amount");
    expect(copy?.props.copyText).toBe("916.00");
  });

  it("shows nothing but what describeBankTransfer returns (no party, memo or donor wording)", () => {
    const src = readFileSync(join(__dirname, "sweep-transfer-instructions.tsx"), "utf8");
    expect(src).not.toMatch(/party|memo|donor/i);
  });
});

describe("CopyableAmount copyText", () => {
  function click(props: { value: string; copyText?: string }) {
    const el = CopyableAmount(props) as ReactElement<{ onClick: () => Promise<void>; title: string }>;
    return el;
  }

  it("copies the value by default", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const el = click({ value: "$12.00" });
    await el.props.onClick();
    expect(writeText).toHaveBeenCalledWith("$12.00");
    expect(el.props.title).toBe("Copy $12.00");
    vi.unstubAllGlobals();
  });

  it("copies the override, and the toast and title name what was copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const el = click({ value: "Copy amount", copyText: "1234.56" });
    await el.props.onClick();
    expect(writeText).toHaveBeenCalledWith("1234.56");
    expect(toast.success).toHaveBeenCalledWith("Copied 1234.56");
    expect(el.props.title).toBe("Copy 1234.56");
    vi.unstubAllGlobals();
  });
});
