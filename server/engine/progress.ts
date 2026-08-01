import { db } from "../db/client";
import { labProgress } from "../db/schema";
import { and, eq } from "drizzle-orm";

export type ProgressStatus = "not_started" | "in_progress" | "completed";

function getRow(userId: number, labId: string) {
  return db
    .select()
    .from(labProgress)
    .where(and(eq(labProgress.userId, userId), eq(labProgress.labId, labId)))
    .get();
}

function ensureRow(userId: number, labId: string) {
  const existing = getRow(userId, labId);
  if (existing) return existing;
  return db.insert(labProgress).values({ userId, labId }).returning().get();
}

export function getAllProgressForUser(userId: number) {
  return db.select().from(labProgress).where(eq(labProgress.userId, userId)).all();
}

export function getProgress(userId: number, labId: string) {
  return getRow(userId, labId) ?? { status: "not_started" as ProgressStatus, hintsUsedCount: 0, attempts: 0 };
}

export function recordAttempt(userId: number, labId: string) {
  const row = ensureRow(userId, labId);
  db.update(labProgress)
    .set({
      attempts: row.attempts + 1,
      status: row.status === "not_started" ? "in_progress" : row.status,
    })
    .where(eq(labProgress.id, row.id))
    .run();
}

export function useHint(userId: number, labId: string, hintIndex: number, totalHints: number) {
  const row = ensureRow(userId, labId);
  const nextCount = Math.max(row.hintsUsedCount, Math.min(hintIndex + 1, totalHints));
  db.update(labProgress)
    .set({ hintsUsedCount: nextCount, status: row.status === "not_started" ? "in_progress" : row.status })
    .where(eq(labProgress.id, row.id))
    .run();
  return nextCount;
}

export function markCompleted(userId: number, labId: string) {
  const row = ensureRow(userId, labId);
  if (row.status === "completed") return row;
  return db
    .update(labProgress)
    .set({ status: "completed", completedAt: new Date().toISOString() })
    .where(eq(labProgress.id, row.id))
    .returning()
    .get();
}

export function resetProgress(userId: number, labId: string) {
  const existing = getRow(userId, labId);
  if (!existing) return;
  db.delete(labProgress).where(eq(labProgress.id, existing.id)).run();
}
