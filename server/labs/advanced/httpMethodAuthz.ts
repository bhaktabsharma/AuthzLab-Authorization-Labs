import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { isOwner } from "../../authorization/secure";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getProfileById,
  updateProfileFields,
  restoreProfileRow,
  getOrderById,
  updateOrderStatus,
  restoreOrderRow,
  getTicketById,
  updateTicketStatus,
  restoreTicketRow,
} from "../shared/dbHelpers";

const CATEGORY = "http-method-authz";

function crossUserSolve(currentUserId: number, labId: string, ownerId: number) {
  return completeIfBoundaryViolated(currentUserId, labId, {
    type: "owner",
    actualUserId: currentUserId,
    expectedOwnerId: ownerId,
  });
}

// --- 1. GET Protected, PUT Not (Profile) ---

const getProtectedPutDefinition: LabDefinition = {
  id: `${CATEGORY}-get-protected-put-not`,
  title: "GET Protected, PUT Not",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The profile endpoint correctly checks ownership on GET (try fetching someone else's — you'll get a 403). PUT on the exact same URL has no such check.",
  objective: "Overwrite another user's profile via PUT, on an endpoint whose GET is properly secured.",
  vulnerabilityType: "Inconsistent authorization enforcement across HTTP methods",
  method: "GET/PUT",
  endpointHint: `GET|PUT /api/lab/${CATEGORY}-get-protected-put-not/:id`,
  hints: [
    "Confirm the GET really is protected first — request a profile id that isn't yours and check the status code.",
    "Now try the exact same id with PUT instead.",
  ],
  xp: 85,
  solution: `PUT /api/lab/${CATEGORY}-get-protected-put-not/:id with a body, for a profile id that isn't yours (GET on the same id correctly returns 403).`,
  remediation: "Authorization has to be enforced per-route, for every method — securing GET says nothing about PUT/PATCH/DELETE on the same path.",
};
const getProtectedPutRouter = Router();
const putSnapshots1 = new Map<number, { bio: string | null }>();

getProtectedPutRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, getProtectedPutDefinition.id);
  const profile = getProfileById(Number(req.params.id));
  if (!profile) return res.status(404).json({ error: "Not found" });
  const check = isOwner(currentUser.id, profile.userId);
  if (!check.allowed) return res.status(403).json({ error: `Forbidden — ${check.reason}` });
  res.json({ data: { id: profile.id, bio: profile.bio } });
});

getProtectedPutRouter.put("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, getProtectedPutDefinition.id);
  const profile = getProfileById(Number(req.params.id));
  if (!profile) return res.status(404).json({ error: "Not found" });
  if (!putSnapshots1.has(profile.id)) putSnapshots1.set(profile.id, { bio: profile.bio });
  existsOnly(); // no check on this method, unlike GET above
  if (typeof req.body?.bio === "string") updateProfileFields(profile.userId, { bio: req.body.bio });
  const { solved, flag } = crossUserSolve(currentUser.id, getProtectedPutDefinition.id, profile.userId);
  res.json({ data: { id: profile.id }, lab: { solved, flag } });
});

registerResetHook(getProtectedPutDefinition.id, () => {
  for (const [id, snap] of putSnapshots1) {
    const profile = getProfileById(id);
    if (profile) restoreProfileRow({ ...profile, bio: snap.bio } as Parameters<typeof restoreProfileRow>[0]);
  }
  putSnapshots1.clear();
});

export const getProtectedPutNot = { definition: getProtectedPutDefinition, router: getProtectedPutRouter };

// --- 2. GET Protected, DELETE Not (Order) ---

const getProtectedDeleteDefinition: LabDefinition = {
  id: `${CATEGORY}-get-protected-delete-not`,
  title: "GET Protected, DELETE Not",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Order GET correctly checks ownership. DELETE (cancel) on the same order id doesn't.",
  objective: "Cancel another user's order via DELETE, on an endpoint whose GET is properly secured.",
  vulnerabilityType: "Inconsistent authorization enforcement across HTTP methods",
  method: "GET/DELETE",
  endpointHint: `GET|DELETE /api/lab/${CATEGORY}-get-protected-delete-not/:id`,
  hints: ["Same pattern as the profile lab in this category — verify GET is protected, then try DELETE."],
  xp: 85,
  solution: `DELETE /api/lab/${CATEGORY}-get-protected-delete-not/:id for an order id that isn't yours (GET on the same id correctly returns 403).`,
  remediation: "Apply the ownership check on every method for this route, not only GET.",
};
const getProtectedDeleteRouter = Router();
const deleteSnapshots2 = new Map<number, { status: string; total: number }>();

getProtectedDeleteRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, getProtectedDeleteDefinition.id);
  const order = getOrderById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Not found" });
  const check = isOwner(currentUser.id, order.userId);
  if (!check.allowed) return res.status(403).json({ error: `Forbidden — ${check.reason}` });
  res.json({ data: { id: order.id, status: order.status, total: order.total } });
});

getProtectedDeleteRouter.delete("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, getProtectedDeleteDefinition.id);
  const order = getOrderById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Not found" });
  if (!deleteSnapshots2.has(order.id)) deleteSnapshots2.set(order.id, { status: order.status, total: order.total });
  existsOnly(); // no check on this method, unlike GET above
  updateOrderStatus(order.id, "cancelled");
  const { solved, flag } = crossUserSolve(currentUser.id, getProtectedDeleteDefinition.id, order.userId);
  res.json({ data: { id: order.id, status: "cancelled" }, lab: { solved, flag } });
});

