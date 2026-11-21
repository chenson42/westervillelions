/**
 * Large-payment notice (DECISION-130): the settings form and the Treasury guide
 * describe the threshold as "more than" (the code is strictly greater-than) and
 * never as an approval gate. Pins the copy so the old "at or above ... requires
 * board approval" wording cannot come back.
 */
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { DEFAULT_FUND_LABELS } from "@/lib/ledger-fund-labels";
import type { LedgerSettings } from "@/lib/db/schema";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import LedgerSettingsForm from "./ledger-settings-form";
import SettingsSection from "./guide/settings-section";

const settings = {
  disbApprovalThresholdCents: 25000,
  reserveWarnThresholdCents: 100000,
  holdingPeriodWarnDays: 30,
  treasurerBonded: false,
  philanthropyVisibility: "board",
} as unknown as LedgerSettings;

const text = (el: React.ReactElement) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&rsquo;/g, "'")
    .replace(/\s+/g, " ");

describe("ledger settings copy for the large payment notice", () => {
  it("should label the settings field as a notice threshold and say 'more than' - regression for the 'at or above' copy bug", () => {
    const t = text(<LedgerSettingsForm settings={settings} labels={DEFAULT_FUND_LABELS} />);

    expect(t).toContain("Large payment notice threshold (dollars)");
    expect(t).toContain("a payment of more than this amount");
  });

  it("should state that nothing waits for approval on the settings form", () => {
    const t = text(<LedgerSettingsForm settings={settings} labels={DEFAULT_FUND_LABELS} />);

    expect(t).toContain("Nothing waits for approval");
    expect(t).toContain("Set to 0 to email the board about every payment");
  });

  it("should not describe the threshold as an approval requirement on the settings form", () => {
    const t = text(<LedgerSettingsForm settings={settings} labels={DEFAULT_FUND_LABELS} />);

    expect(t).not.toMatch(/at or above/i);
    expect(t).not.toMatch(/requires? board approval/i);
    expect(t).not.toMatch(/approval threshold/i);
  });

  it("should describe the threshold as 'more than' and an email to board@ in the Treasury guide", () => {
    const t = text(<SettingsSection settings={null} labels={DEFAULT_FUND_LABELS} />);

    expect(t).toContain("Large payment notice threshold");
    expect(t).toContain("more than this amount");
    expect(t).toContain("Nothing waits for approval");
  });

  it("should not describe the threshold as an approval requirement in the Treasury guide", () => {
    const t = text(<SettingsSection settings={null} labels={DEFAULT_FUND_LABELS} />);

    expect(t).not.toMatch(/at or above/i);
    expect(t).not.toMatch(/requires? board approval/i);
  });
});
