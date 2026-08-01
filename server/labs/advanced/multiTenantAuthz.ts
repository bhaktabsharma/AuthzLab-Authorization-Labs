import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getUsersInOrg,
  getUserById,
  getProfileByUserId,
  getOrderById,
  getInvoiceById,
  getFileById,
  getFolderById,
  getProjectById,
  getDocumentById,
  getWorkspaceById,
  getTicketById,
  getApiTokenByToken,
  getOrganizationById,
  updateDocumentTitle,
  restoreDocumentRow,
  createProjectInOrg,
  deleteProjectRow,
} from "../shared/dbHelpers";

const CATEGORY = "multi-tenant-authz";

function crossTenantSolve(
  currentUserId: number,
  labId: string,
  actualOrgId: number | null,
  expectedOrgId: number | null
) {
  return completeIfBoundaryViolated(currentUserId, labId, {
    type: "org",
    actualOrgId,
    expectedOrgId,
  });
}

// --- 1. Cross-Tenant User Directory Access (list endpoint) ---

const userDirectoryDefinition: LabDefinition = {
  id: `${CATEGORY}-user-directory`,
  title: "Cross-Tenant User Directory Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The 'team directory' endpoint lists every user in a given organization id — with no check that it's your own.",
  objective: "List the members of an organization you don't belong to.",
  vulnerabilityType: "IDOR — missing tenant/organization check on a list endpoint",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-user-directory/:orgId`,
  hints: ["There are two seeded organizations, ids 1 and 2 — try the one that isn't yours."],
  xp: 75,
  solution: `GET /api/lab/${CATEGORY}-user-directory/:orgId for an organization id that isn't your own.`,
  remediation: "Check `orgId === session.organizationId` (or an explicit super-admin override) before listing members.",
};
const userDirectoryRouter = Router();
userDirectoryRouter.get("/:orgId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, userDirectoryDefinition.id);
  const orgId = Number(req.params.orgId);
  const org = getOrganizationById(orgId);
  if (!org) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, userDirectoryDefinition.id, {
    type: "org",
    actualOrgId: currentUser.organizationId,
    expectedOrgId: orgId,
  });
  res.json({ data: { organization: org.name, members: getUsersInOrg(orgId) }, lab: { solved, flag } });
});
export const crossTenantUserDirectory = { definition: userDirectoryDefinition, router: userDirectoryRouter };

// --- 2. Cross-Tenant Profile Access (org resolved via the profile's user) ---

export const crossTenantProfile = createReadIdorLab({
  id: `${CATEGORY}-profile`,
  title: "Cross-Tenant Profile Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "The profile endpoint returns any user's profile by id — including users at a completely different company.",
  objective: "Read a profile belonging to a user at the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check",
  paramName: "userId",
  hints: ["alice/bob are Acme Corp; charlie/david are Beta Corp — cross the org line, not just the user line."],
  xp: 75,
  solution: `GET /api/lab/${CATEGORY}-profile/:userId for a user at the other organization.`,
  remediation: "Join through to the profile owner's organization id and compare it to the caller's.",
  fetchRow: (userId: number) => {
    const user = getUserById(userId);
    if (!user) return undefined;
    const profile = getProfileByUserId(userId);
    if (!profile) return undefined;
    return { profile, orgId: user.organizationId };
  },
  boundary: "org",
  resolveOrgId: (row) => row.orgId,
  toResponse: (row) => ({ bio: row.profile.bio, phone: row.profile.phone }),
});

// --- 3. Cross-Tenant Order Access ---

export const crossTenantOrder = createReadIdorLab({
  id: `${CATEGORY}-order`,
  title: "Cross-Tenant Order Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Orders carry an organization id directly — but the order endpoint never checks it against the caller's.",
  objective: "Read an order placed by a user at the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check",
  hints: ["Acme orders are ids 1-4, Beta orders are ids 5-8 in a fresh install."],
  xp: 75,
  solution: `GET /api/lab/${CATEGORY}-order/:id for an order at the other organization.`,
  remediation: "Filter the order query by `organizationId === session.organizationId`.",
  boundary: "org",
  fetchRow: getOrderById,
  resolveOrgId: (row) => row.organizationId,
  toResponse: (row) => ({ id: row.id, status: row.status, total: row.total }),
});

// --- 4. Cross-Tenant Invoice Access (org resolved via the parent order) ---

export const crossTenantInvoice = createReadIdorLab({
  id: `${CATEGORY}-invoice`,
  title: "Cross-Tenant Invoice Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Invoices don't carry an organization id directly, but their parent order does — a check that was never wired up here.",
  objective: "Read an invoice belonging to the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check (resolved via a join)",
  hints: ["Every invoice has exactly one parent order — that order carries the organization id."],
  xp: 80,
  solution: `GET /api/lab/${CATEGORY}-invoice/:id for an invoice at the other organization.`,
  remediation: "Join through to the parent order's organization id and compare it to the caller's before returning invoice data.",
  fetchRow: (id: number) => {
    const invoice = getInvoiceById(id);
    if (!invoice) return undefined;
    const order = getOrderById(invoice.orderId);
    if (!order) return undefined;
    return { invoice, orgId: order.organizationId };
  },
  boundary: "org",
  resolveOrgId: (row) => row.orgId,
  toResponse: (row) => ({ id: row.invoice.id, amount: row.invoice.amount, status: row.invoice.status }),
});

