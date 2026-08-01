import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import { createDeleteIdorLab } from "../shared/deleteIdorLabFactory";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getOrderById,
  getInvoiceById,
  getTicketById,
  getProfileById,
  updateProfileFields,
  restoreProfileRow,
  getDocumentById,
  updateDocumentTitle,
  restoreDocumentRow,
  getFileById,
  deleteFileRow,
  reinsertFileRow,
  getAccountByUserId,
  getReportById,
} from "../shared/dbHelpers";

const CATEGORY = "api-bola";

export const restApiBolaBasic = createReadIdorLab({
  id: `${CATEGORY}-rest-basic`,
  title: "REST API BOLA (basic)",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "A plain REST-style GET endpoint for orders — the object id sits in the URL path, no ownership check.",
  objective: "Fetch an order that isn't yours via the basic REST endpoint.",
  vulnerabilityType: "BOLA — missing object-level authorization",
  hints: ["This is the canonical BOLA shape: /resource/:id with nothing checking who's asking."],
  xp: 55,
  solution: `GET /api/lab/${CATEGORY}-rest-basic/:id for another user's order.`,
  remediation: "Scope the query to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getOrderById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, status: row.status, total: row.total }),
});

// --- JSON Body BOLA: object id lives in the POST body, not the URL ---

const jsonBodyDefinition: LabDefinition = {
  id: `${CATEGORY}-json-body`,
  title: "JSON Body BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "A 'look up order' POST endpoint takes the order id inside the JSON body instead of the URL — same missing check either way.",
  objective: "Fetch another user's order by putting its id in the request body.",
  vulnerabilityType: "BOLA — missing object-level authorization (id in request body)",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-json-body/lookup`,
  hints: ['Send {"orderId": <id>} as JSON — the object reference doesn\'t have to be in the URL to be exploitable.'],
  xp: 60,
  solution: `POST /api/lab/${CATEGORY}-json-body/lookup with {"orderId": <another user's order id>}.`,
  remediation: "The check has to happen wherever the id comes from — path, query, or body all need the same treatment.",
};
const jsonBodyRouter = Router();
jsonBodyRouter.post("/lookup", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, jsonBodyDefinition.id);
  const orderId = Number(req.body?.orderId);
  const order = Number.isInteger(orderId) ? getOrderById(orderId) : undefined;
  if (!order) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, jsonBodyDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: order.userId,
  });
  res.json({ data: { id: order.id, status: order.status, total: order.total }, lab: { solved, flag } });
});
export const jsonBodyBola = { definition: jsonBodyDefinition, router: jsonBodyRouter };

// --- Query Parameter BOLA: object id lives in ?invoiceId=... ---

const queryParamDefinition: LabDefinition = {
  id: `${CATEGORY}-query-param`,
  title: "Query Parameter BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The invoice-lookup endpoint reads the invoice id from a query string parameter.",
  objective: "Fetch another user's invoice via the ?invoiceId= query parameter.",
  vulnerabilityType: "BOLA — missing object-level authorization (id in query string)",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-query-param?invoiceId=:id`,
  hints: ["Query strings are just as exploitable as path segments — try /?invoiceId=<id>."],
  xp: 55,
  solution: `GET /api/lab/${CATEGORY}-query-param?invoiceId=<another user's invoice id>`,
  remediation: "Validate ownership regardless of which part of the request the id was extracted from.",
};
const queryParamRouter = Router();
queryParamRouter.get("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, queryParamDefinition.id);
  const invoiceId = Number(req.query.invoiceId);
  const invoice = Number.isInteger(invoiceId) ? getInvoiceById(invoiceId) : undefined;
  if (!invoice) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, queryParamDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: invoice.userId,
  });
  res.json({ data: { id: invoice.id, amount: invoice.amount, status: invoice.status }, lab: { solved, flag } });
});
export const queryParamBola = { definition: queryParamDefinition, router: queryParamRouter };

export const pathParamBola = createReadIdorLab({
  id: `${CATEGORY}-path-param`,
  title: "Path Parameter BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The file-content endpoint reads the id straight out of the URL path segment — same bug, a different resource than the basic REST lab.",
  objective: "Fetch file content belonging to another user via the path parameter.",
  vulnerabilityType: "BOLA — missing object-level authorization (id in path)",
  hints: ["Compare this to the query-parameter lab — same underlying bug, different location for the id."],
  xp: 55,
  solution: `GET /api/lab/${CATEGORY}-path-param/:id for a file owned by another user.`,
  remediation: "Scope the query to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getFileById,
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, name: row.name, content: row.content }),
});

// --- Nested JSON BOLA: id buried inside a nested object, not top-level ---

