import { Router } from "express";
import { db } from "../db/client";
import { users, organizations } from "../db/schema";
import { eq } from "drizzle-orm";
import { comparePassword, DEFAULT_PASSWORD } from "../auth/password";
import { requireAuth } from "../middleware/currentUser";

export const authRouter = Router();

/**
 * Public list of the seeded practice accounts, for the login screen's
 * account switcher. This is a convenience feature of the training tool
 * itself (all passwords are intentionally the same known value for a local
 * lab) — it is not part of any authorization challenge, and normal password
 * verification still happens on /login.
 */
authRouter.get("/accounts", (_req, res) => {
  const rows = db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      organizationId: users.organizationId,
    })
    .from(users)
    .all();

  const orgs = db.select().from(organizations).all();
  const orgById = new Map(orgs.map((o) => [o.id, o.name]));

  res.json({
    defaultPassword: DEFAULT_PASSWORD,
    accounts: rows.map((r) => ({
      ...r,
      organizationName: r.organizationId ? orgById.get(r.organizationId) ?? null : null,
    })),
  });
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const user = db
    .select()
    .from(users)
    .where(eq(users.email, String(email).toLowerCase()))
    .get();

  if (!user) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const ok = await comparePassword(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  req.session.userId = user.id;
  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
  });
});

authRouter.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ ok: true });
  });
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json(req.currentUser);
});
