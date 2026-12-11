// Membership applications — pure helpers (no DB calls; unit-testable).
//
// The stored application status is pending | approved | rejected. "Approve as
// Prospective" also stores `approved`, which made a prospect look fully
// approved (docs/work-log/2026-12-10-membership-application-approval.md).
// The status shown to admins is therefore DERIVED from the stored status plus
// the current status of the member record created from it, and is never
// stored: an inducted prospect turns into "Approved" with no extra write.

import type { MembershipStatus } from "@/lib/members";

export type ApplicationDisplayStatus = "pending" | "prospective" | "approved" | "rejected";

export const APPLICATION_STATUS_TABS: { value: ApplicationDisplayStatus | "all"; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "prospective", label: "Prospective" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

export const APPLICATION_STATUS_LABELS: Record<ApplicationDisplayStatus, string> = {
  pending: "Pending",
  prospective: "Prospective",
  approved: "Approved",
  rejected: "Rejected",
};

export function isApplicationTab(value: string): value is ApplicationDisplayStatus | "all" {
  return APPLICATION_STATUS_TABS.some((t) => t.value === value);
}

/**
 * @param storedStatus the application row's `status`
 * @param memberStatus the matched member's `membership_status`, or null when no
 *   member row matches the application's email (rejected, deleted, or email changed)
 */
export function applicationDisplayStatus(
  storedStatus: string,
  memberStatus: MembershipStatus | string | null
): ApplicationDisplayStatus {
  if (storedStatus === "pending") return "pending";
  if (storedStatus === "rejected") return "rejected";
  if (memberStatus === "prospective") return "prospective";
  return "approved";
}

export const APPLICATION_ACTIONS = ["approve", "approve_prospective", "reject"] as const;
export type ApplicationAction = (typeof APPLICATION_ACTIONS)[number];

export function isApplicationAction(value: unknown): value is ApplicationAction {
  return typeof value === "string" && (APPLICATION_ACTIONS as readonly string[]).includes(value);
}
