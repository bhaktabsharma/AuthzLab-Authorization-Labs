export type CategoryWithProgress = {
  slug: string;
  number: number;
  title: string;
  description: string;
  plannedCount: number;
  registeredCount: number;
  completedCount: number;
};

export type DashboardStats = {
  totalPlannedLabs: number;
  totalRegisteredLabs: number;
  completed: number;
  remaining: number;
  completionPercent: number;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpPerLevel: number;
  hintsUsedCount: number;
};

export type Difficulty = "beginner" | "intermediate" | "advanced" | "expert" | "pro";
export type LabStatus = "not_started" | "in_progress" | "completed";

export type LabSummary = {
  id: string;
  title: string;
  categorySlug: string;
  difficulty: Difficulty;
  description: string;
  objective: string;
  vulnerabilityType: string;
  method: string;
  endpointHint: string;
  xp: number;
  totalHints: number;
  revealedHints: string[];
  status: LabStatus;
  hintsUsedCount: number;
  attempts: number;
};

export type LabDetail = LabSummary & {
  solution: string | null;
  remediation: string | null;
};
