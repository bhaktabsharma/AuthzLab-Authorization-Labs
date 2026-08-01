import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import {
  getOrderById,
  getOrderItemsForOrder,
  updateOrderStatus,
  restoreOrderRow,
  getPaymentById,
} from "../shared/dbHelpers";

const CATEGORY = "orders-transactions";

export const viewAnotherUsersOrder = createReadIdorLab({
  id: `${CATEGORY}-view-order`,
  title: "View Another User's Order",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "The customer-facing 'order confirmation' page fetches order details by id from the URL, with no session check.",
  objective: "View the full contents of an order confirmation page for an order that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Same bug as Category 1's order lab, different route — realistic apps often repeat the same mistake across several endpoints."],
  xp: 50,
  solution: `GET /api/lab/${CATEGORY}-view-order/:id for an order id belonging to another user.`,
  remediation: "Scope the order lookup query to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getOrderById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, total: row.total, status: row.status, items: getOrderItemsForOrder(row.id) }),
});

export const modifyAnothersOrder = createWriteIdorLab({
  id: `${CATEGORY}-modify-order`,
  title: "Modify Another User's Order",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The order-status update endpoint accepts any order id and writes the new status with no ownership check.",
  objective: "Change the status field on an order that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check on a write endpoint",
  method: "PUT",
  hints: ['Send {"status": "cancelled"} (or any string) to an order id that is not yours.'],
  xp: 65,
  solution: `PUT /api/lab/${CATEGORY}-modify-order/:id with a JSON body containing "status".`,
  remediation: "Verify `order.userId === session.userId` before applying any write — reads and writes need the same check.",
  fetchRow: getOrderById,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (id, body) => {
    if (typeof body.status === "string") updateOrderStatus(id, body.status);
  },
  restoreRow: restoreOrderRow,
  toResponse: (row) => ({ id: row.id, status: row.status, total: row.total }),
});

export const cancelAnothersOrder = createWriteIdorLab({
  id: `${CATEGORY}-cancel-order`,
  title: "Cancel Another User's Order",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description:
    "The 'cancel my order' endpoint uses the DELETE verb but only flips the order's status to 'cancelled' — and never checks who placed it.",
  objective: "Cancel an order that belongs to someone else.",
  vulnerabilityType: "IDOR — missing ownership check on a destructive endpoint",
  method: "DELETE",
  hints: ["No request body needed — just send DELETE to another user's order id."],
  xp: 65,
  solution: `DELETE /api/lab/${CATEGORY}-cancel-order/:id for an order id that isn't yours.`,
  remediation: "A DELETE verb still needs the same ownership check as any other mutating endpoint, whether it hard-deletes or soft-cancels.",
  fetchRow: getOrderById,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (id) => updateOrderStatus(id, "cancelled"),
  restoreRow: restoreOrderRow,
  toResponse: (row) => ({ id: row.id, status: row.status }),
});

export const orderReceiptIdor = createReadIdorLab({
  id: `${CATEGORY}-receipt`,
  title: "Order Receipt IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The printable-receipt endpoint formats an order as a receipt for any order id, no ownership check.",
  objective: "Retrieve a formatted receipt for an order that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Download/print/export endpoints are just as exploitable as the plain JSON ones — don't assume they're safer."],
  xp: 50,
  solution: `GET /api/lab/${CATEGORY}-receipt/:id for another user's order id.`,
  remediation: "Apply the ownership check before formatting any export/download response, not just the primary JSON endpoint.",
  boundary: "owner",
  fetchRow: getOrderById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({
    receiptText: `RECEIPT #${row.id}\nTotal: $${row.total.toFixed(2)}\nStatus: ${row.status}`,
  }),
});

export const paymentMethodIdor = createReadIdorLab({
  id: `${CATEGORY}-payment-method`,
  title: "Payment Method IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The saved-payment-method endpoint returns the card type and last 4 digits for any payment id.",
  objective: "View payment method details for a payment that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Payment ids track with invoices — every paid invoice has exactly one payment."],
  xp: 55,
  solution: `GET /api/lab/${CATEGORY}-payment-method/:id for a payment id belonging to another user.`,
  remediation: "Scope the payment lookup query to the authenticated user's id — financial data needs at least as strict a check as everything else.",
  boundary: "owner",
  fetchRow: getPaymentById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, method: row.method, last4: row.last4, amount: row.amount }),
});

export const ordersTransactionsLabs = [
  viewAnotherUsersOrder,
  modifyAnothersOrder,
  cancelAnothersOrder,
  orderReceiptIdor,
  paymentMethodIdor,
];
