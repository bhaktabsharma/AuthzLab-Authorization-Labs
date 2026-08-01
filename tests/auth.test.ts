import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app, setupTestDatabase, agentAs } from "./testHelpers";
import { DEFAULT_PASSWORD } from "../server/auth/password";

beforeAll(async () => {
  await setupTestDatabase();
});

describe("auth flow", () => {
  it("lists seed accounts publicly", async () => {
    const res = await request(app).get("/api/auth/accounts");
    expect(res.status).toBe(200);
    expect(res.body.defaultPassword).toBe(DEFAULT_PASSWORD);
    const emails = res.body.accounts.map((a: { email: string }) => a.email);
    expect(emails).toContain("alice@acme.test");
    expect(emails).toContain("superadmin@authzlab.test");
  });

  it("rejects /me when not authenticated", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("rejects an incorrect password", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "alice@acme.test", password: "wrong-password" });
    expect(res.status).toBe(401);
  });

  it("logs in and persists the session across requests", async () => {
    const agent = await agentAs("alice@acme.test");
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("alice@acme.test");
    expect(me.body.role).toBe("user");
  });

  it("logs out and invalidates the session", async () => {
    const agent = await agentAs("bob@acme.test");
    await agent.post("/api/auth/logout");
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(401);
  });
});
