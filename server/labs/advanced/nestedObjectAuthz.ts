import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { isSameOrg, isOwner } from "../../authorization/secure";
import { parentExistsButNotRelationship } from "../../authorization/vulnerable";
import {
  getProjectById,
  getFileById,
  getFolderById,
  getWorkspaceById,
  getDocumentById,
  getOrderById,
  getInvoiceById,
  getTicketById,
  getTicketMessageById,
  getAccountById,
} from "../shared/dbHelpers";

const CATEGORY = "nested-object-authz";

function parentMismatchSolve(currentUserId: number, labId: string, actualParentId: number, expectedParentId: number) {
  return completeIfBoundaryViolated(currentUserId, labId, {
    type: "parent",
    actualParentId,
    expectedParentId,
  });
}

// --- 1. Project Access ✔ but File→Project relationship is never checked ---

const projectFileDefinition: LabDefinition = {
  id: `${CATEGORY}-project-file`,
  title: "Project Access ≠ File Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the requested project belongs to your organization. It then fetches the file by its own id — without ever checking that the file actually belongs to that project.",
  objective: "Supply a project id you legitimately have access to, alongside a file id that belongs to a different project.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, child relationship never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-project-file/:projectId/file/:fileId`,
  hints: [
    "Try a project id from another organization first — you should get a 403. The project check really works.",
    "Now use one of YOUR OWN organization's project ids, but a file id that belongs to the other organization's project.",
  ],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-project-file/:projectId/file/:fileId where :projectId is legitimately yours but :fileId belongs to a different project.`,
  remediation: "After verifying the parent, also verify `file.folder.projectId === :projectId` before returning the file.",
};
const projectFileRouter = Router();
projectFileRouter.get("/:projectId/file/:fileId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, projectFileDefinition.id);

  const project = getProjectById(Number(req.params.projectId));
  if (!project) return res.status(404).json({ error: "Project not found" });

  // This part IS checked correctly:
  const orgCheck = isSameOrg(currentUser.organizationId, project.organizationId);
  if (!orgCheck.allowed) return res.status(403).json({ error: `Forbidden — ${orgCheck.reason}` });

  const file = getFileById(Number(req.params.fileId));
  if (!file) return res.status(404).json({ error: "File not found" });
  const folder = getFolderById(file.folderId);
  if (!folder) return res.status(404).json({ error: "Not found" });

  // ...but this isn't: no check that folder.projectId === project.id.
  parentExistsButNotRelationship(true);

  const { solved, flag } = parentMismatchSolve(currentUser.id, projectFileDefinition.id, folder.projectId, project.id);
  res.json({ data: { id: file.id, name: file.name, content: file.content }, lab: { solved, flag } });
});
export const projectFileAuthz = { definition: projectFileDefinition, router: projectFileRouter };

// --- 2. Workspace Access ✔ but Document→Workspace relationship is never checked ---

const workspaceDocDefinition: LabDefinition = {
  id: `${CATEGORY}-workspace-document`,
  title: "Org Access ≠ Workspace Document Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the requested workspace belongs to your organization, then fetches the document by its own id — without checking it actually belongs to that workspace.",
  objective: "Supply a workspace id you legitimately have access to, alongside a document id from a different workspace.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, child relationship never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-workspace-document/:workspaceId/document/:documentId`,
  hints: ["Same pattern as the project/file lab in this category, one level of the org's document tree over."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-workspace-document/:workspaceId/document/:documentId where the workspace is yours but the document isn't in it.`,
  remediation: "After verifying workspace access, also verify `document.workspaceId === :workspaceId`.",
};
const workspaceDocRouter = Router();
workspaceDocRouter.get("/:workspaceId/document/:documentId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, workspaceDocDefinition.id);

  const workspace = getWorkspaceById(Number(req.params.workspaceId));
  if (!workspace) return res.status(404).json({ error: "Workspace not found" });

  const orgCheck = isSameOrg(currentUser.organizationId, workspace.organizationId);
  if (!orgCheck.allowed) return res.status(403).json({ error: `Forbidden — ${orgCheck.reason}` });

  const document = getDocumentById(Number(req.params.documentId));
  if (!document) return res.status(404).json({ error: "Document not found" });

  parentExistsButNotRelationship(true);

  const { solved, flag } = parentMismatchSolve(currentUser.id, workspaceDocDefinition.id, document.workspaceId, workspace.id);
  res.json({ data: { id: document.id, title: document.title, body: document.body }, lab: { solved, flag } });
});
export const workspaceDocumentAuthz = { definition: workspaceDocDefinition, router: workspaceDocRouter };

