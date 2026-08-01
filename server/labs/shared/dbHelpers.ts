import { db } from "../../db/client";
import {
  users,
  profiles,
  accounts,
  orders,
  orderItems,
  invoices,
  supportTickets,
  ticketMessages,
  files,
  documents,
  organizations,
  payments,
  notifications,
  reports,
  apiTokens,
  comments,
  projects,
  folders,
  workspaces,
} from "../../db/schema";
import { eq } from "drizzle-orm";

export const getUserById = (id: number) => db.select().from(users).where(eq(users.id, id)).get();
export const getProfileById = (id: number) => db.select().from(profiles).where(eq(profiles.id, id)).get();
export const getAccountById = (id: number) => db.select().from(accounts).where(eq(accounts.id, id)).get();
export const getOrderById = (id: number) => db.select().from(orders).where(eq(orders.id, id)).get();
export const getOrderItemsForOrder = (orderId: number) =>
  db.select().from(orderItems).where(eq(orderItems.orderId, orderId)).all();
export const getInvoiceById = (id: number) => db.select().from(invoices).where(eq(invoices.id, id)).get();
export const getTicketById = (id: number) => db.select().from(supportTickets).where(eq(supportTickets.id, id)).get();
export const getTicketMessageById = (id: number) =>
  db.select().from(ticketMessages).where(eq(ticketMessages.id, id)).get();
export const getFileById = (id: number) => db.select().from(files).where(eq(files.id, id)).get();
export const getDocumentById = (id: number) => db.select().from(documents).where(eq(documents.id, id)).get();
export const getOrganizationById = (id: number) =>
  db.select().from(organizations).where(eq(organizations.id, id)).get();

// --- mutation helpers for write/delete IDOR labs ---

export function updateProfileFields(
  userId: number,
  fields: Partial<{ bio: string; phone: string; address: string; avatarUrl: string }>
) {
  const allowed: Record<string, string> = {};
  if (typeof fields.bio === "string") allowed.bio = fields.bio;
  if (typeof fields.phone === "string") allowed.phone = fields.phone;
  if (typeof fields.address === "string") allowed.address = fields.address;
  if (typeof fields.avatarUrl === "string") allowed.avatarUrl = fields.avatarUrl;
  if (Object.keys(allowed).length === 0) return;
  db.update(profiles).set(allowed).where(eq(profiles.userId, userId)).run();
}

export function getProfileByUserId(userId: number) {
  return db.select().from(profiles).where(eq(profiles.userId, userId)).get();
}

export function restoreProfileRow(row: typeof profiles.$inferSelect) {
  db.update(profiles)
    .set({ bio: row.bio, phone: row.phone, address: row.address, avatarUrl: row.avatarUrl, privateNotes: row.privateNotes })
    .where(eq(profiles.id, row.id))
    .run();
}

export function updateOrderStatus(orderId: number, status: string) {
  db.update(orders).set({ status }).where(eq(orders.id, orderId)).run();
}

export function restoreOrderRow(row: typeof orders.$inferSelect) {
  db.update(orders).set({ status: row.status, total: row.total }).where(eq(orders.id, row.id)).run();
}

export function updateDocumentTitle(documentId: number, title: string) {
  db.update(documents).set({ title }).where(eq(documents.id, documentId)).run();
}

export function restoreDocumentRow(row: typeof documents.$inferSelect) {
  db.update(documents).set({ title: row.title, body: row.body }).where(eq(documents.id, row.id)).run();
}

export function deleteFileRow(id: number) {
  db.delete(files).where(eq(files.id, id)).run();
}

export function reinsertFileRow(row: typeof files.$inferSelect) {
  db.insert(files).values(row).run();
}

export function getPaymentById(id: number) {
  return db.select().from(payments).where(eq(payments.id, id)).get();
}

export function getNotificationById(id: number) {
  return db.select().from(notifications).where(eq(notifications.id, id)).get();
}

export function getReportById(id: number) {
  return db.select().from(reports).where(eq(reports.id, id)).get();
}

