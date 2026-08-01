import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { GRAPHQL_LAB_IDS } from "../../graphql/resolvers";

const CATEGORY = "graphql-authz";

// All six labs share the single POST /api/graphql endpoint — each lab's
// router just points learners there for discoverability/consistency with
// every other category.
function pointerRouter(exampleQuery: string) {
  const router = Router();
  router.get("/", (_req, res) => {
    res.json({
      message: "This lab uses the shared GraphQL endpoint.",
      endpoint: "POST /api/graphql",
      exampleQuery,
    });
  });
  return router;
}

export const graphqlObjectBola = {
  definition: {
    id: GRAPHQL_LAB_IDS.objectBola,
    title: "GraphQL Object BOLA",
    categorySlug: CATEGORY,
    difficulty: "advanced",
    description: "The `user(id)` query resolves any user by id, including their profile's private notes, with no ownership check.",
    objective: "Query another user's profile.privateNotes through the user(id) field.",
    vulnerabilityType: "BOLA — GraphQL object-level authorization",
    method: "POST",
    endpointHint: `query {\n  user(id: 2) {\n    id\n    name\n    profile {\n      privateNotes\n    }\n  }\n}`,
    hints: [
      "Start with `{ me { id profile { privateNotes } } }` to see the normal, legitimate shape.",
      "Now swap to `user(id: <someone else's id>)` instead of `me`.",
    ],
    xp: 90,
    solution: `query { user(id: <another user's id>) { profile { privateNotes } } }`,
    remediation: "Check ownership inside the `user` resolver, the same as any REST endpoint — a GraphQL field is still just a function receiving an id.",
  } satisfies LabDefinition,
  router: pointerRouter(`query {\n  user(id: 2) {\n    id\n    name\n    profile {\n      privateNotes\n    }\n  }\n}`),
};

export const graphqlNestedObject = {
  definition: {
    id: GRAPHQL_LAB_IDS.nested,
    title: "GraphQL Nested Object Authorization",
    categorySlug: CATEGORY,
    difficulty: "expert",
    description:
      "`order(id)` correctly checks that the order is yours. But its nested `invoice` field accepts an optional `invoiceId` override argument that skips the relationship check entirely.",
    objective: "Use your own order id at the top level, but override the nested invoice field with someone else's invoice id.",
    vulnerabilityType: "Broken nested-object authorization over GraphQL",
    method: "POST",
    endpointHint: `query {\n  order(id: 1) {\n    id\n    status\n    invoice(invoiceId: 3) {\n      id\n      amount\n      status\n    }\n  }\n}`,
    hints: [
      "First try `order(id: <a stranger's order>) { id } }` — confirm you get an error; that check really works.",
      "Now use one of YOUR OWN order ids at the top level, and pass a stranger's invoice id into the nested `invoice(invoiceId: ...)` argument.",
    ],
    xp: 110,
    solution: `query { order(id: <your own order id>) { invoice(invoiceId: <another user's invoice id>) { amount } } }`,
    remediation: "Nested resolvers need their own authorization checks too — an override argument on a 'relationship' field is exactly as dangerous as an unchecked top-level id.",
  } satisfies LabDefinition,
  router: pointerRouter(`query {\n  order(id: 1) {\n    id\n    status\n    invoice(invoiceId: 3) {\n      id\n      amount\n      status\n    }\n  }\n}`),
};

export const graphqlQueryAuthz = {
  definition: {
    id: GRAPHQL_LAB_IDS.queryAuthz,
    title: "GraphQL Query Authorization",
    categorySlug: CATEGORY,
    difficulty: "advanced",
    description: "The `adminReports` query returns your organization's internal reports — meant for admins and org managers only, but reachable by any role.",
    objective: "Retrieve adminReports without holding an admin/org-manager role.",
    vulnerabilityType: "Broken function-level authorization over GraphQL",
    method: "POST",
    endpointHint: `query {\n  adminReports {\n    id\n    title\n    body\n  }\n}`,
    hints: ["No arguments needed — the query itself just never checks your role."],
    xp: 90,
    solution: `query { adminReports { title body } }`,
    remediation: "Check the caller's role inside the resolver — GraphQL query fields need the same function-level checks as REST endpoints.",
  } satisfies LabDefinition,
  router: pointerRouter(`query {\n  adminReports {\n    id\n    title\n    body\n  }\n}`),
};

