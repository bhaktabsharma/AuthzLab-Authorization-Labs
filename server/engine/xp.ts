import { getAllLabs } from "./registry";
import { getAllProgressForUser } from "./progress";

const XP_PER_LEVEL = 150;

export function computeXpAndLevel(userId: number) {
  const labsById = new Map(getAllLabs().map((l) => [l.id, l]));
  const progress = getAllProgressForUser(userId);

  let xp = 0;
  let hintsUsedCount = 0;
  let completed = 0;

  for (const row of progress) {
    hintsUsedCount += row.hintsUsedCount;
    if (row.status === "completed") {
      completed += 1;
      const lab = labsById.get(row.labId);
      if (lab) xp += lab.xp;
    }
  }

  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const xpIntoLevel = xp % XP_PER_LEVEL;

  return { xp, level, xpIntoLevel, xpPerLevel: XP_PER_LEVEL, completed, hintsUsedCount };
}
