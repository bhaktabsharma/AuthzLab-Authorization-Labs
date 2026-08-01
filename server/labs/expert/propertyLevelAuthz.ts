import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { roleFromClientIsTrusted } from "../../authorization/vulnerable";
import type { Role } from "../../authorization/types";
import {
  getUserRole,
  updateUserRole,
  createOrderRaw,
  deleteOrderRow,
  getUserWithBalance,
  getInvoiceById,
  updateInvoiceFields,
  restoreInvoiceRow,
} from "../shared/dbHelpers";

const CATEGORY = "property-level-authz";

// --- 1. Mass-Assignment: Update Own Role via Profile PATCH ---

const massAssignRoleDefinition: LabDefinition = {
  id: `${CATEGORY}-mass-assignment-role`,
  title: "Mass-Assignment: Update Own Role via Profile PATCH",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The 'update my profile' endpoint binds the entire request body onto your user record — bio and phone are meant to be editable, but so, it turns out, is role.",
  objective: "Escalate your own role by including a `role` field in a profile update request.",
  vulnerabilityType: "Mass assignment — no allow-list of writable fields",
  method: "PATCH",
  endpointHint: `PATCH /api/lab/${CATEGORY}-mass-assignment-role/me`,
  hints: [
    'Send {"bio": "...", "role": "admin"} — bio is the field the form is meant to expose, role is the one that shouldn\'t be there.',
    "This is property-level, not object-level — you're only ever touching your own record, but a field you shouldn't be able to set.",
  ],
  xp: 95,
  solution: `PATCH /api/lab/${CATEGORY}-mass-assignment-role/me with a "role" field in the JSON body.`,
  remediation: "Bind requests through an explicit allow-list of editable fields per endpoint — never spread/assign the raw body onto a sensitive record.",
};
const massAssignRoleRouter = Router();
const roleSnapshots = new Map<number, string>();
massAssignRoleRouter.patch("/me", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, massAssignRoleDefinition.id);

  if (!roleSnapshots.has(currentUser.id)) {
    roleSnapshots.set(currentUser.id, getUserRole(currentUser.id) ?? "user");
  }

  // Intentionally vulnerable: the whole body is trusted, including `role`.
  const requestedRole = typeof req.body?.role === "string" ? req.body.role : undefined;
  if (requestedRole) {
    roleFromClientIsTrusted(requestedRole as Role, ["user", "moderator", "support", "org_manager", "admin", "super_admin"]);
    updateUserRole(currentUser.id, requestedRole);
  }

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, massAssignRoleDefinition.id, {
    type: "custom",
    violated: Boolean(requestedRole),
  });
  res.json({ data: { role: getUserRole(currentUser.id) }, lab: { solved, flag } });
});
registerResetHook(massAssignRoleDefinition.id, () => {
  for (const [userId, role] of roleSnapshots) updateUserRole(userId, role);
  roleSnapshots.clear();
});
export const massAssignmentRole = { definition: massAssignRoleDefinition, router: massAssignRoleRouter };

// --- 2. Mass-Assignment: Set organizationId in Order Create ---

