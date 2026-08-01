export type Role = "user" | "moderator" | "support" | "org_manager" | "admin" | "super_admin";

export type AuthzCheckResult = {
  allowed: boolean;
  reason: string;
};

function allow(reason: string): AuthzCheckResult {
  return { allowed: true, reason };
}

function deny(reason: string): AuthzCheckResult {
  return { allowed: false, reason };
}

export const authzResult = { allow, deny };