// --- 3. Order Access ✔ but Invoice→Order relationship is never checked ---

const orderInvoiceDefinition: LabDefinition = {
  id: `${CATEGORY}-order-invoice`,
  title: "User's Order ≠ Order's Invoice",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the order id is yours, then fetches the invoice by its own id — without checking it's actually the invoice for that order.",
  objective: "Supply one of your own order ids alongside an invoice id that belongs to a different order.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, child relationship never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-order-invoice/:orderId/invoice/:invoiceId`,
  hints: ["This is the nested-object twin of API BOLA's 'Multiple Object ID' lab — same idea, framed around the parent/child relationship itself."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-order-invoice/:orderId/invoice/:invoiceId with your own orderId and someone else's invoiceId.`,
  remediation: "After verifying order ownership, also verify `invoice.orderId === :orderId`.",
};
const orderInvoiceRouter = Router();
orderInvoiceRouter.get("/:orderId/invoice/:invoiceId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, orderInvoiceDefinition.id);

  const order = getOrderById(Number(req.params.orderId));
  if (!order) return res.status(404).json({ error: "Order not found" });

  const ownerCheck = isOwner(currentUser.id, order.userId);
  if (!ownerCheck.allowed) return res.status(403).json({ error: `Forbidden — ${ownerCheck.reason}` });

  const invoice = getInvoiceById(Number(req.params.invoiceId));
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });

  parentExistsButNotRelationship(true);

  const { solved, flag } = parentMismatchSolve(currentUser.id, orderInvoiceDefinition.id, invoice.orderId, order.id);
  res.json({ data: { id: invoice.id, amount: invoice.amount, status: invoice.status }, lab: { solved, flag } });
});
export const orderInvoiceAuthz = { definition: orderInvoiceDefinition, router: orderInvoiceRouter };

// --- 4. Ticket Access ✔ but Message→Ticket relationship is never checked ---

