import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { existsOnly, parentExistsButNotRelationship } from "../../authorization/vulnerable";
import { isSameOrg, hasRole } from "../../authorization/secure";
import {
  listAllOrganizations,
  getUsersInOrg,
  getTicketById,
  getDocumentById,
  getWorkspaceById,
  updateUserRole,
  getUserRole,
  getInvoiceById,
  getOrderById,
  getFileById,
  getFolderById,
  getProjectById,
} from "../shared/dbHelpers";
import { registerResetHook } from "../../engine/resetHooks";

const CATEGORY = "advanced-chained";

// --- 1. Enumerate Org → Enumerate Users → Access Ticket ---

const chainReconDefinition: LabDefinition = {
  id: `${CATEGORY}-recon-to-ticket`,
  title: "Chain: Enumerate Org → Enumerate Users → Access Ticket",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "Three endpoints, three separate missing checks: list every organization, list every user in one, then read any ticket by id. None of them individually looked severe in isolation — chained together they're a full account takeover path.",
  objective: "List organizations, list a target organization's users, then read a support ticket belonging to one of them.",
  vulnerabilityType: "Chained IDOR — reconnaissance across multiple unguarded endpoints",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-recon-to-ticket/organizations\nGET /api/lab/${CATEGORY}-recon-to-ticket/organizations/:orgId/users\nGET /api/lab/${CATEGORY}-recon-to-ticket/ticket/:ticketId`,
  hints: [
    "Step 1: GET .../organizations — lists every org, including ones you're not in.",
    "Step 2: GET .../organizations/:orgId/users — lists every user in that org.",
    "Step 3: GET .../ticket/:ticketId — reads any ticket by id, no ownership check.",
  ],
  xp: 150,
  solution: "Walk all three endpoints in sequence, ending on a ticket id belonging to a user in another organization.",
  remediation: "Every one of these three endpoints needs its own authorization check — a chain is only as strong as its weakest unguarded link.",
};
const chainReconRouter = Router();
chainReconRouter.get("/organizations", (req, res) => {
  recordAttempt(req.currentUser!.id, chainReconDefinition.id);
  existsOnly();
  res.json({ data: listAllOrganizations() });
});
chainReconRouter.get("/organizations/:orgId/users", (req, res) => {
  recordAttempt(req.currentUser!.id, chainReconDefinition.id);
  existsOnly();
  res.json({ data: getUsersInOrg(Number(req.params.orgId)) });
});
chainReconRouter.get("/ticket/:ticketId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainReconDefinition.id);
  const ticket = getTicketById(Number(req.params.ticketId));
  if (!ticket) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, chainReconDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: ticket.userId,
  });
  res.json({ data: { id: ticket.id, subject: ticket.subject, status: ticket.status }, lab: { solved, flag } });
});
export const chainReconToTicket = { definition: chainReconDefinition, router: chainReconRouter };

// --- 2. Guess Token Shape → Cross-Tenant Doc Access ---

const chainTokenShapeDefinition: LabDefinition = {
  id: `${CATEGORY}-token-shape-to-doc`,
  title: "Chain: Guess Token Shape → Cross-Tenant Doc Access",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "A 'share this document' feature issues tokens shaped like `doc_<organizationId>_<documentId>` instead of a real random UUID — readable at a glance, and the lookup endpoint behind it never checks organization membership either.",
  objective: "See your own share token's shape, construct one for the other organization, and fetch that document.",
  vulnerabilityType: "Chained bug — predictable token format plus missing tenant check",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-token-shape-to-doc/my-share-token/:documentId\nGET /api/lab/${CATEGORY}-token-shape-to-doc/by-token/:token`,
  hints: [
    "Step 1: request your own share token for one of your documents — look at its shape.",
    'Step 2: construct "doc_<other org id>_<any document id>" and request it from the by-token endpoint.',
  ],
  xp: 150,
  solution: `GET /api/lab/${CATEGORY}-token-shape-to-doc/by-token/doc_<other-org-id>_<document-id>`,
  remediation: "Use real random UUIDs for share tokens (not structured/predictable ones), and check tenant membership on every lookup regardless of how unguessable the token looks.",
};
const chainTokenShapeRouter = Router();
chainTokenShapeRouter.get("/my-share-token/:documentId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainTokenShapeDefinition.id);
  const document = getDocumentById(Number(req.params.documentId));
  if (!document) return res.status(404).json({ error: "Not found" });
  const workspace = getWorkspaceById(document.workspaceId);
  res.json({ data: { shareToken: `doc_${workspace?.organizationId}_${document.id}` } });
});
chainTokenShapeRouter.get("/by-token/:token", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainTokenShapeDefinition.id);
  const match = /^doc_(\d+)_(\d+)$/.exec(req.params.token);
  if (!match) return res.status(400).json({ error: "Malformed token" });
  const [, orgIdStr, docIdStr] = match;
  const document = getDocumentById(Number(docIdStr));
  if (!document) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: the orgId embedded in the token is never verified against the document's real org
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, chainTokenShapeDefinition.id, {
    type: "org",
    actualOrgId: currentUser.organizationId,
    expectedOrgId: Number(orgIdStr),
  });
  res.json({ data: { id: document.id, title: document.title, body: document.body }, lab: { solved, flag } });
});
export const chainTokenShapeToDoc = { definition: chainTokenShapeDefinition, router: chainTokenShapeRouter };

