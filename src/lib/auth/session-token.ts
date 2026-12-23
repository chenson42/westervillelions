import type { JWT } from "next-auth/jwt";
import { clearUserPermissionCache, getAccountState, type AccountState } from "@/lib/permissions-server";

/**
 * Bring a session token up to date with the account it belongs to.
 *
 * Runs on every session read. The token used to be filled once at sign-in and
 * then trusted for its 30 rolling days, so a suspended or demoted user kept
 * their access until they signed out. Now it follows getAccountState(), which
 * is at most 60 seconds old.
 *
 * Returns null to end the session: the account is suspended or gone, or its
 * password changed after this session began. If the database cannot be read
 * the token is returned as it was, so an outage does not sign everyone out;
 * pages and routes still check permissions against the database themselves.
 */
export async function refreshSessionToken(
  token: JWT,
  { signingIn }: { signingIn: boolean },
): Promise<JWT | null> {
  if (!token.sub) return token;
  if (signingIn) clearUserPermissionCache(token.sub);

  // Tokens issued before passwordStamp existed adopt the current one.
  const passwordChanged = (current: AccountState) =>
    !signingIn && token.passwordStamp !== undefined && token.passwordStamp !== current.passwordStamp;

  let state: AccountState;
  try {
    state = await getAccountState(token.sub);
    // Each server process has its own cache, so this one may predate a password
    // reset or an unsuspension handled elsewhere. Never end a session on a
    // cached answer: read again first.
    if (!state.isActive || passwordChanged(state)) {
      clearUserPermissionCache(token.sub);
      state = await getAccountState(token.sub);
    }
  } catch (error) {
    console.error("Could not refresh the session from the database:", error);
    return token;
  }

  if (!state.isActive || passwordChanged(state)) return null;

  token.passwordStamp = state.passwordStamp;
  token.isActive = true;
  token.roles = state.roles;
  // Never the old value: the proxy lets role "admin" through on its own.
  token.role = state.roles[0] ?? "member";
  token.features = state.features;
  token.memberId = state.memberId ?? undefined;
  return token;
}
