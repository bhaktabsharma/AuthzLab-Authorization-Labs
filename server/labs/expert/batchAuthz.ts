import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { firstIdOnlyInBatch } from "../../authorization/vulnerable";
import {
  getOrderById,
  getTicketById,
  updateTicketStatus,
  restoreTicketRow,
  getFileById,
  deleteFileRow,
  reinsertFileRow,
} from "../shared/dbHelpers";

const CATEGORY = "batch-authz";

function parseIds(body: unknown): number[] {
  const raw = (body as { ids?: unknown })?.ids;
  if (!Array.isArray(raw)) return [];
  return raw.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

// --- 1. Bulk Read — only ids[0] is checked ---

const bulkReadDefinition: LabDefinition = {
  id: `${CATEGORY}-bulk-read`,
  title: "Bulk Read — only first ID checked",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The 'view my orders' bulk endpoint checks that the FIRST order id in your request belongs to you — then returns every id in the list, no further checks.",
  objective: "Include at least one order id that isn't yours, alongside one that is, and get it back anyway.",
  vulnerabilityType: "IDOR — batch authorization only validates the first element",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-bulk-read`,
  hints: [
    'Send {"ids": [<your own order id>, <a stranger\'s order id>]} — the first id in the array is what gets checked.',
    "This mirrors a real bug pattern: a loop validates ids[0] once outside the loop, then processes the whole array without re-checking.",
  ],
  xp: 100,
  solution: `POST /api/lab/${CATEGORY}-bulk-read with your own order id first, followed by another user's order id.`,
  remediation: "Every id in a batch needs its own check — validate inside the loop, not once before it.",
};
const bulkReadRouter = Router();
bulkReadRouter.post("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, bulkReadDefinition.id);

  const ids = parseIds(req.body);
  if (ids.length === 0) return res.status(400).json({ error: "Provide a non-empty ids array" });

  const firstOrder = getOrderById(ids[0]);
  if (!firstOrder || firstOrder.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — the first id in the batch must be one of your own orders" });
  }

  // Intentionally vulnerable: only ids[0] was checked above.
  firstIdOnlyInBatch(ids, (id) => getOrderById(id)?.userId === currentUser.id);

  const orders = ids.map((id) => getOrderById(id)).filter((o): o is NonNullable<typeof o> => Boolean(o));
  const leaked = orders.some((o) => o.userId !== currentUser.id);

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, bulkReadDefinition.id, {
    type: "custom",
    violated: leaked,
  });
  res.json({
    data: orders.map((o) => ({ id: o.id, userId: o.userId, status: o.status, total: o.total })),
    lab: { solved, flag },
  });
});
export const bulkReadBatch = { definition: bulkReadDefinition, router: bulkReadRouter };

// --- 2. Bulk Update — only ids[0] is checked ---