export function searchProfilesByBio(query: string) {
  const rows = db.select().from(profiles).all();
  const lower = query.toLowerCase();
  return rows.filter((r) => r.bio?.toLowerCase().includes(lower));
}

export function getImageFileById(id: number) {
  const row = db.select().from(files).where(eq(files.id, id)).get();
  return row && row.isImage ? row : undefined;
}

// --- Category 6/7/8 helpers ---

export function deleteTicketMessage(id: number) {
  db.delete(ticketMessages).where(eq(ticketMessages.id, id)).run();
}

export function reinsertTicketMessage(row: typeof ticketMessages.$inferSelect) {
  db.insert(ticketMessages).values(row).run();
}

export function updateTicketStatus(ticketId: number, status: string) {
  db.update(supportTickets).set({ status }).where(eq(supportTickets.id, ticketId)).run();
}

export function restoreTicketRow(row: typeof supportTickets.$inferSelect) {
  db.update(supportTickets)
    .set({ status: row.status, assignedToUserId: row.assignedToUserId })
    .where(eq(supportTickets.id, row.id))
    .run();
}

export function listAllTickets() {
  return db.select().from(supportTickets).all();
}

export function updateOrganizationName(orgId: number, name: string) {
  db.update(organizations).set({ name }).where(eq(organizations.id, orgId)).run();
}

export function restoreOrganizationRow(row: typeof organizations.$inferSelect) {
  db.update(organizations).set({ name: row.name }).where(eq(organizations.id, row.id)).run();
}

export function listAllUsersPublic() {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, organizationId: users.organizationId })
    .from(users)
    .all();
}

export function listAllOrganizations() {
  return db.select().from(organizations).all();
}

export function updateUserRole(userId: number, role: string) {
  db.update(users).set({ role }).where(eq(users.id, userId)).run();
}

export function getUserRole(userId: number) {
  return db.select({ role: users.role }).from(users).where(eq(users.id, userId)).get()?.role;
}

export function sumAllOrderRevenue() {
  const rows = db.select().from(orders).all();
  return rows.reduce((sum, o) => sum + o.total, 0);
}

export function getApiTokenByToken(token: string) {
  return db.select().from(apiTokens).where(eq(apiTokens.token, token)).get();
}

export function updateAccountFields(userId: number, fields: Partial<{ plan: string; balance: number }>) {
  const allowed: Record<string, string | number> = {};
  if (typeof fields.plan === "string") allowed.plan = fields.plan;
  if (typeof fields.balance === "number") allowed.balance = fields.balance;
  if (Object.keys(allowed).length === 0) return;
  db.update(accounts).set(allowed).where(eq(accounts.userId, userId)).run();
}

export function getAccountByUserId(userId: number) {
  return db.select().from(accounts).where(eq(accounts.userId, userId)).get();
}

export function restoreAccountRow(row: typeof accounts.$inferSelect) {
  db.update(accounts).set({ plan: row.plan, balance: row.balance }).where(eq(accounts.id, row.id)).run();
}

export function deleteCommentRow(id: number) {
  db.delete(comments).where(eq(comments.id, id)).run();
}

export function reinsertCommentRow(row: typeof comments.$inferSelect) {
  db.insert(comments).values(row).run();
}

export function getCommentById(id: number) {
  return db.select().from(comments).where(eq(comments.id, id)).get();
}

export function updateTicketAssignee(ticketId: number, assignedToUserId: number) {
  db.update(supportTickets).set({ assignedToUserId }).where(eq(supportTickets.id, ticketId)).run();
}

export function getUsersInOrg(organizationId: number) {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.organizationId, organizationId))
    .all();
}

export function sumOrgRevenue(organizationId: number) {
  const rows = db.select().from(orders).where(eq(orders.organizationId, organizationId)).all();
  return rows.reduce((sum, o) => sum + o.total, 0);
}

// --- Category 9/10/11 helpers ---

export function getProjectById(id: number) {
  return db.select().from(projects).where(eq(projects.id, id)).get();
}