// --- 3. Property-Level Bypass Leads to Vertical Escalation ---

const chainPropertyToVerticalDefinition: LabDefinition = {
  id: `${CATEGORY}-property-to-vertical`,
  title: "Chain: Property-Level Bypass Leads to Vertical Escalation",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "Two features, individually unremarkable: a profile-update endpoint that trusts a client-supplied `role` field, and an admin panel that correctly checks role — correctly, that is, against whatever role you currently hold.",
  objective: "Use the mass-assignment bug to grant yourself admin, then successfully open the (properly role-gated) admin panel.",
  vulnerabilityType: "Chained bug — property-level authorization failure enabling vertical escalation",
  method: "PATCH",
  endpointHint: `PATCH /api/lab/${CATEGORY}-property-to-vertical/profile\nGET /api/lab/${CATEGORY}-property-to-vertical/admin-panel`,
  hints: [
    'Step 1: PATCH .../profile with {"role": "admin"}.',
    "Step 2: GET .../admin-panel — this check is actually implemented correctly, but you no longer need to bypass it.",
  ],
  xp: 150,
  solution: "Escalate your role via the profile endpoint's mass-assignment bug, then open the admin panel with your new role.",
  remediation: "Restrict which fields a profile-update endpoint can write with an explicit allow-list — a single unchecked field can undermine every correctly-implemented check downstream of it.",
};
const chainPropertyToVerticalRouter = Router();
const chainedUsers = new Set<number>();
const roleSnapshotsChain = new Map<number, string>();
chainPropertyToVerticalRouter.patch("/profile", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainPropertyToVerticalDefinition.id);
  if (!roleSnapshotsChain.has(currentUser.id)) {
    roleSnapshotsChain.set(currentUser.id, getUserRole(currentUser.id) ?? "user");
  }
  const requestedRole = typeof req.body?.role === "string" ? req.body.role : undefined;
  if (requestedRole) {
    existsOnly(); // vulnerable: role is bound straight from the body
    updateUserRole(currentUser.id, requestedRole);
    if (requestedRole === "admin" || requestedRole === "super_admin") chainedUsers.add(currentUser.id);
  }
  res.json({ data: { role: getUserRole(currentUser.id) } });
});
chainPropertyToVerticalRouter.get("/admin-panel", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainPropertyToVerticalDefinition.id);
  const check = hasRole(currentUser.role, ["admin", "super_admin"]);
  if (!check.allowed) return res.status(403).json({ error: `Forbidden — ${check.reason}` });

  // This check is genuinely correct — completion only counts if this user
  // reached "admin" via the chain's own bug, not a legitimately-admin account.
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, chainPropertyToVerticalDefinition.id, {
    type: "custom",
    violated: chainedUsers.has(currentUser.id),
  });
  res.json({ data: { message: "Welcome to the admin panel." }, lab: { solved, flag } });
});
registerResetHook(chainPropertyToVerticalDefinition.id, () => {
  for (const [userId, role] of roleSnapshotsChain) updateUserRole(userId, role);
  roleSnapshotsChain.clear();
  chainedUsers.clear();
});
export const chainPropertyToVertical = { definition: chainPropertyToVerticalDefinition, router: chainPropertyToVerticalRouter };

// --- 4. Batch Bug Exfiltrates Entire Org's Invoices ---

