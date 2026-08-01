import { describe, it, expect, beforeAll } from "vitest";
import { setupTestDatabase, agentAs } from "./testHelpers";
import { db } from "../server/db/client";
import { files as filesTable } from "../server/db/schema";
import { eq } from "drizzle-orm";

beforeAll(async () => {
  await setupTestDatabase();
});

describe("Category 1 — IDOR Fundamentals", () => {
  it("solves numeric-user-idor: alice viewing bob's account", async () => {
    const alice = await agentAs("alice@acme.test");
    const own = await alice.get("/api/lab/idor-fundamentals-numeric-user/1");
    expect(own.body.lab.solved).toBe(false);

    const res = await alice.get("/api/lab/idor-fundamentals-numeric-user/2");
    expect(res.status).toBe(200);
    expect(res.body.lab.solved).toBe(true);
    expect(res.body.lab.flag).toMatch(/^AUTHZLAB\{/);
  });
});

describe("Category 2 — User & Profile Objects", () => {
  it("solves edit-profile: alice writing to bob's profile", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.put("/api/lab/user-profile-objects-edit-profile/2").send({ bio: "pwned" });
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 3 — Orders & Transactions", () => {
  it("solves view-order: alice reading bob's order", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/orders-transactions-view-order/3");
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 4 — Files & Documents", () => {
  it("solves notification: alice reading bob's notification", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/files-documents-notification/2");
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 5 — API BOLA", () => {
  it("solves the multi-id lab correctly: own order + stranger's invoice, but blocks stranger's order", async () => {
    const alice = await agentAs("alice@acme.test");
    const blocked = await alice.get("/api/lab/api-bola-multi-id/order/3/invoice/3");
    expect(blocked.status).toBe(403);

    const solved = await alice.get("/api/lab/api-bola-multi-id/order/1/invoice/3");
    expect(solved.body.lab.solved).toBe(true);
  });
});

describe("Category 6 — Horizontal Privilege Escalation", () => {
  it("solves the combined order chain via PATCH", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.patch("/api/lab/horizontal-escalation-order-chain/3").send({ status: "hacked" });
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 7 — Vertical Privilege Escalation", () => {
  it("solves role-param-manipulation and reset correctly restores the original role", async () => {
    const alice = await agentAs("alice@acme.test");
    const before = await alice.get("/api/auth/me");
    expect(before.body.role).toBe("user");

    const exploit = await alice.post("/api/lab/vertical-escalation-role-param-manipulation/join-beta").send({ role: "admin" });
    expect(exploit.body.lab.solved).toBe(true);

    const escalated = await alice.get("/api/auth/me");
    expect(escalated.body.role).toBe("admin");

    await alice.post("/api/labs/vertical-escalation-role-param-manipulation/reset");
    const after = await alice.get("/api/auth/me");
    expect(after.body.role).toBe("user");
  });
});

describe("Category 8 — Function-Level Authorization", () => {
  it("solves the hidden admin broadcast endpoint as a plain user", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.post("/api/lab/function-level-authz-hidden-admin/broadcast").send({ message: "hi" });
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 9 — Multi-Tenant Authorization", () => {
  it("solves cross-tenant order access (Acme user reading a Beta order)", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/multi-tenant-authz-order/5");
    expect(res.body.lab.solved).toBe(true);
  });

  it("does not solve for an order within the caller's own organization", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/multi-tenant-authz-order/3"); // bob's order, same org
    expect(res.body.lab.solved).toBe(false);
  });
});

describe("Category 10 — Nested Object Authorization", () => {
  it("blocks a foreign parent order but solves via a legitimate order + mismatched invoice", async () => {
    const alice = await agentAs("alice@acme.test");
    const blocked = await alice.get("/api/lab/nested-object-authz-order-invoice/3/invoice/3");
    expect(blocked.status).toBe(403);

    const solved = await alice.get("/api/lab/nested-object-authz-order-invoice/1/invoice/3");
    expect(solved.body.lab.solved).toBe(true);
  });
});

describe("Category 11 — Indirect Object References", () => {
  it("solves mapped-opaque-id using another user's real publicId", async () => {
    const bobFile = db.select().from(filesTable).where(eq(filesTable.id, 4)).get();
    expect(bobFile).toBeTruthy();
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get(`/api/lab/indirect-references-mapped-opaque-id/${bobFile!.publicId}`);
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 12 — HTTP Method Authorization", () => {
  it("GET is genuinely protected while PUT on the same id is not", async () => {
    const alice = await agentAs("alice@acme.test");
    const blockedGet = await alice.get("/api/lab/http-method-authz-get-protected-put-not/2");
    expect(blockedGet.status).toBe(403);

    const vulnerablePut = await alice.put("/api/lab/http-method-authz-get-protected-put-not/2").send({ bio: "x" });
    expect(vulnerablePut.body.lab.solved).toBe(true);
  });
});

describe("Category 13 — Batch/Bulk Authorization", () => {
  it("is positional: stranger-first is blocked, own-id-first with a stranger appended leaks", async () => {
    const alice = await agentAs("alice@acme.test");
    const blocked = await alice.post("/api/lab/batch-authz-bulk-read").send({ ids: [3, 1] });
    expect(blocked.status).toBe(403);

    const leaked = await alice.post("/api/lab/batch-authz-bulk-read").send({ ids: [1, 3] });
    expect(leaked.body.lab.solved).toBe(true);
  });
});

describe("Category 14 — Property-Level Authorization", () => {
  it("solves mass-assignment-org by creating an order under a foreign organization", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.post("/api/lab/property-level-authz-mass-assignment-org/create").send({ total: 10, organizationId: 2 });
    expect(res.body.lab.solved).toBe(true);
    expect(res.body.data.organizationId).toBe(2);
  });
});

describe("Category 15 — GraphQL Authorization", () => {
  it("solves the object-BOLA field via a raw GraphQL query", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice
      .post("/api/graphql")
      .send({ query: "{ user(id: 2) { id profile { privateNotes } } }" });
    expect(res.status).toBe(200);
    expect(res.body.errors).toBeUndefined();
    expect(res.body.data.user.profile.privateNotes).toBeTruthy();
  });

  it("correctly blocks a stranger's order at the secure top-level field", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.post("/api/graphql").send({ query: "{ order(id: 3) { id } }" });
    expect(res.body.errors?.[0]?.message).toMatch(/Forbidden/);
  });
});

describe("Category 16 — Advanced/Chained Authorization", () => {
  it("solves the batch invoice exfiltration chain across organizations", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.post("/api/lab/advanced-chained-batch-exfil-invoices").send({ ids: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 17 — Real-World Bug Bounty Scenarios", () => {
  it("solves export-my-data via the userId override", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/real-world-scenarios-export-my-data?userId=2");
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("Category 18 — Authorization Bypass Techniques", () => {
  it("solves parameter pollution: last orderId wins over the validated first", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/bypass-techniques-parameter-pollution?orderId=1&orderId=3");
    expect(res.body.lab.solved).toBe(true);
  });

  it("solves the case-sensitivity bypass via a differently-cased path", async () => {
    const alice = await agentAs("alice@acme.test");
    const blocked = await alice.get("/api/lab/bypass-techniques-case-sensitivity/users");
    expect(blocked.status).toBe(403);

    const bypassed = await alice.get("/api/lab/bypass-techniques-case-sensitivity/Users");
    expect(bypassed.body.lab.solved).toBe(true);
  });

  it("solves path normalization via an encoded traversal segment", async () => {
    const alice = await agentAs("alice@acme.test");
    const res = await alice.get("/api/lab/bypass-techniques-path-normalization/1/..%2f3");
    expect(res.body.lab.solved).toBe(true);
  });
});

describe("destructive lab reset hygiene", () => {
  it("delete + reset restores the exact original file content", async () => {
    const alice = await agentAs("alice@acme.test");
    const before = await alice.get("/api/lab/idor-fundamentals-file/3");
    const originalContent = before.body.data.content;

    const del = await alice.delete("/api/lab/files-documents-delete-file/3");
    expect(del.body.lab.solved).toBe(true);

    const afterDelete = await alice.get("/api/lab/idor-fundamentals-file/3");
    expect(afterDelete.status).toBe(404);

    await alice.post("/api/labs/files-documents-delete-file/reset");
    const restored = await alice.get("/api/lab/idor-fundamentals-file/3");
    expect(restored.status).toBe(200);
    expect(restored.body.data.content).toBe(originalContent);
  });
});
