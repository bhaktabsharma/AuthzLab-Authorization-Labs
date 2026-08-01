import { authzResult, type AuthzCheckResult, type Role } from "./types";

/** Is `userId` the direct owner of the resource? */
export function isOwner(userId: number, resourceOwnerId: number): AuthzCheckResult {
  return userId === resourceOwnerId
    ? authzResult.allow("user is the resource owner")
    : authzResult.deny("user is not the resource owner");
}

/** Does the resource belong to the same organization/tenant as the user? */
export function isSameOrg(
  userOrgId: number | null,
  resourceOrgId: number | null
): AuthzCheckResult {
  if (userOrgId === null || resourceOrgId === null) {
    return authzResult.deny("no organization on one side of the comparison");
  }
  return userOrgId === resourceOrgId
    ? authzResult.allow("user and resource share an organization")
    : authzResult.deny("user and resource belong to different organizations");
}

/** Does the user hold one of the allowed roles? */
export function hasRole(userRole: Role, allowedRoles: Role[]): AuthzCheckResult {
  return allowedRoles.includes(userRole)
    ? authzResult.allow(`role '${userRole}' is permitted`)
    : authzResult.deny(`role '${userRole}' is not in [${allowedRoles.join(", ")}]`);
}

/** Owner OR an elevated role may proceed (the common "support can also see this" case). */
export function isOwnerOrRole(
  userId: number,
  resourceOwnerId: number,
  userRole: Role,
  allowedRoles: Role[]
): AuthzCheckResult {
  const owner = isOwner(userId, resourceOwnerId);
  if (owner.allowed) return owner;
  return hasRole(userRole, allowedRoles);
}

/**
 * Nested-object check: does the child's *direct* parent id match the parent
 * the caller is actually authorized for? This is the check every Category 10
 * ("Nested Object Authorization") vulnerable variant deliberately skips.
 */
export function belongsToParent(
  childParentId: number,
  authorizedParentId: number
): AuthzCheckResult {
  return childParentId === authorizedParentId
    ? authzResult.allow("child belongs to the authorized parent")
    : authzResult.deny("child's parent does not match the authorized parent");
}

/**
 * Batch check: every id in the batch must pass the given predicate. This is
 * the check every Category 13 ("Batch/Bulk Authorization") vulnerable
 * variant deliberately applies only to the first element of.
 */
export function allInBatchPass(
  ids: number[],
  predicate: (id: number) => boolean
): AuthzCheckResult {
  const failedId = ids.find((id) => !predicate(id));
  return failedId === undefined
    ? authzResult.allow("every id in the batch passed the check")
    : authzResult.deny(`id ${failedId} in the batch failed the check`);
}