const nestedJsonDefinition: LabDefinition = {
  id: `${CATEGORY}-nested-json`,
  title: "Nested JSON BOLA",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The 'reply to ticket' endpoint takes a nested `{ ticket: { id }, message }` body — the ticket ownership check was never wired up.",
  objective: "Post a reply into a ticket conversation that isn't yours, via the nested ticket.id field.",
  vulnerabilityType: "BOLA — missing object-level authorization (id nested inside the JSON body)",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-nested-json/reply`,
  hints: ['Send {"ticket": {"id": <id>}, "message": "..."} — the id is one level deeper than the top-level body.'],
  xp: 70,
  solution: `POST /api/lab/${CATEGORY}-nested-json/reply with a nested ticket.id belonging to another user's ticket.`,
  remediation: "Ownership checks need to reach into nested structures, not just scan the top level of the request body.",
};
const nestedJsonRouter = Router();
const nestedJsonPosted = new Map<number, number>(); // messageId -> ticketId, for reset
nestedJsonRouter.post("/reply", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, nestedJsonDefinition.id);
  const ticketId = Number(req.body?.ticket?.id);
  const message = typeof req.body?.message === "string" ? req.body.message : "";
  const ticket = Number.isInteger(ticketId) ? getTicketById(ticketId) : undefined;
  if (!ticket) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, nestedJsonDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: ticket.userId,
  });
  res.json({ data: { ticketId: ticket.id, postedMessage: message }, lab: { solved, flag } });
});
export const nestedJsonBola = { definition: nestedJsonDefinition, router: nestedJsonRouter };

// --- Multiple Object ID BOLA: parent id is legitimately yours, child id isn't checked ---

const multiIdDefinition: LabDefinition = {
  id: `${CATEGORY}-multi-id`,
  title: "Multiple Object ID BOLA",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the order id in the URL is yours — but then fetches the invoice by its own id, without ever checking that the invoice actually belongs to that order (or to you).",
  objective: "Supply one of your own order ids alongside someone else's invoice id, and get their invoice back.",
  vulnerabilityType: "BOLA — one of two object references in the request goes unchecked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-multi-id/order/:orderId/invoice/:invoiceId`,
  hints: [
    "The orderId really is checked — try a stranger's orderId first and confirm you get a 403.",
    "Now use one of YOUR OWN order ids, but a stranger's invoice id.",
  ],
  xp: 85,
  solution: `GET /api/lab/${CATEGORY}-multi-id/order/<your own order id>/invoice/<another user's invoice id>`,
  remediation: "Every object reference in a request needs its own check — validating one id doesn't validate the others alongside it.",
};
const multiIdRouter = Router();
multiIdRouter.get("/order/:orderId/invoice/:invoiceId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, multiIdDefinition.id);

  const order = getOrderById(Number(req.params.orderId));
  if (!order) return res.status(404).json({ error: "Order not found" });

  // This part IS checked correctly:
  if (order.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — that order isn't yours" });
  }

  const invoice = getInvoiceById(Number(req.params.invoiceId));
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });

  // ...but this isn't: no check that invoice.orderId === order.id (or invoice.userId === currentUser.id).
  existsOnly();

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, multiIdDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: invoice.userId,
  });
  res.json({ data: { id: invoice.id, amount: invoice.amount, status: invoice.status }, lab: { solved, flag } });
});
export const multiIdBola = { definition: multiIdDefinition, router: multiIdRouter };

export const putBola = createWriteIdorLab({
  id: `${CATEGORY}-put`,
  title: "PUT BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "A full-replace PUT endpoint for profiles, no ownership check.",
  objective: "Overwrite another user's profile bio via PUT.",
  vulnerabilityType: "BOLA — missing object-level authorization on a write endpoint",
  method: "PUT",
  hints: ['Send {"bio": "..."} to a profile id that is not yours.'],
  xp: 65,
  solution: `PUT /api/lab/${CATEGORY}-put/:id with a bio field, for a profile id that isn't yours.`,
  remediation: "PUT needs the same ownership check as GET.",
  fetchRow: getProfileById,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (id, body) => {
    const profile = getProfileById(id);
    if (profile && typeof body.bio === "string") updateProfileFields(profile.userId, { bio: body.bio });
  },
  restoreRow: restoreProfileRow,
  toResponse: (row) => ({ id: row.id, bio: row.bio }),
});

export const patchBola = createWriteIdorLab({
  id: `${CATEGORY}-patch`,
  title: "PATCH BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "A partial-update PATCH endpoint for documents, no ownership check.",
  objective: "Rename another user's document via PATCH.",
  vulnerabilityType: "BOLA — missing object-level authorization on a write endpoint",
  method: "PATCH",
  hints: ['Send {"title": "..."} to a document id that is not yours.'],
  xp: 65,
  solution: `PATCH /api/lab/${CATEGORY}-patch/:id with a title field, for a document id that isn't yours.`,
  remediation: "PATCH needs the same ownership check as GET.",
  fetchRow: getDocumentById,
  resolveOwnerId: (row) => row.ownerId,
  applyUpdate: (id, body) => {
    if (typeof body.title === "string") updateDocumentTitle(id, body.title);
  },
  restoreRow: restoreDocumentRow,
  toResponse: (row) => ({ id: row.id, title: row.title }),
});

