import type { Role } from "../types/auth";

export const ROLE_LABEL: Record<Role, string> = {
  user: "User",
  moderator: "Moderator",
  support: "Support Agent",
  org_manager: "Org Manager",
  admin: "Administrator",
  super_admin: "Super Admin",
};

export function roleBadgeClasses(role: Role): string {
  switch (role) {
    case "super_admin":
    case "admin":
      return "text-danger-700 bg-danger-50 border-danger-500/20";
    case "org_manager":
    case "moderator":
    case "support":
      return "text-warning-700 bg-warning-50 border-warning-500/20";
    default:
      return "text-brand-700 bg-brand-50 border-brand-500/20";
  }
}
