import type { Difficulty } from "../types/lab";

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
  expert: "Expert",
  pro: "Pro",
};

export function difficultyBadgeClasses(difficulty: Difficulty): string {
  switch (difficulty) {
    case "beginner":
      return "text-success-700 bg-success-50 border-success-500/20";
    case "intermediate":
    case "advanced":
      return "text-warning-700 bg-warning-50 border-warning-500/20";
    default:
      return "text-danger-700 bg-danger-50 border-danger-500/20";
  }
}
