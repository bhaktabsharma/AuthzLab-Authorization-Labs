export type CategoryMeta = {
  slug: string;
  number: number;
  title: string;
  description: string;
  plannedCount: number;
};

export const CATEGORIES: CategoryMeta[] = [
  { slug: "idor-fundamentals", number: 1, title: "IDOR Fundamentals", description: "Numeric and sequential object references with no ownership check at all.", plannedCount: 10 },
  { slug: "user-profile-objects", number: 2, title: "User & Profile Objects", description: "Reading, editing, and deleting another user's profile data.", plannedCount: 5 },
  { slug: "orders-transactions", number: 3, title: "Orders & Transactions", description: "Orders, receipts, and payment methods across accounts.", plannedCount: 5 },
  { slug: "files-documents", number: 4, title: "Files & Documents", description: "Images, documents, reports, and notifications.", plannedCount: 6 },
  { slug: "api-bola", number: 5, title: "API BOLA", description: "Broken object-level authorization across REST-style API surfaces.", plannedCount: 12 },
  { slug: "horizontal-escalation", number: 6, title: "Horizontal Privilege Escalation", description: "User A reaching User B's profile, files, orders, tickets, messages, notifications, API resources, and account settings.", plannedCount: 9 },
  { slug: "vertical-escalation", number: 7, title: "Vertical Privilege Escalation", description: "An escalation ladder from plain user up through moderator, staff, org manager, admin, and super admin.", plannedCount: 9 },
  { slug: "function-level-authz", number: 8, title: "Function-Level Authorization", description: "Hidden admin/staff/moderator functions the backend never actually gates.", plannedCount: 6 },
  { slug: "multi-tenant-authz", number: 9, title: "Multi-Tenant Authorization", description: "Company A reaching Company B's users, files, orders, invoices, projects, documents, and tickets.", plannedCount: 11 },
  { slug: "nested-object-authz", number: 10, title: "Nested Object Authorization", description: "Parent access verified, child-to-parent relationship never checked.", plannedCount: 6 },
  { slug: "indirect-references", number: 11, title: "Indirect Object References", description: "UUIDs, tokens, and encoded ids — unpredictable is not the same as authorized.", plannedCount: 5 },
  { slug: "http-method-authz", number: 12, title: "HTTP Method Authorization", description: "Read is protected; write or delete on the same resource isn't.", plannedCount: 4 },
  { slug: "batch-authz", number: 13, title: "Batch / Bulk Authorization", description: "Bulk endpoints that only validate the first object id in the request.", plannedCount: 3 },
  { slug: "property-level-authz", number: 14, title: "Property-Level Authorization", description: "Mass assignment and hidden fields that let you set what you shouldn't.", plannedCount: 4 },
  { slug: "graphql-authz", number: 15, title: "GraphQL Authorization", description: "Object, nested, query, and mutation authorization over GraphQL.", plannedCount: 6 },
  { slug: "advanced-chained", number: 16, title: "Advanced Authorization", description: "Chains of smaller authorization bugs combined into a full compromise.", plannedCount: 5 },
  { slug: "real-world-scenarios", number: 17, title: "Real-World Bug Bounty Scenarios", description: "Realistic product features (exports, referrals, webhooks) with an authorization flaw as the root cause.", plannedCount: 5 },
  { slug: "bypass-techniques", number: 18, title: "Authorization Bypass Techniques", description: "Parameter pollution, path/case tricks, method override, caching, and race conditions used to get past a half-fixed control.", plannedCount: 10 },
];

export const TOTAL_PLANNED_LABS = CATEGORIES.reduce((sum, c) => sum + c.plannedCount, 0);
