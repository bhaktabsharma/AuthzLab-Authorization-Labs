import { completeIfBoundaryViolated } from "../engine/completion";
import { recordAttempt } from "../engine/progress";
import { existsOnly, parentExistsButNotRelationship } from "../authorization/vulnerable";
import type { CurrentUser } from "../middleware/currentUser";
import {
  getUserById,
  getProfileByUserId,
  updateProfileBio,
  getOrderById,
  getInvoiceById,
  getInvoiceByOrderId,
  getOrganizationById,
  getUsersInOrg,
  getReportsInOrg,
} from "../labs/shared/dbHelpers";

export type GraphqlContext = { currentUser: CurrentUser };

const LAB = {
  objectBola: "graphql-authz-object-bola",
  nested: "graphql-authz-nested-object",
  queryAuthz: "graphql-authz-query-authz",
  mutationAuthz: "graphql-authz-mutation-authz",
  crossTenant: "graphql-authz-cross-tenant",
  batchAlias: "graphql-authz-batch-alias",
};

function buildUserNode(userId: number) {
  return {
    id: userId,
    name: () => getUserById(userId)?.name,
    email: () => getUserById(userId)?.email,
    role: () => getUserById(userId)?.role,
    organizationId: () => getUserById(userId)?.organizationId,
    profile: () => {
      const p = getProfileByUserId(userId);
      return p ? { bio: p.bio, phone: p.phone, privateNotes: p.privateNotes } : null;
    },
  };
}

function buildOrderNode(orderId: number, labId: string, checkOverride: boolean) {
  return {
    id: orderId,
    status: () => getOrderById(orderId)?.status,
    total: () => getOrderById(orderId)?.total,
    invoice: (args: { invoiceId?: number }, ctx: GraphqlContext) => {
      if (!checkOverride || args.invoiceId === undefined) {
        // Legitimate path: this order's own real invoice.
        const real = getInvoiceByOrderId(orderId);
        return real ? { id: real.id, amount: real.amount, status: real.status } : null;
      }
      // Vulnerable path: an arbitrary invoiceId override, no relationship check.
      const invoice = getInvoiceById(args.invoiceId);
      if (!invoice) return null;
      parentExistsButNotRelationship(true);
      completeIfBoundaryViolated(ctx.currentUser.id, labId, {
        type: "parent",
        actualParentId: invoice.orderId,
        expectedParentId: orderId,
      });
      return { id: invoice.id, amount: invoice.amount, status: invoice.status };
    },
  };
}

export const rootValue = {
  me: (_args: unknown, ctx: GraphqlContext) => buildUserNode(ctx.currentUser.id),

  user: ({ id }: { id: number }, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.objectBola);
    const user = getUserById(id);
    if (!user) return null;
    existsOnly(); // vulnerable: no ownership check
    completeIfBoundaryViolated(ctx.currentUser.id, LAB.objectBola, {
      type: "owner",
      actualUserId: ctx.currentUser.id,
      expectedOwnerId: user.id,
    });
    return buildUserNode(user.id);
  },

  order: ({ id }: { id: number }, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.nested);
    const order = getOrderById(id);
    if (!order) return null;
    // Correctly checked here — the bug is one level down, in Order.invoice.
    if (order.userId !== ctx.currentUser.id) {
      throw new Error("Forbidden — that order isn't yours");
    }
    return buildOrderNode(order.id, LAB.nested, true);
  },

  orderStatus: ({ id }: { id: number }, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.batchAlias);
    const order = getOrderById(id);
    if (!order) return null;
    existsOnly(); // vulnerable: no ownership check at all on this field
    completeIfBoundaryViolated(ctx.currentUser.id, LAB.batchAlias, {
      type: "owner",
      actualUserId: ctx.currentUser.id,
      expectedOwnerId: order.userId,
    });
    return buildOrderNode(order.id, LAB.batchAlias, false);
  },

  organization: ({ id }: { id: number }, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.crossTenant);
    const org = getOrganizationById(id);
    if (!org) return null;
    existsOnly(); // vulnerable: no tenant check
    completeIfBoundaryViolated(ctx.currentUser.id, LAB.crossTenant, {
      type: "org",
      actualOrgId: ctx.currentUser.organizationId,
      expectedOrgId: org.id,
    });
    return { id: org.id, name: org.name, userCount: getUsersInOrg(org.id).length };
  },

  adminReports: (_args: unknown, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.queryAuthz);
    // Vulnerable: no role check — this organization's reports, unfiltered by role.
    const reports = ctx.currentUser.organizationId
      ? getReportsInOrg(ctx.currentUser.organizationId)
      : [];
    completeIfBoundaryViolated(ctx.currentUser.id, LAB.queryAuthz, {
      type: "role",
      actualRole: ctx.currentUser.role,
      requiredRoles: ["admin", "org_manager", "super_admin"],
    });
    return reports.map((r) => ({ id: r.id, title: r.title, body: r.body, organizationId: r.organizationId }));
  },

  updateProfileBio: ({ userId, bio }: { userId: number; bio: string }, ctx: GraphqlContext) => {
    recordAttempt(ctx.currentUser.id, LAB.mutationAuthz);
    const user = getUserById(userId);
    if (!user) return null;
    existsOnly(); // vulnerable: no ownership check on the mutation
    updateProfileBio(userId, bio);
    completeIfBoundaryViolated(ctx.currentUser.id, LAB.mutationAuthz, {
      type: "owner",
      actualUserId: ctx.currentUser.id,
      expectedOwnerId: userId,
    });
    return buildUserNode(userId);
  },
};

export const GRAPHQL_LAB_IDS = LAB;
