/**
 * Server-side permission checking with caching
 *
 * Use this for server components and API routes.
 * Caches permissions for 60 seconds to balance performance and freshness.
 */

import { db } from "@/lib/db";
import { users, userRoles, roles, roleFeatures, features } from "@/lib/db/schema";
import { createHash } from "crypto";
import { eq } from "drizzle-orm";
import { ROLES, type FeatureName } from "@/lib/permissions";

/** What the server currently knows about an account, read from the database. */
export interface AccountState {
  /** False for a suspended account and for one that no longer exists. */
  isActive: boolean;
  memberId: string | null;
  /** Role names, primary role first. */
  roles: string[];
  features: string[];
  /** Changes whenever the password does; null when none is set. Never the hash itself. */
  passwordStamp: string | null;
}

// Account cache (60-second TTL, one per server process)
const accountCache = new Map<string, { state: AccountState; timestamp: number }>();
const CACHE_TTL = 60 * 1000; // 60 seconds

const NO_ACCESS: AccountState = {
  isActive: false,
  memberId: null,
  roles: [],
  features: [],
  passwordStamp: null,
};

async function loadAccountState(userId: string): Promise<AccountState> {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { isActive: true, memberId: true, password: true },
  });
  // A suspended account holds no permission, whatever its roles say.
  if (!user?.isActive) return NO_ACCESS;

  const roleRows = await db
    .select({ roleName: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .orderBy(roles.sortOrder);
  const roleNames = roleRows.map((r) => r.roleName);

  // Admin gets ALL features (safeguard against lockout)
  const featureRows = roleNames.includes(ROLES.ADMIN)
    ? await db.select({ name: features.name }).from(features)
    : await db
        .selectDistinct({ name: features.name })
        .from(roleFeatures)
        .innerJoin(features, eq(roleFeatures.featureId, features.id))
        .innerJoin(roles, eq(roleFeatures.roleId, roles.id))
        .innerJoin(userRoles, eq(userRoles.roleId, roles.id))
        .where(eq(userRoles.userId, userId));

  return {
    isActive: true,
    memberId: user.memberId,
    roles: roleNames,
    features: featureRows.map((f) => f.name),
    passwordStamp: user.password
      ? createHash("sha256").update(user.password).digest("hex").slice(0, 16)
      : null,
  };
}

/**
 * Current roles, features, member link and active flag for an account, cached
 * for 60 seconds. The session (src/lib/auth) and every permission check read
 * this one source, so a suspension or role change reaches both within a minute.
 */
export async function getAccountState(userId: string): Promise<AccountState> {
  const cached = accountCache.get(userId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.state;

  const state = await loadAccountState(userId);
  accountCache.set(userId, { state, timestamp: Date.now() });
  return state;
}

/**
 * Get all features for a user (with caching)
 * @param userId User ID
 * @returns Array of feature names
 */
export async function getUserFeatures(userId: string): Promise<string[]> {
  return (await getAccountState(userId)).features;
}

/**
 * Check if user has a specific feature
 * @param userId User ID
 * @param feature Feature name to check
 * @returns Boolean indicating if user has the feature
 */
export async function hasFeature(
  userId: string,
  feature: FeatureName
): Promise<boolean> {
  const userFeatures = await getUserFeatures(userId);
  return userFeatures.includes(feature);
}

/**
 * Check if user has ANY of the specified features
 * @param userId User ID
 * @param features Array of feature names
 * @returns Boolean indicating if user has at least one feature
 */
export async function hasAnyFeature(
  userId: string,
  features: readonly FeatureName[]
): Promise<boolean> {
  const userFeatures = await getUserFeatures(userId);
  return features.some((feature) => userFeatures.includes(feature));
}

/**
 * Check if user has ALL of the specified features
 * @param userId User ID
 * @param features Array of feature names
 * @returns Boolean indicating if user has all features
 */
export async function hasAllFeatures(
  userId: string,
  features: FeatureName[]
): Promise<boolean> {
  const userFeatures = await getUserFeatures(userId);
  return features.every((feature) => userFeatures.includes(feature));
}

/**
 * Require feature or throw error
 * @param userId User ID
 * @param feature Feature name to require
 * @throws Error if user doesn't have the feature
 */
export async function requireFeature(
  userId: string,
  feature: FeatureName
): Promise<void> {
  const hasPermission = await hasFeature(userId, feature);
  if (!hasPermission) {
    throw new Error(`Missing required permission: ${feature}`);
  }
}

/**
 * Clear the cached account state for a user (call after a role, member-link,
 * active-flag or password change)
 * @param userId User ID
 */
export function clearUserPermissionCache(userId: string): void {
  accountCache.delete(userId);
}

/**
 * Clear all permission caches (call after system-wide permission changes)
 */
export function clearAllPermissionCaches(): void {
  accountCache.clear();
}

/**
 * Get features from session (client-side cached in JWT)
 * Use this when you already have the session object
 * @param session NextAuth session
 * @returns Array of feature names
 */
export function getFeaturesFromSession(session: {
  user?: { features?: string[] };
}): string[] {
  return session?.user?.features || [];
}

/**
 * Check if session has a specific feature
 * @param session NextAuth session
 * @param feature Feature name to check
 * @returns Boolean indicating if session has the feature
 */
export function sessionHasFeature(
  session: { user?: { features?: string[] } },
  feature: FeatureName
): boolean {
  const features = getFeaturesFromSession(session);
  return features.includes(feature);
}
