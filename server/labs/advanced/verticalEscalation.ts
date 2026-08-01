import { createRoleGatedLab } from "../shared/roleGatedLabFactory";
import {
  getTicketMessageById,
  deleteTicketMessage,
  reinsertTicketMessage,
  listAllTickets,
  updateOrganizationName,
  restoreOrganizationRow,
  getOrganizationById,
  listAllUsersPublic,
  listAllOrganizations,
  updateUserRole,
  getUserRole,
  sumAllOrderRevenue,
  getReportById,
} from "../shared/dbHelpers";

const CATEGORY = "vertical-escalation";

// --- Escalation ladder: same bug (no role check), five different ceilings ---

const deletedMessages = new Map<number, ReturnType<typeof getTicketMessageById>>();

export const toModerator = createRoleGatedLab({
  id: `${CATEGORY}-to-moderator`,
  title: "User → Moderator Functionality",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The 'remove message' moderation action has no role check — any logged-in user can delete any ticket message.",
  objective: "Delete a ticket message you don't own, using the moderator-only removal endpoint.",
  vulnerabilityType: "Broken function-level authorization — vertical escalation to Moderator",
  method: "DELETE",
  path: "/:messageId",
  requiredRoles: ["moderator", "admin", "super_admin"],
  hints: ["Moderators are meant to be the only ones who can call this — but nothing on the server actually checks that."],
  xp: 90,
  solution: `DELETE /api/lab/${CATEGORY}-to-moderator/:messageId as a plain 'user' role account.`,
  remediation: "Check `session.role in ['moderator','admin','super_admin']` before allowing this action, server-side.",
  handler: (req) => {
    const messageId = Number(req.params.messageId);
    const message = getTicketMessageById(messageId);
    if (!message) return { error: "Not found" };
    deletedMessages.set(messageId, message);
    deleteTicketMessage(messageId);
    return { deletedId: messageId };
  },
  resetHook: () => {
    for (const [id, row] of deletedMessages) {
      if (row && !getTicketMessageById(id)) reinsertTicketMessage(row);
    }
    deletedMessages.clear();
  },
});