export const deleteBola = createDeleteIdorLab({
  id: `${CATEGORY}-delete`,
  title: "DELETE BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The file-delete endpoint, no ownership check.",
  objective: "Delete a file that belongs to another user via the API.",
  vulnerabilityType: "BOLA — missing object-level authorization on a destructive endpoint",
  hints: ["Use 'Reset lab' afterward to restore the file."],
  xp: 65,
  solution: `DELETE /api/lab/${CATEGORY}-delete/:id for a file owned by another user.`,
  remediation: "DELETE needs the same ownership check as GET.",
  fetchRow: getFileById,
  resolveOwnerId: (row) => row.ownerId,
  deleteRow: deleteFileRow,
  reinsertRow: reinsertFileRow,
});

export const mobileStyleBola = createReadIdorLab({
  id: `${CATEGORY}-mobile-style`,
  title: "Mobile-Style API BOLA",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description:
    "A separate, compact-field-name API surface built for the mobile app — same account-lookup logic as the web API, same missing check, easy to overlook since fewer people review it.",
  objective: "Fetch another user's account info through the mobile-style endpoint.",
  vulnerabilityType: "BOLA — missing object-level authorization on an alternate API surface",
  paramName: "uid",
  hints: ["Secondary/alternate API surfaces (mobile, partner, internal) get audited less often — attackers know this."],
  xp: 60,
  solution: `GET /api/lab/${CATEGORY}-mobile-style/:uid for a user id that isn't yours.`,
  remediation: "Every API surface exposing the same data needs the same authorization check — 'we already check this on the main API' doesn't carry over.",
  boundary: "owner",
  fetchRow: getAccountByUserId,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ pln: row.plan, bal: row.balance }), // compact field names, mobile-style envelope
});

export const hiddenApiEndpoint = createReadIdorLab({
  id: `${CATEGORY}-hidden-endpoint`,
  title: "Hidden/Undocumented API Endpoint Authorization",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "An old internal reporting endpoint, never documented and not linked from the UI — but still live, and still has no organization check.",
  objective: "Read an internal report belonging to an organization you're not a member of, via the undocumented endpoint.",
  vulnerabilityType: "BOLA — missing tenant check on an undocumented endpoint",
  hints: ["Nothing about being 'undocumented' makes an endpoint safe — it's still reachable by anyone who finds it."],
  xp: 75,
  solution: `GET /api/lab/${CATEGORY}-hidden-endpoint/:id for a report belonging to the other organization.`,
  remediation: "Every reachable endpoint needs authorization, documented or not — 'security through obscurity' isn't a control.",
  boundary: "org",
  fetchRow: getReportById,
  resolveOrgId: (row) => row.organizationId,
  toResponse: (row) => ({ id: row.id, title: row.title }),
});

// --- API Parameter Manipulation: a hidden/internal field the client shouldn't control ---

const paramManipulationDefinition: LabDefinition = {
  id: `${CATEGORY}-param-manipulation`,
  title: "API Parameter Manipulation",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The 'get my account' endpoint is supposed to always return the caller's own account — but it also accepts an optional `accountId` override field, left over from internal testing, that it trusts completely.",
  objective: "Use the hidden accountId override field to fetch another user's account.",
  vulnerabilityType: "BOLA via an undocumented parameter that overrides the caller's identity",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-param-manipulation/lookup`,
  hints: [
    "The endpoint works fine with an empty body — that's the legitimate path.",
    'Try adding an unexpected field: {"accountId": <id>}.',
  ],
  xp: 80,
  solution: `POST /api/lab/${CATEGORY}-param-manipulation/lookup with {"accountId": <another user's account id>}.`,
  remediation: "Never let a request body override whose data is being fetched — the identity comes from the session, full stop, with no client-controlled exceptions.",
};
const paramManipulationRouter = Router();
paramManipulationRouter.post("/lookup", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, paramManipulationDefinition.id);

  const overrideAccountId = Number(req.body?.accountId);
  const account = Number.isInteger(overrideAccountId)
    ? getAccountByUserId(overrideAccountId) // intentionally vulnerable: trusts a client-supplied id as if it were the caller's own
    : getAccountByUserId(currentUser.id);

  if (!account) return res.status(404).json({ error: "Not found" });

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, paramManipulationDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: account.userId,
  });
  res.json({ data: { plan: account.plan, balance: account.balance }, lab: { solved, flag } });
});
export const apiParamManipulation = { definition: paramManipulationDefinition, router: paramManipulationRouter };

export const apiBolaLabs = [
  restApiBolaBasic,
  jsonBodyBola,
  queryParamBola,
  pathParamBola,
  nestedJsonBola,
  multiIdBola,
  putBola,
  patchBola,
  deleteBola,
  mobileStyleBola,
  hiddenApiEndpoint,
  apiParamManipulation,
];
