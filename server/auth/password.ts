import bcrypt from "bcryptjs";

// AuthzLab is a local, offline training tool — every seeded account shares
// this one known password. Authentication is infrastructure here, not a
// challenge, so there is no reason to make credentials hard to find; the
// login screen displays this same value.
export const DEFAULT_PASSWORD = "Password123!";

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}