const massAssignOrgDefinition: LabDefinition = {
  id: `${CATEGORY}-mass-assignment-org`,
  title: "Mass-Assignment: Set organizationId in Order Create",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The 'place an order' endpoint accepts an `organizationId` field from the client instead of deriving it from your session.",
  objective: "Create an order attributed to an organization other than your own.",
  vulnerabilityType: "Mass assignment — client-controlled tenant field on create",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-mass-assignment-org/create`,
  hints: ['Send {"total": 50, "organizationId": <the other organization\'s id>}.'],
  xp: 95,
  solution: `POST /api/lab/${CATEGORY}-mass-assignment-org/create with an organizationId belonging to another organization.`,
  remediation: "Tenant/ownership fields should never be bindable from the request body — derive them from the authenticated session, always.",
};
const massAssignOrgRouter = Router();
const createdOrderIds = new Set<number>();
massAssignOrgRouter.post("/create", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, massAssignOrgDefinition.id);

  const total = typeof req.body?.total === "number" ? req.body.total : 10;
  const requestedOrgId = Number(req.body?.organizationId);
  const usedClientOrgId = Number.isInteger(requestedOrgId);
  const organizationId = usedClientOrgId ? requestedOrgId : currentUser.organizationId;

  // Intentionally vulnerable: organizationId comes straight from the body when present.
  const order = createOrderRaw({ userId: currentUser.id, organizationId, total, status: "placed" });
  createdOrderIds.add(order.id);

  const violated = usedClientOrgId && organizationId !== currentUser.organizationId;
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, massAssignOrgDefinition.id, {
    type: "custom",
    violated,
  });
  res.json({ data: { id: order.id, organizationId: order.organizationId }, lab: { solved, flag } });
});
registerResetHook(massAssignOrgDefinition.id, () => {
  for (const id of createdOrderIds) deleteOrderRow(id);
  createdOrderIds.clear();
});
export const massAssignmentOrg = { definition: massAssignOrgDefinition, router: massAssignOrgRouter };

// --- 3. Hidden Field Exposure ---

export const hiddenFieldExposure = (() => {
  const definition: LabDefinition = {
    id: `${CATEGORY}-hidden-field`,
    title: "Hidden Field Exposure",
    categorySlug: CATEGORY,
    difficulty: "advanced",
    description:
      "A 'team card' endpoint is meant to show only name/email/role for a teammate — but the handler serializes the full internal user object, including their private account balance, joined in behind the scenes.",
    objective: "Read another user's private account balance through the team-card endpoint.",
    vulnerabilityType: "Excessive data exposure — sensitive field returned alongside intentionally public ones",
    method: "GET",
    endpointHint: `GET /api/lab/${CATEGORY}-hidden-field/:userId`,
    hints: ["The endpoint 'looks' like it only returns a name card — check every field in the raw response, not just the ones a UI would render."],
    xp: 80,
    solution: `GET /api/lab/${CATEGORY}-hidden-field/:userId for a user id that isn't yours — the response includes their balance.`,
    remediation: "Serialize an explicit, minimal response shape for every endpoint — never return an internal object (or a naive join) as-is.",
  };
  const router = Router();
  router.get("/:userId", (req, res) => {
    const currentUser = req.currentUser!;
    recordAttempt(currentUser.id, definition.id);
    const userId = Number(req.params.userId);
    const userWithBalance = getUserWithBalance(userId);
    if (!userWithBalance) return res.status(404).json({ error: "Not found" });

    const { solved, flag } = completeIfBoundaryViolated(currentUser.id, definition.id, {
      type: "owner",
      actualUserId: currentUser.id,
      expectedOwnerId: userWithBalance.id,
    });
    res.json({
      data: { name: userWithBalance.name, email: userWithBalance.email, role: userWithBalance.role, balance: userWithBalance.balance },
      lab: { solved, flag },
    });
  });
  return { definition, router };
})();

// --- 4. Property-Level Bypass on Invoice Approval Field ---

const invoiceApprovalDefinition: LabDefinition = {
  id: `${CATEGORY}-invoice-approval-bypass`,
  title: "Property-Level Bypass on Invoice Approval Field",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The 'add a note to my invoice' endpoint is meant to only let you attach a note — but it also accepts and applies a `status` field, letting you mark your own unpaid invoice as paid without ever actually paying.",
  objective: "Set your own invoice's status to 'paid' via the note-editing endpoint, without going through payment.",
  vulnerabilityType: "Property-level authorization failure — a client-editable field crosses into business-sensitive territory",
  method: "PATCH",
  endpointHint: `PATCH /api/lab/${CATEGORY}-invoice-approval-bypass/:id`,
  hints: [
    "You're editing your OWN invoice here — this isn't an ownership bug, it's about which fields you're allowed to touch.",
    'Send {"status": "paid"} to one of your own unpaid invoices.',
  ],
  xp: 95,
  solution: `PATCH /api/lab/${CATEGORY}-invoice-approval-bypass/:id with {"status": "paid"} on your own unpaid invoice.`,
  remediation: "Status/approval fields should only ever be set by the system process that actually performs the action (e.g. the payment webhook) — never accepted directly from the customer-facing edit endpoint.",
};
const invoiceApprovalRouter = Router();
const invoiceSnapshots = new Map<number, { status: string; amount: number }>();
invoiceApprovalRouter.patch("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, invoiceApprovalDefinition.id);

  const id = Number(req.params.id);
  const invoice = getInvoiceById(id);
  if (!invoice) return res.status(404).json({ error: "Not found" });
  if (invoice.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — this isn't your invoice (that check works correctly here)" });
  }

  if (!invoiceSnapshots.has(id)) invoiceSnapshots.set(id, { status: invoice.status, amount: invoice.amount });

  // Intentionally vulnerable: `status` is accepted from the client alongside the legitimate `note` field.
  const requestedStatus = typeof req.body?.status === "string" ? req.body.status : undefined;
  if (requestedStatus) updateInvoiceFields(id, { status: requestedStatus });

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, invoiceApprovalDefinition.id, {
    type: "custom",
    violated: requestedStatus === "paid" && invoice.status !== "paid",
  });
  res.json({ data: { id, status: requestedStatus ?? invoice.status }, lab: { solved, flag } });
});
registerResetHook(invoiceApprovalDefinition.id, () => {
  for (const [id, snap] of invoiceSnapshots) {
    restoreInvoiceRow({ id, status: snap.status, amount: snap.amount } as Parameters<typeof restoreInvoiceRow>[0]);
  }
  invoiceSnapshots.clear();
});
export const invoiceApprovalBypass = { definition: invoiceApprovalDefinition, router: invoiceApprovalRouter };

export const propertyLevelAuthzLabs = [
  massAssignmentRole,
  massAssignmentOrg,
  hiddenFieldExposure,
  invoiceApprovalBypass,
];
