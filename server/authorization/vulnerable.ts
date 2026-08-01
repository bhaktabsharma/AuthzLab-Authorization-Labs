import { authzResult, type AuthzCheckResult, type Role } from "./types";

/**
 * The resource exists — that's it. No ownership check at all.
 * Models: `SELECT * FROM orders WHERE id = ?` with the WHERE clause never
 * including `AND user_id = ?`.
 */
export function existsOnly(): AuthzCheckResult {
  return authzResult.allow("resource exists (no ownership check was performed)");
}

/**
 * Checks that the resource's organization id matches the caller's — but
 * never checks that the caller is the specific *owner* within that org.
 * Models: a developer assuming "same tenant" is equivalent to "same user".
 */
export function orgMatchesButNotOwner(
  userOrgId: number | null,
  resourceOrgId: number | null
): AuthzCheckResult {
  if (userOrgId !== null && userOrgId === resourceOrgId) {
    return authzResult.allow(
      "organization ids match (owner within the org was never checked)"
    );
  }
  return authzResult.deny("organization ids do not match");
}

/**
 * Confirms the *parent* object is one the caller may access, but never
 * checks that the requested child actually belongs to that parent.
 * Models: `GET /projects/:projectId/files/:fileId` that checks project
 * access and then fetches the file by `fileId` alone.
 */
export function parentExistsButNotRelationship(
  callerMayAccessParent: boolean
): AuthzCheckResult {
  return callerMayAccessParent
    ? authzResult.allow("caller may access the parent (child relationship was never checked)")
    : authzResult.deny("caller may not access the stated parent");
}

/**
 * The server performs no role check whatsoever — the functionality is only
 * unreachable because the frontend doesn't render a link/button to it.
 * Models: "we'll just hide the admin button for regular users."
 */
export function hiddenInUiOnly(): AuthzCheckResult {
  return authzResult.allow("no server-side role check exists — this route was only UI-hidden");
}

/**
 * Only the first id in a batch request is checked; the rest are trusted.
 * Models: a loop that validates `ids[0]` and then processes `ids` in bulk.
 */
export function firstIdOnlyInBatch(
  ids: number[],
  predicate: (id: number) => boolean
): AuthzCheckResult {
  const first = ids[0];
  return first !== undefined && predicate(first)
    ? authzResult.allow(`only ids[0] (${first}) was checked; the rest were trusted`)
    : authzResult.deny("even the first id in the batch failed");
}

/**
 * Role check exists, but a client-controlled field is trusted to decide
 * *which* role is required — e.g. an endpoint reads `req.body.requiredRole`
 * instead of a hardcoded server-side constant.
 * Models classic role-parameter-manipulation / mass-assignment bugs.
 */
export function roleFromClientIsTrusted(
  claimedRole: Role,
  allowedRoles: Role[]
): AuthzCheckResult {
  return allowedRoles.includes(claimedRole)
    ? authzResult.allow(`client-supplied role '${claimedRole}' was trusted as-is`)
    : authzResult.deny(`client-supplied role '${claimedRole}' still isn't in the allowed set`);
}