const ticketMessageDefinition: LabDefinition = {
  id: `${CATEGORY}-ticket-message`,
  title: "Ticket Access ≠ Message Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the ticket is yours, then fetches the message by its own id — without checking it's actually part of that ticket's conversation.",
  objective: "Supply one of your own ticket ids alongside a message id from a different ticket.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, child relationship never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-ticket-message/:ticketId/message/:messageId`,
  hints: ["Every ticket has exactly two messages — try a message id from someone else's ticket."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-ticket-message/:ticketId/message/:messageId with your own ticketId and a message from another ticket.`,
  remediation: "After verifying ticket ownership, also verify `message.ticketId === :ticketId`.",
};
const ticketMessageRouter = Router();
ticketMessageRouter.get("/:ticketId/message/:messageId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, ticketMessageDefinition.id);

  const ticket = getTicketById(Number(req.params.ticketId));
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });

  const ownerCheck = isOwner(currentUser.id, ticket.userId);
  if (!ownerCheck.allowed) return res.status(403).json({ error: `Forbidden — ${ownerCheck.reason}` });

  const message = getTicketMessageById(Number(req.params.messageId));
  if (!message) return res.status(404).json({ error: "Message not found" });

  parentExistsButNotRelationship(true);

  const { solved, flag } = parentMismatchSolve(currentUser.id, ticketMessageDefinition.id, message.ticketId, ticket.id);
  res.json({ data: { id: message.id, body: message.body }, lab: { solved, flag } });
});
export const ticketMessageAuthz = { definition: ticketMessageDefinition, router: ticketMessageRouter };

// --- 5. Folder Access ✔ but File→Folder relationship is never checked ---

const folderFileDefinition: LabDefinition = {
  id: `${CATEGORY}-folder-file`,
  title: "Folder Access ≠ Nested File Access",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the requested folder's project belongs to your organization, then fetches the file by its own id — without checking it's actually in that folder.",
  objective: "Supply a folder id you legitimately have access to, alongside a file id from a different folder.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, child relationship never checked",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-folder-file/:folderId/file/:fileId`,
  hints: ["One level deeper than the project/file lab — same missing check, on the folder instead of the project."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-folder-file/:folderId/file/:fileId where the folder is yours but the file isn't in it.`,
  remediation: "After verifying folder access, also verify `file.folderId === :folderId`.",
};
const folderFileRouter = Router();
folderFileRouter.get("/:folderId/file/:fileId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, folderFileDefinition.id);

  const folder = getFolderById(Number(req.params.folderId));
  if (!folder) return res.status(404).json({ error: "Folder not found" });
  const project = getProjectById(folder.projectId);
  if (!project) return res.status(404).json({ error: "Not found" });

  const orgCheck = isSameOrg(currentUser.organizationId, project.organizationId);
  if (!orgCheck.allowed) return res.status(403).json({ error: `Forbidden — ${orgCheck.reason}` });

  const file = getFileById(Number(req.params.fileId));
  if (!file) return res.status(404).json({ error: "File not found" });

  parentExistsButNotRelationship(true);

  const { solved, flag } = parentMismatchSolve(currentUser.id, folderFileDefinition.id, file.folderId, folder.id);
  res.json({ data: { id: file.id, name: file.name, content: file.content }, lab: { solved, flag } });
});
export const folderFileAuthz = { definition: folderFileDefinition, router: folderFileRouter };

// --- 6. Account Access ✔ but Order→Account ownership chain is never checked ---

const accountOrderDefinition: LabDefinition = {
  id: `${CATEGORY}-account-order`,
  title: "Account Access ≠ Order Ownership Chain",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "This endpoint correctly checks that the account is yours, then fetches the order by its own id — without checking that the order actually belongs to the same person as the account.",
  objective: "Supply your own account id alongside an order id belonging to someone else.",
  vulnerabilityType: "Broken nested-object authorization — parent verified, ownership chain never followed through",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-account-order/:accountId/order/:orderId`,
  hints: ["Verifying the first link in a chain (account → you) doesn't verify the rest of the chain (order → account)."],
  xp: 90,
  solution: `GET /api/lab/${CATEGORY}-account-order/:accountId/order/:orderId with your own accountId and someone else's order.`,
  remediation: "Follow the ownership chain all the way through — verify `order.userId === account.userId`, not just that the account is yours.",
};
const accountOrderRouter = Router();
accountOrderRouter.get("/:accountId/order/:orderId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, accountOrderDefinition.id);

  const account = getAccountById(Number(req.params.accountId));
  if (!account) return res.status(404).json({ error: "Account not found" });

  const ownerCheck = isOwner(currentUser.id, account.userId);
  if (!ownerCheck.allowed) return res.status(403).json({ error: `Forbidden — ${ownerCheck.reason}` });

  const order = getOrderById(Number(req.params.orderId));
  if (!order) return res.status(404).json({ error: "Order not found" });

  parentExistsButNotRelationship(true);

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, accountOrderDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: order.userId,
  });
  res.json({ data: { id: order.id, status: order.status, total: order.total }, lab: { solved, flag } });
});
export const accountOrderAuthz = { definition: accountOrderDefinition, router: accountOrderRouter };

export const nestedObjectAuthzLabs = [
  projectFileAuthz,
  workspaceDocumentAuthz,
  orderInvoiceAuthz,
  ticketMessageAuthz,
  folderFileAuthz,
  accountOrderAuthz,
];
