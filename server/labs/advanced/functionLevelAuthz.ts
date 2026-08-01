import { createRoleGatedLab } from "../shared/roleGatedLabFactory";
import {
  getCommentById,
  deleteCommentRow,
  reinsertCommentRow,
  getTicketById,
  updateTicketAssignee,
  restoreTicketRow,
  getUserRole,
  updateUserRole,
  getOrganizationById,
  getUsersInOrg,
  sumOrgRevenue,
} from "../shared/dbHelpers";

const CATEGORY = "function-level-authz";

const snapshots = {
  tickets: new Map<number, number | null>(),
  deletedComments: new Map<number, ReturnType<typeof getCommentById>>(),
  roles: new Map<number, string>(),
};

export const hiddenAdminBroadcast = createRoleGatedLab({
  id: `${CATEGORY}-hidden-admin`,
  title: "Hidden Admin Endpoint",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "There's no link to it anywhere in the UI, but the 'send platform-wide announcement' endpoint is live and has no role check — it was only ever hidden client-side.",
  objective: "Successfully call the announcement-broadcast endpoint without an admin role.",
  vulnerabilityType: "Broken function-level authorization — client-side-only gating",
  method: "POST",
  path: "/broadcast",
  requiredRoles: ["admin", "super_admin"],
  hints: [
    "Hiding a button in the UI isn't the same as checking permissions on the server — this endpoint proves it.",
    'POST any body, e.g. {"message": "hi"} — the content doesn\'t matter, only that the server accepts the call at all.',
  ],
  xp: 85,
  solution: `POST /api/lab/${CATEGORY}-hidden-admin/broadcast as a non-admin account.`,
  remediation: "Never rely on UI hiding as the only access control — add the same role check the UI's visibility logic uses, server-side, in the route handler.",
  handler: (req) => ({ broadcast: true, message: req.body?.message ?? "(empty)" }),
});

export const staffOnlyTicketAssignment = createRoleGatedLab({
  id: `${CATEGORY}-ticket-assignment`,
  title: "Staff-Only Endpoint (Ticket Assignment)",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The ticket-assignment endpoint lets you reassign any ticket to any support agent — with no role check.",
  objective: "Reassign a support ticket without holding the support/admin role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "PATCH",
  path: "/:ticketId/assign",
  requiredRoles: ["support", "admin", "super_admin"],
  hints: ['Send {"assignedToUserId": <any user id>} to a ticket id.'],
  xp: 85,
  solution: `PATCH /api/lab/${CATEGORY}-ticket-assignment/:ticketId/assign with an assignedToUserId body field, as a plain 'user' account.`,
  remediation: "Gate staff-workflow endpoints on role, server-side — not just by omitting a link from the regular-user UI.",
  handler: (req) => {
    const ticketId = Number(req.params.ticketId);
    const ticket = getTicketById(ticketId);
    if (!ticket) return { error: "Not found" };
    if (!snapshots.tickets.has(ticketId)) snapshots.tickets.set(ticketId, ticket.assignedToUserId);
    const assignedToUserId = Number(req.body?.assignedToUserId);
    if (Number.isInteger(assignedToUserId)) updateTicketAssignee(ticketId, assignedToUserId);
    const after = getTicketById(ticketId)!;
    return { id: after.id, assignedToUserId: after.assignedToUserId };
  },
  resetHook: () => {
    for (const [id, assignedToUserId] of snapshots.tickets) {
      const ticket = getTicketById(id);
      if (ticket) restoreTicketRow({ id, status: ticket.status, assignedToUserId } as Parameters<typeof restoreTicketRow>[0]);
    }
    snapshots.tickets.clear();
  },
});

