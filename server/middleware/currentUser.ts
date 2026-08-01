import type { RequestHandler } from "express";
import { db } from "../db/client";
import { users } from "../db/schema";
import { eq } from "drizzle-orm";
import type { Role } from "../authorization/types";

declare module "express-session" {
  interface SessionData {
    userId?: number;
  }
}

export type CurrentUser = {
  id: number;
  email: string;
  name: string;
  role: Role;
  organizationId: number | null;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      currentUser?: CurrentUser;
    }
  }
}

/** Loads req.currentUser from the session, if any. Never rejects the request. */
export const attachCurrentUser: RequestHandler = (req, _res, next) => {
  const userId = req.session.userId;
  if (!userId) return next();

  const row = db.select().from(users).where(eq(users.id, userId)).get();
  if (row) {
    req.currentUser = {
      id: row.id,
      email: row.email,
      name: row.name,
      // The `role` column is plain text at the DB layer (SQLite has no native
      // enum) — this is the single place that string gets narrowed to the
      // app's Role union, so nothing downstream needs to cast it again.
      role: row.role as Role,
      organizationId: row.organizationId ?? null,
    };
  }
  next();
};

/** Requires an authenticated identity. Does NOT check authorization/role. */
export const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.currentUser) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  next();
};
