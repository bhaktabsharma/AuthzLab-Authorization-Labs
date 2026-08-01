import { Router } from "express";
import type { Request } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getTicketById,
  updateTicketStatus,
  restoreTicketRow,
  getFullUserExport,
  getOrganizationById,
  createOrderRaw,
  deleteOrderRow,
  getOrderById,
  getOrderItemsForOrder,
} from "../shared/dbHelpers";

const CATEGORY = "real-world-scenarios";

// --- 1. "Support Widget" Ticket Takeover ---

const widgetDefinition: LabDefinition = {
  id: `${CATEGORY}-support-widget`,
  title: '"Support Widget" Ticket Takeover',
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The embeddable support-chat widget (the kind you'd drop into a marketing site) identifies its user via a `widgetUserId` field it trusts directly from the client, instead of the real server session — a classic embedded-widget authentication shortcut.",
  objective: "View and update someone else's ticket by supplying their user id as widgetUserId.",
  vulnerabilityType: "Broken authorization via a client-trusted identity field (embedded widget pattern)",
  method: "GET/PATCH",
  endpointHint: `GET|PATCH /api/lab/${CATEGORY}-support-widget/:ticketId?widgetUserId=:userId`,
  hints: [
    "The widget never uses your real session to check ticket ownership — it trusts whatever widgetUserId the embedding page sends.",
    "Try your own ticket id first with your own user id, then swap in a different widgetUserId.",
  ],
  xp: 130,
  solution: `GET /api/lab/${CATEGORY}-support-widget/:ticketId?widgetUserId=<another user's id>`,
  remediation: "Embedded widgets still need to authenticate through the real session/token — never trust a client-supplied identity field, no matter how the surface is packaged.",
};
const widgetRouter = Router();
const widgetSnapshots = new Map<number, { status: string }>();
function widgetOwner(req: Request): number {
  const w = Number(req.query.widgetUserId);
  return Number.isInteger(w) ? w : req.currentUser!.id;
}
widgetRouter.get("/:ticketId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, widgetDefinition.id);
  const ticket = getTicketById(Number(req.params.ticketId));
  if (!ticket) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: identity comes from widgetUserId, not the real session, and ownership is never re-checked
  const claimedUserId = widgetOwner(req);
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, widgetDefinition.id, {
    type: "custom",
    violated: claimedUserId !== currentUser.id && ticket.userId === claimedUserId,
  });
  res.json({ data: { id: ticket.id, subject: ticket.subject, status: ticket.status }, lab: { solved, flag } });
});
widgetRouter.patch("/:ticketId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, widgetDefinition.id);
  const ticket = getTicketById(Number(req.params.ticketId));
  if (!ticket) return res.status(404).json({ error: "Not found" });
  if (!widgetSnapshots.has(ticket.id)) widgetSnapshots.set(ticket.id, { status: ticket.status });
  existsOnly();
  if (typeof req.body?.status === "string") updateTicketStatus(ticket.id, req.body.status);
  const claimedUserId = widgetOwner(req);
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, widgetDefinition.id, {
    type: "custom",
    violated: claimedUserId !== currentUser.id && ticket.userId === claimedUserId,
  });
  res.json({ data: { id: ticket.id, status: req.body?.status ?? ticket.status }, lab: { solved, flag } });
});
registerResetHook(widgetDefinition.id, () => {
  for (const [id, snap] of widgetSnapshots) {
    const t = getTicketById(id);
    if (t) restoreTicketRow({ id, status: snap.status, assignedToUserId: t.assignedToUserId } as Parameters<typeof restoreTicketRow>[0]);
  }
  widgetSnapshots.clear();
});
export const supportWidgetTakeover = { definition: widgetDefinition, router: widgetRouter };

// --- 2. "Export My Data" Feature Leaks Other Users ---

const exportDefinition: LabDefinition = {
  id: `${CATEGORY}-export-my-data`,
  title: '"Export My Data" Feature Leaks Other Users',
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The GDPR-style 'download all my data' feature accepts an optional userId override, left over from when the team tested it internally — it still works in production.",
  objective: "Export another user's complete data bundle (profile, orders, tickets) using the userId override.",
  vulnerabilityType: "IDOR — debug override parameter left reachable in production",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-export-my-data?userId=:userId`,
  hints: ["The legitimate path is just GET with no parameters — it exports your own data. Add ?userId= to override it."],
  xp: 120,
  solution: `GET /api/lab/${CATEGORY}-export-my-data?userId=<another user's id>`,
  remediation: "Remove debug/override parameters before shipping — or if genuinely needed, gate them behind an explicit admin role check, never leave them open to any authenticated caller.",
};
const exportRouter = Router();
exportRouter.get("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, exportDefinition.id);
  const overrideId = Number(req.query.userId);
  const targetId = Number.isInteger(overrideId) ? overrideId : currentUser.id;
  const bundle = getFullUserExport(targetId);
  if (!bundle) return res.status(404).json({ error: "Not found" });
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, exportDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: targetId,
  });
  res.json({ data: bundle, lab: { solved, flag } });
});
export const exportMyDataLeak = { definition: exportDefinition, router: exportRouter };

// --- 3. Referral/Invite Endpoint BOLA ---