const bulkUpdateDefinition: LabDefinition = {
  id: `${CATEGORY}-bulk-update`,
  title: "Bulk Update — only first ID checked",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The bulk ticket-status-update endpoint checks ownership on the first ticket id only, then updates every id in the request.",
  objective: "Update the status of a ticket that isn't yours by including it alongside one of your own in a bulk request.",
  vulnerabilityType: "IDOR — batch authorization only validates the first element",
  method: "PATCH",
  endpointHint: `PATCH /api/lab/${CATEGORY}-bulk-update`,
  hints: ['Send {"ids": [<your own ticket id>, <a stranger\'s ticket id>], "status": "closed"}.'],
  xp: 100,
  solution: `PATCH /api/lab/${CATEGORY}-bulk-update with your own ticket id first, followed by another user's ticket id.`,
  remediation: "Validate every id in the batch individually, inside the update loop.",
};
const bulkUpdateRouter = Router();
const bulkUpdateSnapshots = new Map<number, { status: string; assignedToUserId: number | null }>();
bulkUpdateRouter.patch("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, bulkUpdateDefinition.id);

  const ids = parseIds(req.body);
  const status = typeof req.body?.status === "string" ? req.body.status : undefined;
  if (ids.length === 0 || !status) return res.status(400).json({ error: "Provide a non-empty ids array and a status" });

  const firstTicket = getTicketById(ids[0]);
  if (!firstTicket || firstTicket.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — the first id in the batch must be one of your own tickets" });
  }

  firstIdOnlyInBatch(ids, (id) => getTicketById(id)?.userId === currentUser.id);

  let leaked = false;
  const updated: { id: number; status: string }[] = [];
  for (const id of ids) {
    const ticket = getTicketById(id);
    if (!ticket) continue;
    if (!bulkUpdateSnapshots.has(id)) bulkUpdateSnapshots.set(id, { status: ticket.status, assignedToUserId: ticket.assignedToUserId });
    if (ticket.userId !== currentUser.id) leaked = true;
    updateTicketStatus(id, status);
    updated.push({ id, status });
  }

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, bulkUpdateDefinition.id, {
    type: "custom",
    violated: leaked,
  });
  res.json({ data: updated, lab: { solved, flag } });
});
registerResetHook(bulkUpdateDefinition.id, () => {
  for (const [id, snap] of bulkUpdateSnapshots) {
    restoreTicketRow({ id, status: snap.status, assignedToUserId: snap.assignedToUserId } as Parameters<typeof restoreTicketRow>[0]);
  }
  bulkUpdateSnapshots.clear();
});
export const bulkUpdateBatch = { definition: bulkUpdateDefinition, router: bulkUpdateRouter };

// --- 3. Bulk Delete — only ids[0] is checked ---

const bulkDeleteDefinition: LabDefinition = {
  id: `${CATEGORY}-bulk-delete`,
  title: "Bulk Delete — only first ID checked",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "The bulk file-delete endpoint checks ownership on the first file id only, then deletes every id in the request.",
  objective: "Delete a file that isn't yours by including it alongside one of your own in a bulk delete request.",
  vulnerabilityType: "IDOR — batch authorization only validates the first element",
  method: "DELETE",
  endpointHint: `DELETE /api/lab/${CATEGORY}-bulk-delete`,
  hints: ['Send {"ids": [<your own file id>, <a stranger\'s file id>]} as the request body.', "Use 'Reset lab' afterward to restore anything deleted."],
  xp: 100,
  solution: `DELETE /api/lab/${CATEGORY}-bulk-delete with your own file id first, followed by another user's file id.`,
  remediation: "Validate every id in the batch individually, inside the delete loop — not just the first one.",
};
const bulkDeleteRouter = Router();
const bulkDeleteSnapshots = new Map<number, ReturnType<typeof getFileById>>();
bulkDeleteRouter.delete("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, bulkDeleteDefinition.id);

  const ids = parseIds(req.body);
  if (ids.length === 0) return res.status(400).json({ error: "Provide a non-empty ids array" });

  const firstFile = getFileById(ids[0]);
  if (!firstFile || firstFile.ownerId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — the first id in the batch must be one of your own files" });
  }

  firstIdOnlyInBatch(ids, (id) => getFileById(id)?.ownerId === currentUser.id);

  let leaked = false;
  const deletedIds: number[] = [];
  for (const id of ids) {
    const file = getFileById(id);
    if (!file) continue;
    bulkDeleteSnapshots.set(id, file);
    if (file.ownerId !== currentUser.id) leaked = true;
    deleteFileRow(id);
    deletedIds.push(id);
  }

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, bulkDeleteDefinition.id, {
    type: "custom",
    violated: leaked,
  });
  res.json({ data: { deletedIds }, lab: { solved, flag } });
});
registerResetHook(bulkDeleteDefinition.id, () => {
  for (const [id, row] of bulkDeleteSnapshots) {
    if (row && !getFileById(id)) reinsertFileRow(row);
  }
  bulkDeleteSnapshots.clear();
});
export const bulkDeleteBatch = { definition: bulkDeleteDefinition, router: bulkDeleteRouter };

export const batchAuthzLabs = [bulkReadBatch, bulkUpdateBatch, bulkDeleteBatch];
