import { Router } from "express";
import type { LabDefinition, Difficulty } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { existsOnly } from "../../authorization/vulnerable";
import { registerResetHook } from "../../engine/resetHooks";

export type DeleteIdorLabConfig<Row> = {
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
  paramName?: string;
  fetchRow: (id: number) => Row | undefined;
  resolveOwnerId: (row: Row) => number;
  deleteRow: (id: number) => void;
  /** Re-inserts the exact row (same id) — used by the reset hook to undo the delete. */
  reinsertRow: (row: Row) => void;
};

export function createDeleteIdorLab<Row extends { id: number }>(config: DeleteIdorLabConfig<Row>) {
  const paramName = config.paramName ?? "id";

  const definition: LabDefinition = {
    id: config.id,
    title: config.title,
    categorySlug: config.categorySlug,
    difficulty: config.difficulty,
    description: config.description,
    objective: config.objective,
    vulnerabilityType: config.vulnerabilityType,
    method: "DELETE",
    endpointHint: `DELETE /api/lab/${config.id}/:${paramName}`,
    hints: config.hints,
    xp: config.xp,
    solution: config.solution,
    remediation: config.remediation,
  };

  const deletedRows = new Map<number, Row>();

  const router = Router();
  router.delete(`/:${paramName}`, (req, res) => {
    const currentUser = req.currentUser!;
    const rawId = Number(req.params[paramName]);
    if (!Number.isInteger(rawId) || rawId <= 0) {
      return res.status(400).json({ error: `${paramName} must be a positive integer` });
    }

    recordAttempt(currentUser.id, definition.id);

    const row = config.fetchRow(rawId);
    if (!row) return res.status(404).json({ error: "Not found (already deleted? try resetting the lab)" });

    // Intentionally vulnerable: existence is the only check performed here.
    existsOnly();

    deletedRows.set(row.id, row);
    config.deleteRow(row.id);

    const { solved, flag } = completeIfBoundaryViolated(currentUser.id, definition.id, {
      type: "owner",
      actualUserId: currentUser.id,
      expectedOwnerId: config.resolveOwnerId(row),
    });

    res.json({
      data: { deletedId: row.id },
      lab: { solved, flag, yourUserId: currentUser.id },
    });
  });

  registerResetHook(definition.id, () => {
    for (const [id, row] of deletedRows) {
      if (!config.fetchRow(id)) config.reinsertRow(row);
    }
    deletedRows.clear();
  });

  return { definition, router };
}
