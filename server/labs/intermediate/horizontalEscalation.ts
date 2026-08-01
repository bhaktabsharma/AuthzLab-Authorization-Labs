import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getProfileByUserId,
  getInvoiceById,
  getNotificationById,
  getAccountByUserId,
  restoreAccountRow,
  updateAccountFields,
  getOrderById,
  getOrderItemsForOrder,
  updateOrderStatus,
  restoreOrderRow,
  getTicketById,
  getTicketMessageById,
  updateTicketStatus,
  restoreTicketRow,
  getFileById,
  deleteFileRow,
  reinsertFileRow,
  getApiTokenByToken,
} from "../shared/dbHelpers";

const CATEGORY = "horizontal-escalation";

export const crossUserProfile = createReadIdorLab({
  id: `${CATEGORY}-profile`,
  title: "Cross-User Profile Access",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The 'my profile' endpoint takes a user id from the URL and returns that profile — any user's.",
  objective: "Read a profile that belongs to a user other than you.",
  vulnerabilityType: "IDOR — horizontal privilege escalation",
  hints: ["This category is about recognizing the same missing-ownership-check pattern across every resource type in the app."],
  xp: 60,
  solution: `GET /api/lab/${CATEGORY}-profile/:userId for a user id that isn't yours.`,
  remediation: "Scope the lookup to the authenticated user's id.",
  paramName: "userId",
  boundary: "owner",
  fetchRow: getProfileByUserId,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ bio: row.bio, phone: row.phone, address: row.address }),
});

export const crossUserInvoice = createReadIdorLab({
  id: `${CATEGORY}-invoice`,
  title: "Cross-User Invoice Access",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The billing-history endpoint returns any invoice by id, regardless of who it was issued to.",
  objective: "View another user's invoice.",
  vulnerabilityType: "IDOR — horizontal privilege escalation",
  hints: ["Same bug, billing surface this time."],
  xp: 60,
  solution: `GET /api/lab/${CATEGORY}-invoice/:id for an invoice belonging to another user.`,
  remediation: "Scope the lookup to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getInvoiceById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, amount: row.amount, status: row.status }),
});

export const crossUserNotification = createReadIdorLab({
  id: `${CATEGORY}-notification`,
  title: "Cross-User Notification Access",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The notification-detail endpoint returns any notification by id.",
  objective: "Read a notification sent to another user.",
  vulnerabilityType: "IDOR — horizontal privilege escalation",
  hints: ["Same pattern as everywhere else in this category — the fix is always the same, too."],
  xp: 55,
  solution: `GET /api/lab/${CATEGORY}-notification/:id for a notification belonging to another user.`,
  remediation: "Scope the lookup to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getNotificationById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, message: row.message }),
});

export const crossUserAccountSettings = createWriteIdorLab({
  id: `${CATEGORY}-account-settings`,
  title: "Cross-User Account Settings Change",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The billing-plan endpoint updates plan/balance for any user id passed in the URL.",
  objective: "Change the plan or balance on another user's account.",
  vulnerabilityType: "IDOR — horizontal privilege escalation on a write endpoint",
  method: "PATCH",
  paramName: "userId",
  hints: ['Send {"plan": "enterprise"} or {"balance": 999999} to a userId that is not yours.'],
  xp: 70,
  solution: `PATCH /api/lab/${CATEGORY}-account-settings/:userId with a plan or balance field.`,
  remediation: "Verify `account.userId === session.userId` before applying any write — billing data needs this at least as strictly as anything else.",
  fetchRow: getAccountByUserId,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (userId, body) =>
    updateAccountFields(userId, {
      plan: typeof body.plan === "string" ? body.plan : undefined,
      balance: typeof body.balance === "number" ? body.balance : undefined,
    }),
  restoreRow: restoreAccountRow,
  toResponse: (row) => ({ plan: row.plan, balance: row.balance }),
});

// --- Combined multi-method labs: solved by ANY successful cross-user action ---

function crossUserOwnerViolation(currentUserId: number, labId: string, ownerId: number) {
  return completeIfBoundaryViolated(currentUserId, labId, {
    type: "owner",
    actualUserId: currentUserId,
    expectedOwnerId: ownerId,
  });
}

const orderChainDefinition: LabDefinition = {
  id: `${CATEGORY}-order-chain`,
  title: "Cross-User Order Access (read / write / delete chain)",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "One missing check, three different consequences: the order endpoint has no ownership check on GET, PATCH, or DELETE — so the same bug lets you read, modify, and cancel someone else's order.",
  objective: "Read, then modify, then cancel an order that belongs to another user — using the same order id throughout.",
  vulnerabilityType: "IDOR — horizontal privilege escalation across multiple HTTP methods",
  method: "GET/PATCH/DELETE",
  endpointHint: `GET|PATCH|DELETE /api/lab/${CATEGORY}-order-chain/:id`,
  hints: [
    "Try GET first to confirm you can read it, then PATCH with {\"status\": \"...\"}, then DELETE.",
    "Any single one of the three is enough to solve the lab — but notice they all share the identical root cause.",
  ],
  xp: 90,
  solution: `Any of GET, PATCH, or DELETE on /api/lab/${CATEGORY}-order-chain/:id for another user's order id.`,
  remediation: "One ownership check, applied consistently at the top of every handler for this resource, would have closed all three holes at once.",
};

