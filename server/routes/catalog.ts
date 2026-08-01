import { Router } from "express";
import { requireAuth } from "../middleware/currentUser";
import { CATEGORIES, TOTAL_PLANNED_LABS } from "../engine/categories";
import { getAllLabs, getLab, getLabsByCategory } from "../engine/registry";
import { getAllProgressForUser, getProgress, useHint, resetProgress, markCompleted } from "../engine/progress";
import { computeXpAndLevel } from "../engine/xp";
import { runResetHook } from "../engine/resetHooks";
import { isCorrectFlag } from "../engine/flags";

export const catalogRouter = Router();
catalogRouter.use(requireAuth);

catalogRouter.get("/categories", (req, res) => {
  const userId = req.currentUser!.id;
  const progressRows = getAllProgressForUser(userId);
  const completedLabIds = new Set(
    progressRows.filter((p) => p.status === "completed").map((p) => p.labId)
  );

  const categories = CATEGORIES.map((cat) => {
    const registered = getLabsByCategory(cat.slug);
    const completed = registered.filter((l) => completedLabIds.has(l.id)).length;
    return {
      ...cat,
      registeredCount: registered.length,
      completedCount: completed,
    };
  });

  res.json({ categories, totalPlannedLabs: TOTAL_PLANNED_LABS });
});

catalogRouter.get("/labs", (req, res) => {
  const userId = req.currentUser!.id;
  const categorySlug = typeof req.query.category === "string" ? req.query.category : undefined;
  const labs = categorySlug ? getLabsByCategory(categorySlug) : getAllLabs();

  res.json(
    labs.map((lab) => {
      const progress = getProgress(userId, lab.id);
      // Hints are revealed progressively — never leak un-revealed hints.
      const revealedHints = lab.hints.slice(0, progress.hintsUsedCount);
      return {
        id: lab.id,
        title: lab.title,
        categorySlug: lab.categorySlug,
        difficulty: lab.difficulty,
        description: lab.description,
        objective: lab.objective,
        vulnerabilityType: lab.vulnerabilityType,
        method: lab.method,
        endpointHint: lab.endpointHint,
        xp: lab.xp,
        totalHints: lab.hints.length,
        revealedHints,
        status: progress.status,
        hintsUsedCount: progress.hintsUsedCount,
        attempts: progress.attempts,
      };
    })
  );
});

catalogRouter.get("/labs/:id", (req, res) => {
  const userId = req.currentUser!.id;
  const lab = getLab(req.params.id);
  if (!lab) return res.status(404).json({ error: "Lab not found" });

  const progress = getProgress(userId, lab.id);
  const revealedHints = lab.hints.slice(0, progress.hintsUsedCount);
  const showSolution = progress.status === "completed";

  res.json({
    ...lab,
    hints: undefined,
    revealedHints,
    totalHints: lab.hints.length,
    status: progress.status,
    hintsUsedCount: progress.hintsUsedCount,
    attempts: progress.attempts,
    solution: showSolution ? lab.solution : null,
    remediation: showSolution ? lab.remediation : null,
  });
});

catalogRouter.post("/labs/:id/hint", (req, res) => {
  const userId = req.currentUser!.id;
  const lab = getLab(req.params.id);
  if (!lab) return res.status(404).json({ error: "Lab not found" });

  const progress = getProgress(userId, lab.id);
  if (progress.hintsUsedCount >= lab.hints.length) {
    return res.json({ hint: lab.hints[lab.hints.length - 1], hintsUsedCount: progress.hintsUsedCount });
  }

  const nextIndex = progress.hintsUsedCount;
  const newCount = useHint(userId, lab.id, nextIndex, lab.hints.length);
  res.json({ hint: lab.hints[nextIndex], hintsUsedCount: newCount });
});

catalogRouter.post("/labs/:id/reset", (req, res) => {
  const userId = req.currentUser!.id;
  const lab = getLab(req.params.id);
  if (!lab) return res.status(404).json({ error: "Lab not found" });

  resetProgress(userId, lab.id);
  // Restores any seeded data this lab's route deleted/modified (write/delete
  // IDOR labs register a hook via server/engine/resetHooks.ts).
  runResetHook(lab.id);
  res.json({ ok: true });
});

catalogRouter.post("/labs/:id/submit-flag", (req, res) => {
  const userId = req.currentUser!.id;
  const lab = getLab(req.params.id);
  if (!lab) return res.status(404).json({ error: "Lab not found" });

  const submitted = typeof req.body?.flag === "string" ? req.body.flag : "";
  if (!submitted.trim()) return res.status(400).json({ error: "Provide a flag to submit" });

  const correct = isCorrectFlag(lab.id, submitted);
  if (correct) markCompleted(userId, lab.id);

  res.json({ correct });
});

catalogRouter.get("/stats", (req, res) => {
  const userId = req.currentUser!.id;
  const { xp, level, xpIntoLevel, xpPerLevel, completed, hintsUsedCount } = computeXpAndLevel(userId);
  const totalRegistered = getAllLabs().length;

  res.json({
    totalPlannedLabs: TOTAL_PLANNED_LABS,
    totalRegisteredLabs: totalRegistered,
    completed,
    remaining: Math.max(totalRegistered - completed, 0),
    completionPercent: totalRegistered === 0 ? 0 : Math.round((completed / totalRegistered) * 100),
    xp,
    level,
    xpIntoLevel,
    xpPerLevel,
    hintsUsedCount,
  });
});