export const toStaff = createRoleGatedLab({
  id: `${CATEGORY}-to-staff`,
  title: "User → Staff Functionality",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The support queue lists every open ticket across every user — meant for staff eyes only, but reachable by anyone.",
  objective: "View the full cross-user support ticket queue.",
  vulnerabilityType: "Broken function-level authorization — vertical escalation to Staff/Support",
  method: "GET",
  path: "/queue",
  requiredRoles: ["support", "admin", "super_admin"],
  hints: ["This is a list endpoint, not scoped to a specific object — the missing check is purely about your role."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-to-staff/queue as a plain 'user' role account.`,
  remediation: "Check the caller's role before returning cross-user data from any staff-facing list endpoint.",
  handler: () => listAllTickets().map((t) => ({ id: t.id, userId: t.userId, subject: t.subject, status: t.status })),
});

const orgNameSnapshots = new Map<number, string>();

export const toOrgManager = createRoleGatedLab({
  id: `${CATEGORY}-to-org-manager`,
  title: "User → Org Manager Functionality",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The organization-settings endpoint lets you rename an organization — with no check that you manage it, or any organization at all.",
  objective: "Rename an organization using the org-manager-only settings endpoint.",
  vulnerabilityType: "Broken function-level authorization — vertical escalation to Org Manager",
  method: "PATCH",
  path: "/:orgId",
  requiredRoles: ["org_manager", "admin", "super_admin"],
  hints: ['Send {"name": "..."} to /1 or /2 — the two seeded organization ids.'],
  xp: 90,
  solution: `PATCH /api/lab/${CATEGORY}-to-org-manager/:orgId with a "name" body field, as a plain 'user' role account.`,
  remediation: "Check the caller's role (and, for a real product, that they manage *this specific* organization) before allowing the write.",
  handler: (req) => {
    const orgId = Number(req.params.orgId);
    const org = getOrganizationById(orgId);
    if (!org) return { error: "Not found" };
    if (!orgNameSnapshots.has(orgId)) orgNameSnapshots.set(orgId, org.name);
    if (typeof req.body?.name === "string") updateOrganizationName(orgId, req.body.name);
    const after = getOrganizationById(orgId)!;
    return { id: after.id, name: after.name };
  },
  resetHook: () => {
    for (const [id, name] of orgNameSnapshots) {
      restoreOrganizationRow({ id, name } as Parameters<typeof restoreOrganizationRow>[0]);
    }
    orgNameSnapshots.clear();
  },
});

export const toAdmin = createRoleGatedLab({
  id: `${CATEGORY}-to-admin`,
  title: "User → Admin Functionality",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The admin user-management API lists every account in the system, across every organization — with no role check.",
  objective: "Retrieve the full user list from the admin-only user-management endpoint.",
  vulnerabilityType: "Broken function-level authorization — vertical escalation to Administrator",
  method: "GET",
  path: "/users",
  requiredRoles: ["admin", "super_admin"],
  hints: ["This is the same kind of function-level gap as the staff queue lab, one tier higher."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-to-admin/users as anything less than an admin account.`,
  remediation: "Admin-only endpoints need an explicit server-side role check — never infer trust from 'nobody linked to this in the UI'.",
  handler: () => listAllUsersPublic(),
});

export const toSuperAdmin = createRoleGatedLab({
  id: `${CATEGORY}-to-super-admin`,
  title: "User → Super Admin Functionality",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description: "The cross-organization console lists every organization in the system, plus aggregate revenue — meant for super admins only.",
  objective: "Retrieve the cross-organization console data.",
  vulnerabilityType: "Broken function-level authorization — vertical escalation to Super Admin",
  method: "GET",
  path: "/organizations",
  requiredRoles: ["super_admin"],
  hints: ["The top of the ladder — same missing check, highest privilege tier."],
  xp: 120,
  solution: `GET /api/lab/${CATEGORY}-to-super-admin/organizations as anything less than a super_admin account.`,
  remediation: "The single highest-privilege tier in the app still needs its own explicit, server-side check — it's never 'obviously' safe just because so few accounts hold it.",
  handler: () => ({
    organizations: listAllOrganizations(),
    totalRevenueAcrossAllOrgs: sumAllOrderRevenue(),
  }),
});

// --- Role-manipulation variants ---

const roleSnapshots = new Map<number, string>();

export const roleParameterManipulation = createRoleGatedLab({
  id: `${CATEGORY}-role-param-manipulation`,
  title: "Role Parameter Manipulation",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "A 'join the beta program' self-service form is completely unrelated to role management — but it also accepts and applies a `role` field from the request body, no questions asked.",
  objective: "Escalate your own role by including a `role` field in an unrelated request body.",
  vulnerabilityType: "Mass assignment / role parameter manipulation",
  method: "POST",
  path: "/join-beta",
  requiredRoles: ["admin", "super_admin"],
  hints: [
    'Send {"joinBeta": true, "role": "admin"} — the handler was only supposed to read `joinBeta`.',
    "This is the same underlying bug as mass-assignment labs elsewhere — a client-controlled field gets trusted and written straight to a sensitive column.",
  ],
  xp: 110,
  solution: `POST /api/lab/${CATEGORY}-role-param-manipulation/join-beta with a "role" field in the JSON body.`,
  remediation: "Never bind request bodies directly onto sensitive columns — use an explicit allow-list of writable fields per endpoint (role should never be one of them here).",
  handler: (req, currentUserId) => {
    if (!roleSnapshots.has(currentUserId)) {
      roleSnapshots.set(currentUserId, getUserRole(currentUserId) ?? "user");
    }
    if (typeof req.body?.role === "string") {
      updateUserRole(currentUserId, req.body.role);
    }
    return { joinedBeta: true, role: getUserRole(currentUserId) };
  },
  resetHook: () => {
    for (const [userId, role] of roleSnapshots) {
      updateUserRole(userId, role);
    }
    roleSnapshots.clear();
  },
});

export const roleAssignmentBypass = createRoleGatedLab({
  id: `${CATEGORY}-role-assignment-bypass`,
  title: "Role Assignment Bypass",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "A 'set team member role' endpoint is meant for org managers adjusting people on their team — but it never checks the caller's own role, so anyone can call it, including on themselves.",
  objective: "Use the team-role-assignment endpoint to grant yourself (or another account) an elevated role.",
  vulnerabilityType: "Broken function-level authorization on a role-assignment feature",
  method: "PATCH",
  path: "/assign-role/:userId",
  requiredRoles: ["org_manager", "admin", "super_admin"],
  hints: ['PATCH {"role": "admin"} to /assign-role/<your own user id>.'],
  xp: 110,
  solution: `PATCH /api/lab/${CATEGORY}-role-assignment-bypass/assign-role/:userId with a "role" field, as a plain 'user' account.`,
  remediation: "Check that the *caller* holds a role permitted to assign roles at all, separately from validating the target user id.",
  handler: (req, currentUserId) => {
    const targetUserId = Number(req.params.userId);
    if (!roleSnapshots.has(targetUserId)) {
      roleSnapshots.set(targetUserId, getUserRole(targetUserId) ?? "user");
    }
    if (typeof req.body?.role === "string") {
      updateUserRole(targetUserId, req.body.role);
    }
    return { targetUserId, role: getUserRole(targetUserId), calledBy: currentUserId };
  },
  resetHook: () => {
    for (const [userId, role] of roleSnapshots) {
      updateUserRole(userId, role);
    }
    roleSnapshots.clear();
  },
});

export const privilegedEndpointNoCheck = createRoleGatedLab({
  id: `${CATEGORY}-privileged-endpoint`,
  title: "Privileged API Endpoint Reachable Without Any Role Check",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "An internal metrics endpoint returns platform-wide revenue and account counts — with no role check of any kind.",
  objective: "Retrieve platform-wide internal metrics without an admin role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "GET",
  path: "/internal-metrics",
  requiredRoles: ["admin", "super_admin"],
  hints: ["No parameters needed — the endpoint just forgot to check who's asking."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-privileged-endpoint/internal-metrics as a non-admin account.`,
  remediation: "Every route needs its own explicit authorization check — 'internal-sounding' or undocumented is not a control.",
  handler: () => ({ totalRevenueAcrossAllOrgs: sumAllOrderRevenue(), totalUsers: listAllUsersPublic().length }),
});

export const adminReportsAccess = createRoleGatedLab({
  id: `${CATEGORY}-admin-reports`,
  title: "Administrative Reports Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The internal-reports endpoint returns any report by id — meant for admins and org managers only.",
  objective: "Read an internal report without holding an admin or org-manager role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "GET",
  path: "/:reportId",
  requiredRoles: ["admin", "org_manager", "super_admin"],
  hints: ["There are two seeded reports — try ids 1 and 2."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-admin-reports/:reportId as a plain 'user' role account.`,
  remediation: "Gate the report endpoint on role, in addition to (not instead of) any organization check.",
  handler: (req) => {
    const report = getReportById(Number(req.params.reportId));
    if (!report) return { error: "Not found" };
    return { id: report.id, title: report.title, body: report.body };
  },
});

export const verticalEscalationLabs = [
  toModerator,
  toStaff,
  toOrgManager,
  toAdmin,
  toSuperAdmin,
  roleParameterManipulation,
  roleAssignmentBypass,
  privilegedEndpointNoCheck,
  adminReportsAccess,
];