export const moderatorCommentRemoval = createRoleGatedLab({
  id: `${CATEGORY}-comment-removal`,
  title: "Moderator-Only Comment Removal",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The comment-moderation endpoint deletes any comment by id, with no role check.",
  objective: "Delete a comment without holding the moderator/admin role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "DELETE",
  path: "/:commentId",
  requiredRoles: ["moderator", "admin", "super_admin"],
  hints: ["Every seeded user has posted exactly one comment on their first order."],
  xp: 85,
  solution: `DELETE /api/lab/${CATEGORY}-comment-removal/:commentId as a plain 'user' account.`,
  remediation: "Gate moderation actions on role, server-side, regardless of whether a 'remove' button is shown in the UI.",
  handler: (req) => {
    const commentId = Number(req.params.commentId);
    const comment = getCommentById(commentId);
    if (!comment) return { error: "Not found" };
    snapshots.deletedComments.set(commentId, comment);
    deleteCommentRow(commentId);
    return { deletedId: commentId };
  },
  resetHook: () => {
    for (const [id, row] of snapshots.deletedComments) {
      if (row && !getCommentById(id)) reinsertCommentRow(row);
    }
    snapshots.deletedComments.clear();
  },
});

export const deleteUserFunction = createRoleGatedLab({
  id: `${CATEGORY}-delete-user`,
  title: "Delete-User Function",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The account-deletion endpoint has no role check. (It responds as if the account were deleted but doesn't actually remove seeded data, so the rest of the lab catalog keeps working for everyone.)",
  objective: "Successfully call the delete-user endpoint without an admin role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "DELETE",
  path: "/:userId",
  requiredRoles: ["admin", "super_admin"],
  hints: ["The response confirms whether the server accepted the request as authorized, even though this lab doesn't actually delete shared seed data."],
  xp: 100,
  solution: `DELETE /api/lab/${CATEGORY}-delete-user/:userId as a non-admin account.`,
  remediation: "The single most destructive function in the admin panel needs the strictest check in the app, applied server-side, every time.",
  handler: (req) => ({ userId: Number(req.params.userId), wouldBeDeleted: true, simulated: true }),
});

export const changeRoleFunction = createRoleGatedLab({
  id: `${CATEGORY}-change-role`,
  title: "Change-Role Function",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "A 'promote teammate' workflow function bumps a target user straight to moderator — a different code path than the role-assignment endpoints in the Vertical Escalation category, same missing check.",
  objective: "Promote a user to moderator using the promote-teammate function, without an admin role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "POST",
  path: "/:userId/promote",
  requiredRoles: ["admin", "super_admin"],
  hints: ["No body needed — just call the endpoint on any user id."],
  xp: 100,
  solution: `POST /api/lab/${CATEGORY}-change-role/:userId/promote as a plain 'user' account.`,
  remediation: "Every distinct code path that can change a role needs its own server-side check — 'we already check this elsewhere' doesn't hold across different functions.",
  handler: (req) => {
    const userId = Number(req.params.userId);
    if (!snapshots.roles.has(userId)) snapshots.roles.set(userId, getUserRole(userId) ?? "user");
    updateUserRole(userId, "moderator");
    return { userId, role: getUserRole(userId) };
  },
  resetHook: () => {
    for (const [userId, role] of snapshots.roles) {
      updateUserRole(userId, role);
    }
    snapshots.roles.clear();
  },
});

export const orgExportFunction = createRoleGatedLab({
  id: `${CATEGORY}-org-export`,
  title: "Org Export Function",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The 'export organization data' function returns every user and total revenue for an organization, with no role check.",
  objective: "Export another organization's data without holding the admin/org-manager role.",
  vulnerabilityType: "Broken function-level authorization",
  method: "GET",
  path: "/:orgId/export",
  requiredRoles: ["admin", "org_manager", "super_admin"],
  hints: ["Try org ids 1 and 2 — even your own organization's export shouldn't be reachable this way as a plain user."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-org-export/:orgId/export as a plain 'user' account.`,
  remediation: "Bulk-export functions are high-value targets — gate them on role explicitly, the same as any other admin feature.",
  handler: (req) => {
    const orgId = Number(req.params.orgId);
    const org = getOrganizationById(orgId);
    if (!org) return { error: "Not found" };
    return { organization: org.name, users: getUsersInOrg(orgId), totalRevenue: sumOrgRevenue(orgId) };
  },
});

export const functionLevelAuthzLabs = [
  hiddenAdminBroadcast,
  staffOnlyTicketAssignment,
  moderatorCommentRemoval,
  deleteUserFunction,
  changeRoleFunction,
  orgExportFunction,
];
