import { markCompleted } from "./progress";
import { computeFlag } from "./flags";
import type { Role } from "../authorization/types";

export type BoundaryCheck =
  | { type: "owner"; actualUserId: number; expectedOwnerId: number }
  | { type: "org"; actualOrgId: number | null; expectedOrgId: number | null }
  | { type: "role"; actualRole: Role; requiredRoles: Role[] }
  | { type: "parent"; actualParentId: number; expectedParentId: number }
  | { type: "custom"; violated: boolean };

function wasViolated(check: BoundaryCheck): boolean {
  switch (check.type) {
    case "owner":
      return check.actualUserId !== check.expectedOwnerId;
    case "org":
      return check.actualOrgId !== check.expectedOrgId;
    case "role":
      return !check.requiredRoles.includes(check.actualRole);
    case "parent":
      return check.actualParentId !== check.expectedParentId;
    case "custom":
      return check.violated;
  }
}

/**
 * Call this after a lab route has actually returned/mutated data. If the
 * check shows the caller crossed a boundary they shouldn't have, the lab is
 * marked completed for them and a flag is returned to include in the
 * response. If the caller only ever touched their own data, nothing happens
 * — visiting the endpoint legitimately never "solves" the lab.
 */
export function completeIfBoundaryViolated(
  userId: number,
  labId: string,
  check: BoundaryCheck
): { solved: boolean; flag?: string } {
  if (!wasViolated(check)) return { solved: false };
  markCompleted(userId, labId);
  return { solved: true, flag: computeFlag(labId) };
}