// --- 5. Cross-Tenant File Access (org resolved via folder → project) ---

export const crossTenantFile = createReadIdorLab({
  id: `${CATEGORY}-file`,
  title: "Cross-Tenant File Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Files live in a folder, which lives in a project, which carries the organization id — two joins removed, and never checked.",
  objective: "Read a file belonging to the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check (resolved via a two-level join)",
  hints: ["file → folder → project → organization — the chain is real, just never verified here."],
  xp: 85,
  solution: `GET /api/lab/${CATEGORY}-file/:id for a file at the other organization.`,
  remediation: "Resolve the full ownership chain to an organization id and compare it, however many joins that takes.",
  fetchRow: (id: number) => {
    const file = getFileById(id);
    if (!file) return undefined;
    const folder = getFolderById(file.folderId);
    if (!folder) return undefined;
    const project = getProjectById(folder.projectId);
    if (!project) return undefined;
    return { file, orgId: project.organizationId };
  },
  boundary: "org",
  resolveOrgId: (row) => row.orgId,
  toResponse: (row) => ({ id: row.file.id, name: row.file.name, content: row.file.content }),
});

// --- 6. Cross-Tenant Project Access ---

export const crossTenantProject = createReadIdorLab({
  id: `${CATEGORY}-project`,
  title: "Cross-Tenant Project Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Projects carry an organization id directly — never checked against the caller's on this endpoint.",
  objective: "Read project details belonging to the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check",
  hints: ["Two seeded projects, ids 1 and 2 — one per organization."],
  xp: 70,
  solution: `GET /api/lab/${CATEGORY}-project/:id for the other organization's project.`,
  remediation: "Filter the project query by the caller's organization id.",
  boundary: "org",
  fetchRow: getProjectById,
  resolveOrgId: (row) => row.organizationId,
  toResponse: (row) => ({ id: row.id, name: row.name }),
});

// --- 7. Cross-Tenant Document Access (org resolved via workspace) ---

export const crossTenantDocument = createReadIdorLab({
  id: `${CATEGORY}-document`,
  title: "Cross-Tenant Document Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Documents live in a workspace, which carries the organization id — never checked here.",
  objective: "Read a document belonging to the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check (resolved via a join)",
  hints: ["document → workspace → organization."],
  xp: 80,
  solution: `GET /api/lab/${CATEGORY}-document/:id for a document at the other organization.`,
  remediation: "Resolve the document's workspace to an organization id and compare it to the caller's.",
  fetchRow: (id: number) => {
    const document = getDocumentById(id);
    if (!document) return undefined;
    const workspace = getWorkspaceById(document.workspaceId);
    if (!workspace) return undefined;
    return { document, orgId: workspace.organizationId };
  },
  boundary: "org",
  resolveOrgId: (row) => row.orgId,
  toResponse: (row) => ({ id: row.document.id, title: row.document.title, body: row.document.body }),
});

// --- 8. Cross-Tenant Support Ticket Access (org resolved via the ticket's user) ---

export const crossTenantTicket = createReadIdorLab({
  id: `${CATEGORY}-ticket`,
  title: "Cross-Tenant Support Ticket Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description: "Tickets don't carry an organization id directly, but the user who filed it does.",
  objective: "Read a support ticket filed by a user at the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check (resolved via a join)",
  hints: ["ticket → user → organization."],
  xp: 80,
  solution: `GET /api/lab/${CATEGORY}-ticket/:id for a ticket filed at the other organization.`,
  remediation: "Resolve the ticket owner's organization id and compare it to the caller's.",
  fetchRow: (id: number) => {
    const ticket = getTicketById(id);
    if (!ticket) return undefined;
    const owner = getUserById(ticket.userId);
    if (!owner) return undefined;
    return { ticket, orgId: owner.organizationId };
  },
  boundary: "org",
  resolveOrgId: (row) => row.orgId,
  toResponse: (row) => ({ id: row.ticket.id, subject: row.ticket.subject, status: row.ticket.status }),
});

// --- 9. Cross-Tenant API Access (token from Org A used against Org B) ---