const inviteDefinition: LabDefinition = {
  id: `${CATEGORY}-referral-invite-bola`,
  title: "Referral/Invite Endpoint BOLA",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The 'invite a colleague' viral-growth feature takes the target organizationId straight from the request instead of using your own session's organization.",
  objective: "Create an invite attached to an organization other than your own.",
  vulnerabilityType: "IDOR — client-controlled tenant field on a growth/referral feature",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-referral-invite-bola/invite`,
  hints: ['Send {"email": "someone@example.com", "organizationId": <the other org\'s id>}.'],
  xp: 120,
  solution: `POST /api/lab/${CATEGORY}-referral-invite-bola/invite with an organizationId belonging to another organization.`,
  remediation: "Derive the organization from the authenticated session — never accept it as a client-supplied field on a feature that fans out invitations.",
};
const inviteRouter = Router();
inviteRouter.post("/invite", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, inviteDefinition.id);
  const requestedOrgId = Number(req.body?.organizationId);
  const targetOrgId = Number.isInteger(requestedOrgId) ? requestedOrgId : currentUser.organizationId;
  if (!targetOrgId) return res.status(400).json({ error: "organizationId is required" });
  const org = getOrganizationById(targetOrgId);
  if (!org) return res.status(404).json({ error: "Organization not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, inviteDefinition.id, {
    type: "org",
    actualOrgId: currentUser.organizationId,
    expectedOrgId: targetOrgId,
  });
  res.json({ data: { invitedEmail: req.body?.email ?? null, organization: org.name }, lab: { solved, flag } });
});
export const referralInviteBola = { definition: inviteDefinition, router: inviteRouter };

// --- 4. "Duplicate Order" Feature Copies Any Order ---

const duplicateDefinition: LabDefinition = {
  id: `${CATEGORY}-duplicate-order`,
  title: '"Duplicate Order" Feature Copies Any Order',
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The 'reorder' convenience feature copies an existing order's line items into a fresh order under your account — from ANY order id, not just your own.",
  objective: "Duplicate an order that belongs to someone else, revealing its contents in the copy.",
  vulnerabilityType: "IDOR — missing ownership check on a source object used as a template",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-duplicate-order/:sourceOrderId/duplicate`,
  hints: ["The new order legitimately belongs to you — but its contents were copied from someone else's original order."],
  xp: 130,
  solution: `POST /api/lab/${CATEGORY}-duplicate-order/:sourceOrderId/duplicate for a source order id that isn't yours.`,
  remediation: "Check ownership of the SOURCE object even when the resulting object will legitimately belong to the caller.",
};
const duplicateRouter = Router();
const duplicatedOrderIds = new Set<number>();
duplicateRouter.post("/:sourceOrderId/duplicate", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, duplicateDefinition.id);
  const source = getOrderById(Number(req.params.sourceOrderId));
  if (!source) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: no check that the source order belongs to the caller
  const items = getOrderItemsForOrder(source.id);
  const newOrder = createOrderRaw({
    userId: currentUser.id,
    organizationId: currentUser.organizationId,
    total: source.total,
    status: "placed",
  });
  duplicatedOrderIds.add(newOrder.id);
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, duplicateDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: source.userId,
  });
  res.json({ data: { newOrderId: newOrder.id, copiedItems: items }, lab: { solved, flag } });
});
registerResetHook(duplicateDefinition.id, () => {
  for (const id of duplicatedOrderIds) deleteOrderRow(id);
  duplicatedOrderIds.clear();
});
export const duplicateOrderFeature = { definition: duplicateDefinition, router: duplicateRouter };

// --- 5. Webhook Replay Exposes Cross-Tenant Data ---

const webhookDefinition: LabDefinition = {
  id: `${CATEGORY}-webhook-replay`,
  title: "Webhook Replay Exposes Cross-Tenant Data",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The order-updated webhook receiver trusts the organizationId in its payload with no signature verification — anyone can 'replay' a fabricated webhook call and get order details echoed back in the response.",
  objective: "Send a fabricated webhook payload claiming an order from an organization you're not a member of, and receive its details back.",
  vulnerabilityType: "Broken authorization — unsigned webhook payload trusted at face value",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-webhook-replay`,
  hints: ['Send {"orderId": <an order id from the other organization>} — no signature or secret is checked.'],
  xp: 130,
  solution: `POST /api/lab/${CATEGORY}-webhook-replay with an orderId belonging to another organization.`,
  remediation: "Verify a webhook signature (HMAC of the payload with a shared secret) before trusting anything in it, and never echo cross-tenant data back in the response regardless.",
};
const webhookRouter = Router();
webhookRouter.post("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, webhookDefinition.id);
  const orderId = Number(req.body?.orderId);
  const order = Number.isInteger(orderId) ? getOrderById(orderId) : undefined;
  if (!order) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: no signature check, no tenant check
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, webhookDefinition.id, {
    type: "org",
    actualOrgId: currentUser.organizationId,
    expectedOrgId: order.organizationId,
  });
  res.json({ data: { id: order.id, status: order.status, total: order.total }, lab: { solved, flag } });
});
export const webhookReplay = { definition: webhookDefinition, router: webhookRouter };

export const realWorldScenarioLabs = [
  supportWidgetTakeover,
  exportMyDataLeak,
  referralInviteBola,
  duplicateOrderFeature,
  webhookReplay,
];
