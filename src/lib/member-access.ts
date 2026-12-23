import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";

/**
 * May this signed-in user read other members' data (directory, groups,
 * private events)?
 *
 * `members.view` alone is not enough. Every new Google sign-in gets the
 * `member` role, which holds that key, so anyone with a Google account would
 * pass. The account must also be linked to a member record, or hold
 * `members.edit` (an administrator whose account is not linked).
 */
export async function canViewMemberData(
  user: { id?: string; memberId?: string | null } | null | undefined,
): Promise<boolean> {
  if (!user?.id) return false;
  if (!(await hasFeature(user.id, FEATURES.MEMBERS_VIEW))) return false;
  return Boolean(user.memberId) || hasFeature(user.id, FEATURES.MEMBERS_EDIT);
}
