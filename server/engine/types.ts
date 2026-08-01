export type Difficulty = "beginner" | "intermediate" | "advanced" | "expert" | "pro";

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
  pro: "Pro",
};

export const DIFFICULTY_XP: Record<Difficulty, number> = {
  beginner: 50,
  intermediate: 75,
  advanced: 100,
  expert: 150,
  pro: 200,
};

/**
 * Metadata for a single lab. `id` must be globally unique and stable (it's
 * the primary key used in lab_progress) — format: "<category-slug>-<slug>".
 * The actual vulnerable route handler lives in server/labs/<tier>/*, wired
 * up separately; this object is what the dashboard/lab-detail UI reads.
 */
export type LabDefinition = {
  id: string;
  title: string;
  categorySlug: string;
  difficulty: Difficulty;
  description: string;
  objective: string;
  vulnerabilityType: string;
  method: string;
  endpointHint: string;
  hints: string[];
  xp: number;
  solution: string;
  remediation: string;
};