const orderChainRouter = Router();
const orderChainSnapshots = new Map<number, { status: string; total: number }>();

orderChainRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, orderChainDefinition.id);
  const order = getOrderById(id);
  if (!order) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, orderChainDefinition.id, order.userId);
  res.json({ data: { id: order.id, status: order.status, total: order.total, items: getOrderItemsForOrder(order.id) }, lab: { solved, flag, yourUserId: currentUser.id } });
});

orderChainRouter.patch("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, orderChainDefinition.id);
  const order = getOrderById(id);
  if (!order) return res.status(404).json({ error: "Not found" });
  if (!orderChainSnapshots.has(id)) orderChainSnapshots.set(id, { status: order.status, total: order.total });
  existsOnly();
  if (typeof req.body?.status === "string") updateOrderStatus(id, req.body.status);
  const after = getOrderById(id)!;
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, orderChainDefinition.id, order.userId);
  res.json({ data: { id: after.id, status: after.status }, lab: { solved, flag, yourUserId: currentUser.id } });
});

orderChainRouter.delete("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, orderChainDefinition.id);
  const order = getOrderById(id);
  if (!order) return res.status(404).json({ error: "Not found" });
  if (!orderChainSnapshots.has(id)) orderChainSnapshots.set(id, { status: order.status, total: order.total });
  existsOnly();
  updateOrderStatus(id, "cancelled");
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, orderChainDefinition.id, order.userId);
  res.json({ data: { id: order.id, status: "cancelled" }, lab: { solved, flag, yourUserId: currentUser.id } });
});

registerResetHook(orderChainDefinition.id, () => {
  for (const [id, snap] of orderChainSnapshots) {
    restoreOrderRow({ id, status: snap.status, total: snap.total } as Parameters<typeof restoreOrderRow>[0]);
  }
  orderChainSnapshots.clear();
});

export const crossUserOrderChain = { definition: orderChainDefinition, router: orderChainRouter };

const ticketChainDefinition: LabDefinition = {
  id: `${CATEGORY}-ticket-chain`,
  title: "Cross-User Ticket Access (read / update)",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The support-ticket endpoint has no ownership check on GET or PATCH — you can both read and re-status someone else's ticket.",
  objective: "Read, and separately update the status of, a ticket that belongs to another user.",
  vulnerabilityType: "IDOR — horizontal privilege escalation across multiple HTTP methods",
  method: "GET/PATCH",
  endpointHint: `GET|PATCH /api/lab/${CATEGORY}-ticket-chain/:id`,
  hints: ['PATCH with {"status": "closed"} after confirming GET works.'],
  xp: 80,
  solution: `GET or PATCH /api/lab/${CATEGORY}-ticket-chain/:id for another user's ticket id.`,
  remediation: "Check `ticket.userId === session.userId` (or an explicit support/admin override) on every method, not just GET.",
};

const ticketChainRouter = Router();
const ticketChainSnapshots = new Map<number, { status: string; assignedToUserId: number | null }>();

ticketChainRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, ticketChainDefinition.id);
  const ticket = getTicketById(id);
  if (!ticket) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, ticketChainDefinition.id, ticket.userId);
  res.json({ data: { id: ticket.id, subject: ticket.subject, status: ticket.status }, lab: { solved, flag, yourUserId: currentUser.id } });
});

ticketChainRouter.patch("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, ticketChainDefinition.id);
  const ticket = getTicketById(id);
  if (!ticket) return res.status(404).json({ error: "Not found" });
  if (!ticketChainSnapshots.has(id)) ticketChainSnapshots.set(id, { status: ticket.status, assignedToUserId: ticket.assignedToUserId });
  existsOnly();
  if (typeof req.body?.status === "string") updateTicketStatus(id, req.body.status);
  const after = getTicketById(id)!;
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, ticketChainDefinition.id, ticket.userId);
  res.json({ data: { id: after.id, status: after.status }, lab: { solved, flag, yourUserId: currentUser.id } });
});

registerResetHook(ticketChainDefinition.id, () => {
  for (const [id, snap] of ticketChainSnapshots) {
    restoreTicketRow({ id, status: snap.status, assignedToUserId: snap.assignedToUserId } as Parameters<typeof restoreTicketRow>[0]);
  }
  ticketChainSnapshots.clear();
});

export const crossUserTicketChain = { definition: ticketChainDefinition, router: ticketChainRouter };

const fileChainDefinition: LabDefinition = {
  id: `${CATEGORY}-file-chain`,
  title: "Cross-User File Access (read / delete)",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The file endpoint has no ownership check on GET or DELETE.",
  objective: "Read, and separately delete, a file that belongs to another user.",
  vulnerabilityType: "IDOR — horizontal privilege escalation across multiple HTTP methods",
  method: "GET/DELETE",
  endpointHint: `GET|DELETE /api/lab/${CATEGORY}-file-chain/:id`,
  hints: ["Use 'Reset lab' after deleting to restore the file."],
  xp: 80,
  solution: `GET or DELETE /api/lab/${CATEGORY}-file-chain/:id for another user's file id.`,
  remediation: "Check `file.ownerId === session.userId` on every method.",
};

