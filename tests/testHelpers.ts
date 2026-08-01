import fs from "node:fs";
import request from "supertest";
import { app } from "../server/app";
import { runMigrations } from "../server/db/migrate";
import { seed } from "../seed/seed";
import { DEFAULT_PASSWORD } from "../server/auth/password";

const DB_FILE = "./test-authzlab.db";

export function resetTestDatabaseFile() {
  for (const suffix of ["", "-wal", "-shm"]) {
    const f = DB_FILE + suffix;
    if (fs.existsSync(f)) fs.rmSync(f);
  }
  if (fs.existsSync("./sessions.sqlite")) fs.rmSync("./sessions.sqlite");
}

export async function setupTestDatabase() {
  resetTestDatabaseFile();
  runMigrations();
  await seed({ force: true });
}

/** Returns a supertest agent already logged in as the given seed account (cookie persists across requests). */
export async function agentAs(email: string) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ email, password: DEFAULT_PASSWORD });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return agent;
}

export { app };