const chainBatchExfilDefinition: LabDefinition = {
  id: `${CATEGORY}-batch-exfil-invoices`,
  title: "Chain: Batch Bug Exfiltrates Entire Org's Invoices",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The bulk invoice-export endpoint checks that the first invoice id in your request belongs to your organization — then returns every invoice id you asked for, unfiltered. At scale, one request can pull an entire company's billing history.",
  objective: "Request a range of invoice ids in one batch, starting with one from your own organization, and receive invoices from other organizations back.",
  vulnerabilityType: "Chained bug — batch authorization gap exploited for bulk cross-tenant exfiltration",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-batch-exfil-invoices`,
  hints: ['Send {"ids": [<one of your own invoice ids>, 1, 2, 3, 4, 5, 6, 7, 8]} — a wide net, checked only at the first id.'],
  xp: 150,
  solution: `POST /api/lab/${CATEGORY}-batch-exfil-invoices with your own invoice id first, followed by a wide range of other ids.`,
  remediation: "Batch endpoints need per-item authorization — at minimum, filter every returned row by the caller's organization before it ever leaves the server.",
};
const chainBatchExfilRouter = Router();
chainBatchExfilRouter.post("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainBatchExfilDefinition.id);
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : [];
  if (ids.length === 0) return res.status(400).json({ error: "Provide a non-empty ids array" });

  const firstInvoice = getInvoiceById(ids[0]);
  const firstOrder = firstInvoice ? getOrderById(firstInvoice.orderId) : undefined;
  if (!firstOrder || firstOrder.organizationId !== currentUser.organizationId) {
    return res.status(403).json({ error: "Forbidden — the first id in the batch must be one of your own organization's invoices" });
  }

  existsOnly(); // vulnerable: only the first id's organization was checked
  let leaked = false;
  const results = [];
  for (const id of ids) {
    const invoice = getInvoiceById(id);
    if (!invoice) continue;
    const order = getOrderById(invoice.orderId);
    if (order && order.organizationId !== currentUser.organizationId) leaked = true;
    results.push({ id: invoice.id, amount: invoice.amount, status: invoice.status, organizationId: order?.organizationId });
  }

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, chainBatchExfilDefinition.id, { type: "custom", violated: leaked });
  res.json({ data: results, lab: { solved, flag } });
});
export const chainBatchExfilInvoices = { definition: chainBatchExfilDefinition, router: chainBatchExfilRouter };

// --- 5. Nested-Object Bug + Function-Level Bug Combined ---

const chainNestedFunctionDefinition: LabDefinition = {
  id: `${CATEGORY}-nested-plus-function`,
  title: "Chain: Nested-Object Bug + Function-Level Bug Combined",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "This 'restricted project file' endpoint has two separate holes stacked on top of each other: it never checks that the file actually belongs to the requested project, and it never checks that restricted files require an elevated role either.",
  objective: "Use a project you have access to, alongside a file id from a different project, to read a 'restricted' file without an elevated role.",
  vulnerabilityType: "Chained bug — nested-object authorization gap combined with a missing role check",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-nested-plus-function/:projectId/restricted-file/:fileId`,
  hints: [
    "The project-membership check works correctly — confirm that first with a project you don't have access to.",
    "Then use one of your own projects, but a file id belonging to a different project — the relationship check is missing, and so is any role requirement.",
  ],
  xp: 150,
  solution: `GET /api/lab/${CATEGORY}-nested-plus-function/:projectId/restricted-file/:fileId with a valid project id and a mismatched file id, as a plain user.`,
  remediation: "Stack every applicable check explicitly — parent/child relationship AND role — rather than assuming one check covers the other.",
};
const chainNestedFunctionRouter = Router();
chainNestedFunctionRouter.get("/:projectId/restricted-file/:fileId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, chainNestedFunctionDefinition.id);

  const project = getProjectById(Number(req.params.projectId));
  if (!project) return res.status(404).json({ error: "Project not found" });
  const orgCheck = isSameOrg(currentUser.organizationId, project.organizationId);
  if (!orgCheck.allowed) return res.status(403).json({ error: `Forbidden — ${orgCheck.reason}` });

  const file = getFileById(Number(req.params.fileId));
  if (!file) return res.status(404).json({ error: "File not found" });
  const folder = getFolderById(file.folderId);
  if (!folder) return res.status(404).json({ error: "Not found" });

  // Two stacked gaps: no relationship check, and no role check for "restricted" content.
  parentExistsButNotRelationship(true);

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, chainNestedFunctionDefinition.id, {
    type: "parent",
    actualParentId: folder.projectId,
    expectedParentId: project.id,
  });
  res.json({ data: { id: file.id, name: file.name, content: file.content }, lab: { solved, flag } });
});
export const chainNestedPlusFunction = { definition: chainNestedFunctionDefinition, router: chainNestedFunctionRouter };

export const advancedChainedLabs = [
  chainReconToTicket,
  chainTokenShapeToDoc,
  chainPropertyToVertical,
  chainBatchExfilInvoices,
  chainNestedPlusFunction,
];