export function getFolderById(id: number) {
  return db.select().from(folders).where(eq(folders.id, id)).get();
}

export function getWorkspaceById(id: number) {
  return db.select().from(workspaces).where(eq(workspaces.id, id)).get();
}

export function createProjectInOrg(name: string, organizationId: number) {
  return db.insert(projects).values({ name, organizationId }).returning().get();
}

export function deleteProjectRow(id: number) {
  db.delete(projects).where(eq(projects.id, id)).run();
}

export function getOrderByPublicId(publicId: string) {
  return db.select().from(orders).where(eq(orders.publicId, publicId)).get();
}

export function getFileByPublicId(publicId: string) {
  return db.select().from(files).where(eq(files.publicId, publicId)).get();
}

export function getDocumentByPublicId(publicId: string) {
  return db.select().from(documents).where(eq(documents.publicId, publicId)).get();
}

export function getReportByPublicId(publicId: string) {
  return db.select().from(reports).where(eq(reports.publicId, publicId)).get();
}

export function getInvoiceByPublicId(publicId: string) {
  return db.select().from(invoices).where(eq(invoices.publicId, publicId)).get();
}

export function listDocumentsByOwner(ownerId: number) {
  return db.select().from(documents).where(eq(documents.ownerId, ownerId)).all();
}

// --- Category 13/14 helpers ---

export function createOrderRaw(fields: { userId: number; organizationId: number | null; total: number; status: string }) {
  return db.insert(orders).values(fields).returning().get();
}

export function deleteOrderRow(id: number) {
  db.delete(orders).where(eq(orders.id, id)).run();
}

export function getUserWithBalance(userId: number) {
  const user = getUserById(userId);
  const account = getAccountByUserId(userId);
  if (!user) return undefined;
  return { ...user, balance: account?.balance ?? 0 };
}

export function updateProfileBio(userId: number, bio: string) {
  db.update(profiles).set({ bio }).where(eq(profiles.userId, userId)).run();
}

export function updateInvoiceFields(id: number, fields: Partial<{ status: string }>) {
  const allowed: Record<string, string> = {};
  if (typeof fields.status === "string") allowed.status = fields.status;
  if (Object.keys(allowed).length === 0) return;
  db.update(invoices).set(allowed).where(eq(invoices.id, id)).run();
}

export function restoreInvoiceRow(row: typeof invoices.$inferSelect) {
  db.update(invoices).set({ status: row.status, amount: row.amount }).where(eq(invoices.id, row.id)).run();
}

export function getInvoiceByOrderId(orderId: number) {
  return db.select().from(invoices).where(eq(invoices.orderId, orderId)).get();
}

export function getReportsInOrg(organizationId: number) {
  return db.select().from(reports).where(eq(reports.organizationId, organizationId)).all();
}

// --- Category 16/17/18 helpers ---

export function getOrderItemById(id: number) {
  return db.select().from(orderItems).where(eq(orderItems.id, id)).get();
}

export function updateOrderItemPrice(id: number, price: number) {
  db.update(orderItems).set({ price }).where(eq(orderItems.id, id)).run();
}

export function restoreOrderItemRow(row: typeof orderItems.$inferSelect) {
  db.update(orderItems).set({ price: row.price, qty: row.qty }).where(eq(orderItems.id, row.id)).run();
}

export function getInvoicesInOrg(organizationId: number) {
  const orgOrders = db.select().from(orders).where(eq(orders.organizationId, organizationId)).all();
  const orderIds = new Set(orgOrders.map((o) => o.id));
  return db.select().from(invoices).all().filter((inv) => orderIds.has(inv.orderId));
}

export function getFullUserExport(userId: number) {
  const user = getUserById(userId);
  if (!user) return undefined;
  const profile = getProfileByUserId(userId);
  const userOrders = db.select().from(orders).where(eq(orders.userId, userId)).all();
  const userTickets = db.select().from(supportTickets).where(eq(supportTickets.userId, userId)).all();
  return { user: { id: user.id, name: user.name, email: user.email }, profile, orders: userOrders, tickets: userTickets };
}
