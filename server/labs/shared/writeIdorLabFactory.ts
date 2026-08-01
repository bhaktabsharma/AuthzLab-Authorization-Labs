import { Router } from "express";
import type { RequestHandler } from "express";
import type { LabDefinition, Difficulty } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { existsOnly } from "../../authorization/vulnerable";
import { registerResetHook } from "../../engine/resetHooks";

export type WriteIdorLabConfig<Row> = {
  id: string;
  title: string;
  categorySlug: string;
  difficulty: Difficulty;
  description: string;
  objective: string;
  hints: string[];
  xp: number;
  vulnerabilityType: string;
  solution: string;
  remediation: string;
  method?: "PUT" | "PATCH" | "DELETE";
  paramName?: string;
  fetchRow: (id: number) => Row | undefined;
  /** Applies the request body to the row (already restricted to editable fields) and persists it. */
  applyUpdate: (id: number, body: Record<string, unknown>) => void;
  /** Restores the row to exactly this snapshot (used by the reset hook). */
  restoreRow: (row: Row) => void;
  toResponse: (row: Row) => unknown;
} & (
  | { boundary?: "owner"; resolveOwnerId: (row: Row) => number }
  | { boundary: "org"; resolveOrgId: (row: Row) => number | null }
);

export function createWriteIdorLab<Row extends { id: number }>(config: WriteIdorLabConfig<Row>) {
  const paramName = config.paramName ?? "id";
  const method = config.method ?? "PATCH";

  const definition: LabDefinition = {
    id: config.id,
    title: config.title,
    categorySlug: config.categorySlug,
    difficulty: config.difficulty,
    description: config.description,
    objective: config.objective,
    vulnerabilityType: config.vulnerabilityType,
    method,
    endpointHint: `${method} /api/lab/${config.id}/:${paramName}`,
    hints: config.hints,
    xp: config.xp,
    solution: config.solution,
    remediation: config.remediation,
  };

  // Remembers the value a row had the first time this lab touched it, so
  // "Reset lab" can put it back — keyed by row id.
  const snapshots = new Map<number, Row>();

  const router = Router();
  const handler: RequestHandler = (req, res) => {
    const currentUser = req.currentUser!;
    const rawId = Number(req.params[paramName]);
    if (!Number.isInteger(rawId) || rawId <= 0) {
      return res.status(400).json({ error: `${paramName} must be a positive integer` });
    }

    recordAttempt(currentUser.id, definition.id);

    const before = config.fetchRow(rawId);
    if (!before) return res.status(404).json({ error: "Not found" });

    if (!snapshots.has(rawId)) snapshots.set(rawId, before);

    // Intentionally vulnerable: existence is the only check performed here.
    existsOnly();

    config.applyUpdate(rawId, (req.body ?? {}) as Record<string, unknown>);
    const after = config.fetchRow(rawId)!;

    const { solved, flag } =
      config.boundary === "org"
        ? completeIfBoundaryViolated(currentUser.id, definition.id, {
            type: "org",
            actualOrgId: currentUser.organizationId,
            expectedOrgId: config.resolveOrgId(before),
          })
        : completeIfBoundaryViolated(currentUser.id, definition.id, {
            type: "owner",
            actualUserId: currentUser.id,
            expectedOwnerId: config.resolveOwnerId(before),
          });

    res.json({
      data: config.toResponse(after),
      lab: { solved, flag, yourUserId: currentUser.id },
    });
  };

  if (method === "PUT") router.put(`/:${paramName}`, handler);
  else if (method === "DELETE") router.delete(`/:${paramName}`, handler);
  else router.patch(`/:${paramName}`, handler);

  registerResetHook(definition.id, () => {
    for (const [, snapshot] of snapshots) {
      config.restoreRow(snapshot);
    }
    snapshots.clear();
  });

  return { definition, router };
}
