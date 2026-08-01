import crypto from "node:crypto";

const SECRET = process.env.SESSION_SECRET || "change-me-its-a-local-lab";

/** A stable, human-shareable flag for a given lab on this install. */
export function computeFlag(labId: string): string {
  const digest = crypto.createHmac("sha256", SECRET).update(labId).digest("hex").slice(0, 12);
  return `AUTHZLAB{${labId}_${digest}}`;
}

export function isCorrectFlag(labId: string, submitted: string): boolean {
  return computeFlag(labId) === submitted.trim();
}