const fileChainRouter = Router();
const fileChainDeleted = new Map<number, ReturnType<typeof getFileById>>();

fileChainRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, fileChainDefinition.id);
  const file = getFileById(id);
  if (!file) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, fileChainDefinition.id, file.ownerId);
  res.json({ data: { id: file.id, name: file.name, content: file.content }, lab: { solved, flag, yourUserId: currentUser.id } });
});

fileChainRouter.delete("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  const id = Number(req.params.id);
  recordAttempt(currentUser.id, fileChainDefinition.id);
  const file = getFileById(id);
  if (!file) return res.status(404).json({ error: "Not found (already deleted? try resetting the lab)" });
  existsOnly();
  fileChainDeleted.set(id, file);
  deleteFileRow(id);
  const { solved, flag } = crossUserOwnerViolation(currentUser.id, fileChainDefinition.id, file.ownerId);
  res.json({ data: { deletedId: id }, lab: { solved, flag, yourUserId: currentUser.id } });
});

registerResetHook(fileChainDefinition.id, () => {
  for (const [id, row] of fileChainDeleted) {
    if (row && !getFileById(id)) reinsertFileRow(row);
  }
  fileChainDeleted.clear();
});

export const crossUserFileChain = { definition: fileChainDefinition, router: fileChainRouter };

// --- API-token-scoped resource access ---

const apiResourceDefinition: LabDefinition = {
  id: `${CATEGORY}-api-resource`,
  title: "Cross-User API Resource Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint requires a Bearer API token — but only uses the token to confirm *a* valid user is calling, never to check that the order being requested actually belongs to that token's owner.",
  objective: "Use your own API token to fetch an order that belongs to a different user.",
  vulnerabilityType: "IDOR — identity is authenticated via the token, but authorization on the specific object is never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-api-resource/:orderId (header: Authorization: Bearer <your token>)`,
  hints: [
    "Your API token is in the seeded data — check the API BOLA category for how tokens are normally issued, or look at your own account via a lab you've already solved.",
    "The token only proves *who you are* — this endpoint never checks whether the order you're asking for is actually yours.",
  ],
  xp: 85,
  solution: "Send a valid Bearer token for any user, with an :orderId belonging to a different user — the request still succeeds.",
  remediation: "Authenticating the caller (verifying the token) is not the same as authorizing the specific action — still check `order.userId === tokenOwner.id`.",
};

const apiResourceRouter = Router();
apiResourceRouter.get("/:orderId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, apiResourceDefinition.id);

  const authHeader = req.header("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const tokenRow = token ? getApiTokenByToken(token) : undefined;
  if (!tokenRow) {
    return res.status(401).json({ error: "Missing or invalid Authorization: Bearer <token> header" });
  }

  const orderId = Number(req.params.orderId);
  const order = getOrderById(orderId);
  if (!order) return res.status(404).json({ error: "Not found" });

  // Intentionally vulnerable: the token authenticates tokenRow.userId, but the
  // order is never checked against that id — only that *some* token was valid.
  existsOnly();

  const { solved, flag } = crossUserOwnerViolation(tokenRow.userId, apiResourceDefinition.id, order.userId);
  res.json({
    data: { id: order.id, status: order.status, total: order.total },
    lab: { solved, flag, tokenOwnerUserId: tokenRow.userId },
  });
});

export const crossUserApiResource = { definition: apiResourceDefinition, router: apiResourceRouter };

// --- Message read (join-based ownership, new lab id/framing vs Category 1) ---

export const crossUserMessage = createReadIdorLab({
  id: `${CATEGORY}-message`,
  title: "Cross-User Message Access",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "Ticket messages are fetchable by message id directly — the parent ticket's owner is never checked.",
  objective: "Read a ticket message belonging to a conversation that isn't yours.",
  vulnerabilityType: "IDOR — horizontal privilege escalation, one level removed from the parent ticket",
  hints: ["Same mechanic as Category 1's message lab, tracked as its own lab here."],
  xp: 60,
  solution: `GET /api/lab/${CATEGORY}-message/:id for a message on a ticket that isn't yours.`,
  remediation: "Join through to the parent ticket and check its owner before returning the message.",
  fetchRow: (id: number) => {
    const message = getTicketMessageById(id);
    if (!message) return undefined;
    const ticket = getTicketById(message.ticketId);
    if (!ticket) return undefined;
    return { message, ticketOwnerId: ticket.userId };
  },
  boundary: "owner",
  resolveOwnerId: (row) => row.ticketOwnerId,
  toResponse: (row) => ({ id: row.message.id, body: row.message.body }),
});

export const horizontalEscalationLabs = [
  crossUserProfile,
  crossUserOrderChain,
  crossUserInvoice,
  crossUserTicketChain,
  crossUserMessage,
  crossUserFileChain,
  crossUserNotification,
  crossUserApiResource,
  crossUserAccountSettings,
];
