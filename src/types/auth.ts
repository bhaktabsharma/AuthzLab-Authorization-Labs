export type Role = "user" | "moderator" | "support" | "org_manager" | "admin" | "super_admin";

export type CurrentUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
  organizationId: number | null;
};

export type SeedAccount = CurrentUser & {
  organizationName: string | null;
};
