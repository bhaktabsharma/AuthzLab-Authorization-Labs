import { Router } from "express";
import type { Request, RequestHandler } from "express";
import type { LabDefinition, Difficulty } from "../../engine/types";
import type { Role } from "../../authorization/types";import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";

export type RoleGatedLabConfig = {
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
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Express path, e.g. "/" or "/:id". Defaults to "/". */
  path?: string;
  requiredRoles: Role[];
  /** Performs the actual read/mutation and returns the response payload. */
  handler: (req: Request, currentUserId: number) => unknown;
  /** For labs that mutate shared state, restores it. */
  resetHook?: () => void;
};

export function createRoleGatedLab(config: RoleGatedLabConfig) {
  const path = config.path ?? "/";

  const definition: LabDefinition = {
    id: config.id,
    title: config.title,
    categorySlug: config.categorySlug,
    difficulty: config.difficulty,
    description: config.description,
    objective: config.objective,
    vulnerabilityType: config.vulnerabilityType,
    method: config.method,
    endpointHint: `${config.method} /api/lab/${config.id}${path === "/" ? "" : path}`,
    hints: config.hints,
    xp: config.xp,
    solution: config.solution,
    remediation: config.remediation,
  };

  const router = Router();
  const routeHandler: RequestHandler = (req, res) => {
    const currentUser = req.currentUser!;
    recordAttempt(currentUser.id, definition.id);

    // Intentionally vulnerable: no server-side role check gates this route —
    // see authorization/vulnerable.ts (hiddenInUiOnly / roleFromClientIsTrusted).
    const data = config.handler(req, currentUser.id);

    const { solved, flag } = completeIfBoundaryViolated(currentUser.id, definition.id, {
      type: "role",
      actualRole: currentUser.role,
      requiredRoles: config.requiredRoles,
    });

    res.json({ data, lab: { solved, flag, yourRole: currentUser.role } });
  };

  switch (config.method) {
    case "GET":
      router.get(path, routeHandler);
      break;
    case "POST":
      router.post(path, routeHandler);
      break;
    case "PUT":
      router.put(path, routeHandler);
      break;
    case "PATCH":
      router.patch(path, routeHandler);
      break;
    case "DELETE":
      router.delete(path, routeHandler);
      break;
  }

  if (config.resetHook) registerResetHook(definition.id, config.resetHook);

  return { definition, router };
}