export const graphqlMutationAuthz = {
  definition: {
    id: GRAPHQL_LAB_IDS.mutationAuthz,
    title: "GraphQL Mutation Authorization",
    categorySlug: CATEGORY,
    difficulty: "expert",
    description: "The `updateProfileBio` mutation writes to any user's profile by id, with no ownership check.",
    objective: "Change another user's profile bio via the updateProfileBio mutation.",
    vulnerabilityType: "BOLA — GraphQL mutation with no object-level authorization",
    method: "POST",
    endpointHint: `mutation {\n  updateProfileBio(userId: 2, bio: "edited via graphql") {\n    id\n    profile {\n      bio\n    }\n  }\n}`,
    hints: ["Mutations need exactly the same ownership checks as queries — this one just doesn't have one."],
    xp: 110,
    solution: `mutation { updateProfileBio(userId: <another user's id>, bio: "...") { id } }`,
    remediation: "Check `userId === session.userId` inside the mutation resolver before writing anything.",
  } satisfies LabDefinition,
  router: pointerRouter(`mutation {\n  updateProfileBio(userId: 2, bio: "edited via graphql") {\n    id\n    profile {\n      bio\n    }\n  }\n}`),
};

export const graphqlCrossTenant = {
  definition: {
    id: GRAPHQL_LAB_IDS.crossTenant,
    title: "GraphQL Cross-Tenant Access",
    categorySlug: CATEGORY,
    difficulty: "advanced",
    description: "The `organization(id)` query returns any organization's info, including its member count, with no tenant check.",
    objective: "Query the other organization's info via the organization(id) field.",
    vulnerabilityType: "IDOR — missing tenant check over GraphQL",
    method: "POST",
    endpointHint: `query {\n  organization(id: 2) {\n    id\n    name\n    userCount\n  }\n}`,
    hints: ["There are two seeded organizations, ids 1 and 2 — try the one that isn't yours."],
    xp: 90,
    solution: `query { organization(id: <the other org's id>) { name userCount } }`,
    remediation: "Compare the requested organization id to the caller's session organization id before returning anything.",
  } satisfies LabDefinition,
  router: pointerRouter(`query {\n  organization(id: 2) {\n    id\n    name\n    userCount\n  }\n}`),
};

export const graphqlBatchAlias = {
  definition: {
    id: GRAPHQL_LAB_IDS.batchAlias,
    title: "GraphQL Batch Query Authorization",
    categorySlug: CATEGORY,
    difficulty: "expert",
    description:
      "The `orderStatus(id)` field has no ownership check at all — and GraphQL lets you request the same field multiple times under different aliases in a single request, fetching several orders (yours and others') in one round trip.",
    objective: "In one request, alias orderStatus twice — once for your own order, once for someone else's.",
    vulnerabilityType: "IDOR — missing object-level authorization, exploited via aliased batch queries",
    method: "POST",
    endpointHint: `query {\n  mine: orderStatus(id: 1) {\n    id\n    status\n  }\n  theirs: orderStatus(id: 3) {\n    id\n    status\n  }\n}`,
    hints: [
      "GraphQL aliases (`mine:` / `theirs:`) let you call the same field twice with different arguments in one HTTP request.",
      "A monitoring system watching 'one object id per request' would miss this entirely — that's exactly why it's worth knowing about.",
    ],
    xp: 110,
    solution: `query { mine: orderStatus(id: <yours>) { status } theirs: orderStatus(id: <a stranger's>) { status } }`,
    remediation: "Authorization has to run per-resolution, not per-request — every aliased call to a field needs the same check as a single call would.",
  } satisfies LabDefinition,
  router: pointerRouter(`query {\n  mine: orderStatus(id: 1) {\n    id\n    status\n  }\n  theirs: orderStatus(id: 3) {\n    id\n    status\n  }\n}`),
};

export const graphqlAuthzLabs = [
  graphqlObjectBola,
  graphqlNestedObject,
  graphqlQueryAuthz,
  graphqlMutationAuthz,
  graphqlCrossTenant,
  graphqlBatchAlias,
];
