import { Router } from "express";
import type { LabDefinition, Difficulty } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { existsOnly } from "../../authorization/vulnerable";

export type ReadIdorLabConfig<Row, Id extends string | number = number> = {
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
  /** URL param name, purely cosmetic for the endpoint hint shown in the UI. */
  paramName?: string;
  /** "number" (default) validates a positive integer; "string" passes the raw param through (e.g. a UUID/publicId). */
  idType?: "number" | "string";
  fetchRow: (id: Id) => Row | undefined;
  toResponse: (row: Row) => unknown;
} & (
  | { boundary: "owner"; resolveOwnerId: (row: Row) => number }
  | { boundary: "org"; resolveOrgId: (row: Row) => number | null }
);

/**
 * Builds a full read-only IDOR lab: GET /api/lab/<id>/:param → looks the row
 * up with NO ownership check (the intentional vulnerability — see
 * authorization/vulnerable.ts#existsOnly), then reports the lab solved the
 * moment the returned row actually belongs to someone other than the
 * requester. Visiting your own resource never solves it.
 */
export function createReadIdorLab<Row, Id extends string | number = number>(
  config: ReadIdorLabConfig<Row, Id>
) {
  const paramName = config.paramName ?? "id";
  const idType = config.idType ?? "number";

  const definition: LabDefinition = {
    id: config.id,
    title: config.title,
    categorySlug: config.categorySlug,
    difficulty: config.difficulty,
    description: config.description,
    objective: config.objective,
    vulnerabilityType: config.vulnerabilityType,
    method: "GET",
    endpointHint: `GET /api/lab/${config.id}/:${paramName}`,
    hints: config.hints,
    xp: config.xp,
    solution: config.solution,
    remediation: config.remediation,
  };

  const router = Router();
  router.get(`/:${paramName}`, (req, res) => {
    const currentUser = req.currentUser!;
    const rawParam = req.params[paramName];

    let id: Id;
    if (idType === "string") {
      id = rawParam as unknown as Id;
    } else {
      const n = Number(rawParam);
      if (!Number.isInteger(n) || n <= 0) {
        return res.status(400).json({ error: `${paramName} must be a positive integer` });
      }
      id = n as unknown as Id;
    }

    recordAttempt(currentUser.id, definition.id);

    const row = config.fetchRow(id);
    if (!row) return res.status(404).json({ error: "Not found" });

    // Intentionally vulnerable: existence is the only check performed here.
    existsOnly();

    const { solved, flag } =
      config.boundary === "owner"
        ? completeIfBoundaryViolated(currentUser.id, definition.id, {
            type: "owner",
            actualUserId: currentUser.id,
            expectedOwnerId: config.resolveOwnerId(row),
          })
        : completeIfBoundaryViolated(currentUser.id, definition.id, {
            type: "org",
            actualOrgId: currentUser.organizationId,
            expectedOrgId: config.resolveOrgId(row),
          });

    res.json({
      data: config.toResponse(row),
      lab: { solved, flag, yourUserId: currentUser.id },
    });
  });

  return { definition, router };
}
