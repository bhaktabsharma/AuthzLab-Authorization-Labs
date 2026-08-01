import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// Generates a short opaque-looking public id for "UUID / indirect reference"
// style labs (Category 2 / 11), independent of the numeric primary key used
// by the plain "sequential ID" beginner labs (Category 1).
const publicId = () =>
  text("public_id")
    .notNull()
    .$defaultFn(() => crypto.randomUUID());

// ---------------------------------------------------------------------------
// Identity & tenancy
// ---------------------------------------------------------------------------

export const organizations = sqliteTable("organizations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// Role is intentionally a plain text column rather than a separate table —
// there are only six fixed roles and this keeps every authorization check
// in the codebase a simple, readable string comparison:
// 'user' | 'moderator' | 'support' | 'org_manager' | 'admin' | 'super_admin'
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("user"),
  organizationId: integer("organization_id").references(() => organizations.id),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().unique().references(() => users.id),
  bio: text("bio").default(""),
  phone: text("phone").default(""),
  address: text("address").default(""),
  avatarUrl: text("avatar_url").default(""),
  // Deliberately sensitive field used by "view private profile fields" labs.
  privateNotes: text("private_notes").default(""),
});

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().unique().references(() => users.id),
  plan: text("plan").notNull().default("free"),
  balance: real("balance").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Orders / Invoices / Payments
// ---------------------------------------------------------------------------

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publicId: publicId(),
  userId: integer("user_id").notNull().references(() => users.id),
  organizationId: integer("organization_id").references(() => organizations.id),
  total: real("total").notNull().default(0),
  status: text("status").notNull().default("placed"),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const orderItems = sqliteTable("order_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id").notNull().references(() => orders.id),
  name: text("name").notNull(),
  qty: integer("qty").notNull().default(1),
  price: real("price").notNull().default(0),
});

export const invoices = sqliteTable("invoices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publicId: publicId(),
  orderId: integer("order_id").notNull().references(() => orders.id),
  userId: integer("user_id").notNull().references(() => users.id),
  amount: real("amount").notNull().default(0),
  status: text("status").notNull().default("unpaid"),
  issuedAt: text("issued_at").notNull().default(sql`(current_timestamp)`),
});

export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  invoiceId: integer("invoice_id").notNull().references(() => invoices.id),
  userId: integer("user_id").notNull().references(() => users.id),
  method: text("method").notNull().default("card"),
  last4: text("last4").notNull().default("0000"),
  amount: real("amount").notNull().default(0),
});

// ---------------------------------------------------------------------------
// Support tickets
// ---------------------------------------------------------------------------

export const supportTickets = sqliteTable("support_tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  subject: text("subject").notNull(),
  status: text("status").notNull().default("open"),
  assignedToUserId: integer("assigned_to_user_id").references(() => users.id),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const ticketMessages = sqliteTable("ticket_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ticketId: integer("ticket_id").notNull().references(() => supportTickets.id),
  authorUserId: integer("author_user_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// ---------------------------------------------------------------------------
// Notifications / comments
// ---------------------------------------------------------------------------

export const notifications = sqliteTable("notifications", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  message: text("message").notNull(),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const comments = sqliteTable("comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  body: text("body").notNull(),
  targetType: text("target_type").notNull(),
  targetId: integer("target_id").notNull(),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// ---------------------------------------------------------------------------
// Org -> Project -> Folder -> File   (nested-object authorization labs)
// ---------------------------------------------------------------------------

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  organizationId: integer("organization_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
});

export const folders = sqliteTable("folders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull().references(() => projects.id),
  name: text("name").notNull(),
});

export const files = sqliteTable("files", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publicId: publicId(),
  folderId: integer("folder_id").notNull().references(() => folders.id),
  ownerId: integer("owner_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  content: text("content").notNull().default(""),
  isImage: integer("is_image", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// ---------------------------------------------------------------------------
// Org -> Workspace -> Document   (second nested-object ownership chain)
// ---------------------------------------------------------------------------

export const workspaces = sqliteTable("workspaces", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  organizationId: integer("organization_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
});

export const documents = sqliteTable("documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publicId: publicId(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  ownerId: integer("owner_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// ---------------------------------------------------------------------------
// Reports (vertical-escalation targets) & API tokens (API BOLA labs)
// ---------------------------------------------------------------------------

export const reports = sqliteTable("reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  publicId: publicId(),
  organizationId: integer("organization_id").notNull().references(() => organizations.id),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  restricted: integer("restricted", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

export const apiTokens = sqliteTable("api_tokens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  token: text("token").notNull().unique(),
  userId: integer("user_id").notNull().references(() => users.id),
  organizationId: integer("organization_id").references(() => organizations.id),
  createdAt: text("created_at").notNull().default(sql`(current_timestamp)`),
});

// ---------------------------------------------------------------------------
// Lab engine bookkeeping (used starting Phase 2)
// ---------------------------------------------------------------------------

export const labProgress = sqliteTable("lab_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id),
  labId: text("lab_id").notNull(),
  status: text("status").notNull().default("not_started"), // not_started | in_progress | completed
  hintsUsedCount: integer("hints_used_count").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  completedAt: text("completed_at"),
});
