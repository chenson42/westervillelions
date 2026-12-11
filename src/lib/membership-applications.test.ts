import { describe, it, expect } from "vitest";
import {
  APPLICATION_STATUS_TABS,
  applicationDisplayStatus,
  isApplicationAction,
  isApplicationTab,
} from "./membership-applications";

describe("applicationDisplayStatus", () => {
  it("pending and rejected ignore the member row", () => {
    expect(applicationDisplayStatus("pending", null)).toBe("pending");
    expect(applicationDisplayStatus("pending", "active")).toBe("pending");
    expect(applicationDisplayStatus("rejected", "prospective")).toBe("rejected");
  });

  it("an approval whose member is still prospective shows Prospective, not Approved", () => {
    expect(applicationDisplayStatus("approved", "prospective")).toBe("prospective");
  });

  it("an inducted prospect turns into Approved with no stored change", () => {
    expect(applicationDisplayStatus("approved", "active")).toBe("approved");
  });

  it("an approval with an ended member, or no matching member, shows Approved", () => {
    expect(applicationDisplayStatus("approved", "ended")).toBe("approved");
    expect(applicationDisplayStatus("approved", null)).toBe("approved");
  });
});

describe("tabs and actions", () => {
  it("offers a Prospective tab between Pending and Approved", () => {
    expect(APPLICATION_STATUS_TABS.map((t) => t.value)).toEqual([
      "pending",
      "prospective",
      "approved",
      "rejected",
      "all",
    ]);
  });

  it("rejects an unknown tab or action", () => {
    expect(isApplicationTab("prospective")).toBe(true);
    expect(isApplicationTab("approved_prospective")).toBe(false);
    expect(isApplicationAction("approve_prospective")).toBe(true);
    expect(isApplicationAction("delete")).toBe(false);
    expect(isApplicationAction(undefined)).toBe(false);
  });
});