registerResetHook(getProtectedDeleteDefinition.id, () => {
  for (const [id, snap] of deleteSnapshots2) {
    restoreOrderRow({ id, status: snap.status, total: snap.total } as Parameters<typeof restoreOrderRow>[0]);
  }
  deleteSnapshots2.clear();
});

export const getProtectedDeleteNot = { definition: getProtectedDeleteDefinition, router: getProtectedDeleteRouter };

// --- 3. Read Protected, Update Not (Ticket) ---

const readProtectedPatchDefinition: LabDefinition = {
  id: `${CATEGORY}-read-protected-patch-not`,
  title: "Read Protected, Update Not",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Ticket GET correctly checks ownership. PATCH (status update) on the same ticket id doesn't.",
  objective: "Update the status of another user's ticket via PATCH, on an endpoint whose GET is properly secured.",
  vulnerabilityType: "Inconsistent authorization enforcement across HTTP methods",
  method: "GET/PATCH",
  endpointHint: `GET|PATCH /api/lab/${CATEGORY}-read-protected-patch-not/:id`,
  hints: ['PATCH {"status": "closed"} once you\'ve confirmed GET is protected on the same id.'],
  xp: 85,
  solution: `PATCH /api/lab/${CATEGORY}-read-protected-patch-not/:id with a status field, for a ticket id that isn't yours.`,
  remediation: "Apply the same check function to every handler for this resource, not just the read path.",
};
const readProtectedPatchRouter = Router();
const patchSnapshots3 = new Map<number, { status: string; assignedToUserId: number | null }>();

readProtectedPatchRouter.get("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, readProtectedPatchDefinition.id);
  const ticket = getTicketById(Number(req.params.id));
  if (!ticket) return res.status(404).json({ error: "Not found" });
  const check = isOwner(currentUser.id, ticket.userId);
  if (!check.allowed) return res.status(403).json({ error: `Forbidden — ${check.reason}` });
  res.json({ data: { id: ticket.id, subject: ticket.subject, status: ticket.status } });
});

readProtectedPatchRouter.patch("/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, readProtectedPatchDefinition.id);
  const ticket = getTicketById(Number(req.params.id));
  if (!ticket) return res.status(404).json({ error: "Not found" });
  if (!patchSnapshots3.has(ticket.id)) patchSnapshots3.set(ticket.id, { status: ticket.status, assignedToUserId: ticket.assignedToUserId });
  existsOnly(); // no check on this method, unlike GET above
  if (typeof req.body?.status === "string") updateTicketStatus(ticket.id, req.body.status);
  const { solved, flag } = crossUserSolve(currentUser.id, readProtectedPatchDefinition.id, ticket.userId);
  res.json({ data: { id: ticket.id }, lab: { solved, flag } });
});

registerResetHook(readProtectedPatchDefinition.id, () => {
  for (const [id, snap] of patchSnapshots3) {
    restoreTicketRow({ id, status: snap.status, assignedToUserId: snap.assignedToUserId } as Parameters<typeof restoreTicketRow>[0]);
  }
  patchSnapshots3.clear();
});

export const readProtectedPatchNot = { definition: readProtectedPatchDefinition, router: readProtectedPatchRouter };

// --- 4. API v1 Secure / v2 Vulnerable (same resource, different version prefix) ---

const apiVersionDefinition: LabDefinition = {
  id: `${CATEGORY}-api-version`,
  title: "API v1 Secure / v2 Vulnerable",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The v1 orders API correctly checks ownership. The newer v2 API (same resource, meant to be a drop-in replacement) shipped without the same check.",
  objective: "Fetch another user's order through the v2 endpoint (v1 on the same id correctly returns 403).",
  vulnerabilityType: "Inconsistent authorization across API versions",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-api-version/v1/orders/:id (secure) vs /v2/orders/:id (vulnerable)`,
  hints: ["Try /v1/orders/:id first with someone else's order id, then the same id under /v2/orders/:id."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-api-version/v2/orders/:id for an order id that isn't yours.`,
  remediation: "Authorization logic should live in one shared place both API versions call — reimplementing it per-version is how this drifts.",
};
const apiVersionRouter = Router();

apiVersionRouter.get("/v1/orders/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, apiVersionDefinition.id);
  const order = getOrderById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Not found" });
  const check = isOwner(currentUser.id, order.userId);
  if (!check.allowed) return res.status(403).json({ error: `Forbidden — ${check.reason}` });
  res.json({ data: { id: order.id, status: order.status, total: order.total }, apiVersion: "v1" });
});

apiVersionRouter.get("/v2/orders/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, apiVersionDefinition.id);
  const order = getOrderById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: "Not found" });
  existsOnly(); // v2 "forgot" the check v1 has
  const { solved, flag } = crossUserSolve(currentUser.id, apiVersionDefinition.id, order.userId);
  res.json({ data: { id: order.id, status: order.status, total: order.total }, apiVersion: "v2", lab: { solved, flag } });
});

export const apiVersionInconsistency = { definition: apiVersionDefinition, router: apiVersionRouter };

export const httpMethodAuthzLabs = [
  getProtectedPutNot,
  getProtectedDeleteNot,
  readProtectedPatchNot,
  apiVersionInconsistency,
];