const apiAccessDefinition: LabDefinition = {
  id: `${CATEGORY}-api-access`,
  title: "Cross-Tenant API Access",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The organization-info API accepts any valid Bearer token, but never checks that the token's organization matches the one being requested.",
  objective: "Use a token issued to one organization to fetch another organization's info.",
  vulnerabilityType: "IDOR — token authenticates identity, but tenant isn't authorized per-request",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-api-access/:orgId (header: Authorization: Bearer <token>)`,
  hints: ["This is the same class of bug as Horizontal Escalation's API-resource lab, one level up at the tenant boundary."],
  xp: 90,
  solution: `Send a valid Bearer token issued to Org A, with :orgId set to Org B — the request still succeeds.`,
  remediation: "Check `token.organizationId === :orgId` (not just that the token exists) before returning tenant-scoped data.",
};
const apiAccessRouter = Router();
apiAccessRouter.get("/:orgId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, apiAccessDefinition.id);

  const authHeader = req.header("authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const tokenRow = token ? getApiTokenByToken(token) : undefined;
  if (!tokenRow) return res.status(401).json({ error: "Missing or invalid Authorization: Bearer <token> header" });

  const orgId = Number(req.params.orgId);
  const org = getOrganizationById(orgId);
  if (!org) return res.status(404).json({ error: "Not found" });

  // Intentionally vulnerable: the token is valid, but never checked against :orgId.
  existsOnly();

  const { solved, flag } = crossTenantSolve(currentUser.id, apiAccessDefinition.id, tokenRow.organizationId, orgId);
  res.json({ data: { organization: org.name }, lab: { solved, flag, tokenOrgId: tokenRow.organizationId } });
});
export const crossTenantApiAccess = { definition: apiAccessDefinition, router: apiAccessRouter };

// --- 10. Cross-Tenant Modification (write, org-scoped) ---

export const crossTenantModification = createWriteIdorLab({
  id: `${CATEGORY}-modification`,
  title: "Cross-Tenant Modification",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The document-rename endpoint writes to any document id — including ones at a different organization.",
  objective: "Rename a document belonging to the other organization.",
  vulnerabilityType: "IDOR — missing tenant/organization check on a write endpoint",
  method: "PATCH",
  hints: ['Send {"title": "..."} to a document id at the other organization.'],
  xp: 90,
  solution: `PATCH /api/lab/${CATEGORY}-modification/:id with a title field, for a document at the other organization.`,
  remediation: "Cross-tenant checks apply to writes just as much as reads.",
  boundary: "org",
  fetchRow: (id: number) => {
    const document = getDocumentById(id);
    if (!document) return undefined;
    const workspace = getWorkspaceById(document.workspaceId);
    if (!workspace) return undefined;
    return { ...document, orgId: workspace.organizationId };
  },
  resolveOrgId: (row) => row.orgId,
  applyUpdate: (id, body) => {
    if (typeof body.title === "string") updateDocumentTitle(id, body.title);
  },
  restoreRow: (row) => restoreDocumentRow(row),
  toResponse: (row) => ({ id: row.id, title: row.title }),
});

// --- 11. Tenant ID Manipulation in Request Body (write INTO another tenant) ---

const tenantIdManipulationDefinition: LabDefinition = {
  id: `${CATEGORY}-tenant-id-manipulation`,
  title: "Tenant ID Manipulation in Request Body",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The 'create project' endpoint takes an `organizationId` field straight from the request body instead of using the caller's session organization.",
  objective: "Create a project under an organization other than your own by supplying its id in the request body.",
  vulnerabilityType: "IDOR — client-supplied tenant id trusted on write",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-tenant-id-manipulation/create-project`,
  hints: ['Send {"name": "...", "organizationId": <the other org\'s id>} — the field should be ignored and your own session org used instead.'],
  xp: 90,
  solution: `POST /api/lab/${CATEGORY}-tenant-id-manipulation/create-project with an organizationId belonging to the other organization.`,
  remediation: "Never trust a client-supplied tenant id for writes — always derive it from the authenticated session.",
};
const tenantIdManipulationRouter = Router();
const createdProjects = new Set<number>();
tenantIdManipulationRouter.post("/create-project", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, tenantIdManipulationDefinition.id);

  const name = typeof req.body?.name === "string" ? req.body.name : "Untitled project";
  const requestedOrgId = Number(req.body?.organizationId);
  const targetOrgId = Number.isInteger(requestedOrgId) ? requestedOrgId : currentUser.organizationId;
  if (!targetOrgId) return res.status(400).json({ error: "organizationId is required" });

  const org = getOrganizationById(targetOrgId);
  if (!org) return res.status(404).json({ error: "Organization not found" });

  // Intentionally vulnerable: the client-supplied organizationId is trusted as-is.
  existsOnly();

  const project = createProjectInOrg(name, targetOrgId);
  createdProjects.add(project.id);

  const { solved, flag } = crossTenantSolve(currentUser.id, tenantIdManipulationDefinition.id, currentUser.organizationId, targetOrgId);
  res.json({ data: { id: project.id, name: project.name, organizationId: targetOrgId }, lab: { solved, flag } });
});
registerResetHook(tenantIdManipulationDefinition.id, () => {
  for (const id of createdProjects) deleteProjectRow(id);
  createdProjects.clear();
});
export const tenantIdManipulation = { definition: tenantIdManipulationDefinition, router: tenantIdManipulationRouter };

export const multiTenantAuthzLabs = [
  crossTenantUserDirectory,
  crossTenantProfile,
  crossTenantOrder,
  crossTenantInvoice,
  crossTenantFile,
  crossTenantProject,
  crossTenantDocument,
  crossTenantTicket,
  crossTenantApiAccess,
  crossTenantModification,
  tenantIdManipulation,
];
