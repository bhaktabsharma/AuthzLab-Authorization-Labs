import { db, sqlite } from "../server/db/client";
import * as schema from "../server/db/schema";
import { hashPassword, DEFAULT_PASSWORD } from "../server/auth/password";

const TABLES_IN_DELETE_ORDER = [
  schema.labProgress,
  schema.apiTokens,
  schema.reports,
  schema.documents,
  schema.workspaces,
  schema.files,
  schema.folders,
  schema.projects,
  schema.comments,
  schema.notifications,
  schema.ticketMessages,
  schema.supportTickets,
  schema.payments,
  schema.invoices,
  schema.orderItems,
  schema.orders,
  schema.accounts,
  schema.profiles,
  schema.users,
  schema.organizations,
];

type SeededUser = {
  id: number;
  email: string;
  name: string;
  role: string;
  organizationId: number | null;
};

export async function seed(options: { force?: boolean } = {}) {
  const existing = db.select().from(schema.users).all();
  if (existing.length > 0 && !options.force) {
    console.log("[authzlab] seed skipped — data already present");
    return;
  }

  if (options.force) {
    for (const table of TABLES_IN_DELETE_ORDER) {
      db.delete(table).run();
    }
  }

  const passwordHash = await hashPassword(DEFAULT_PASSWORD);

  const acme = db
    .insert(schema.organizations)
    .values({ name: "Acme Corp", slug: "acme" })
    .returning()
    .get();
  const beta = db
    .insert(schema.organizations)
    .values({ name: "Beta Corp", slug: "beta" })
    .returning()
    .get();

  function makeUser(email: string, name: string, role: string, organizationId: number | null): SeededUser {
    const row = db
      .insert(schema.users)
      .values({ email, name, passwordHash, role, organizationId: organizationId ?? undefined })
      .returning()
      .get();
    return row as SeededUser;
  }

  const alice = makeUser("alice@acme.test", "Alice Nakamura", "user", acme.id);
  const bob = makeUser("bob@acme.test", "Bob Ferreira", "user", acme.id);
  const charlie = makeUser("charlie@beta.test", "Charlie Osei", "user", beta.id);
  const david = makeUser("david@beta.test", "David Kowalski", "user", beta.id);
  const moderator = makeUser("moderator@acme.test", "Mo Reyes", "moderator", acme.id);
  const support = makeUser("support@authzlab.test", "Sam Okafor (Support)", "support", null);
  const manager = makeUser("manager@acme.test", "Priya Chandran (Org Manager)", "org_manager", acme.id);
  const admin = makeUser("admin@authzlab.test", "Root Admin", "admin", null);
  const superAdmin = makeUser("superadmin@authzlab.test", "Root Super Admin", "super_admin", null);

  // --- Org 1 (Acme): a project/folder for files, a workspace for docs ---
  const acmeProject = db.insert(schema.projects).values({ organizationId: acme.id, name: "Acme Website Relaunch" }).returning().get();
  const acmeFolder = db.insert(schema.folders).values({ projectId: acmeProject.id, name: "Contracts" }).returning().get();
  const acmeWorkspace = db.insert(schema.workspaces).values({ organizationId: acme.id, name: "Acme Workspace" }).returning().get();
  const acmeReport = db.insert(schema.reports).values({
    organizationId: acme.id,
    title: "Acme Q3 Internal Report",
    body: "Confidential: Q3 revenue, churn, and headcount plan for Acme Corp.",
    restricted: true,
  }).returning().get();

  // --- Org 2 (Beta): same shape ---
  const betaProject = db.insert(schema.projects).values({ organizationId: beta.id, name: "Beta Mobile App" }).returning().get();
  const betaFolder = db.insert(schema.folders).values({ projectId: betaProject.id, name: "Specs" }).returning().get();
  const betaWorkspace = db.insert(schema.workspaces).values({ organizationId: beta.id, name: "Beta Workspace" }).returning().get();
  const betaReport = db.insert(schema.reports).values({
    organizationId: beta.id,
    title: "Beta Q3 Internal Report",
    body: "Confidential: Q3 revenue, churn, and headcount plan for Beta Corp.",
    restricted: true,
  }).returning().get();

  /**
   * Builds one full "ownership bundle" for a regular user: profile, account,
   * two orders (each with an item + invoice + payment), a support ticket
   * (with a reply from support), a notification, an API token, one file in
   * the org's shared folder, and one document in the org's shared workspace.
   * This is the concrete data every read/write/delete IDOR lab points at.
   */
  function buildUserBundle(
    user: SeededUser,
    opts: { folderId: number; workspaceId: number; orgLabel: string }
  ) {
    db.insert(schema.profiles).values({
      userId: user.id,
      bio: `Hi, I'm ${user.name.split(" ")[0]} from ${opts.orgLabel}.`,
      phone: "+1-555-0100",
      address: "123 Example Ave",
      avatarUrl: "",
      privateNotes: `Internal note: ${user.name} — do not share outside ${opts.orgLabel}.`,
    }).run();

    db.insert(schema.accounts).values({ userId: user.id, plan: "pro", balance: 42.5 }).run();

    let firstOrderId: number | null = null;
    for (let i = 0; i < 2; i++) {
      const order = db.insert(schema.orders).values({
        userId: user.id,
        organizationId: user.organizationId,
        total: 129.99 + i * 10,
        status: i === 0 ? "delivered" : "processing",
      }).returning().get();
      if (i === 0) firstOrderId = order.id;

      db.insert(schema.orderItems).values({
        orderId: order.id,
        name: i === 0 ? "Wireless Keyboard" : "USB-C Hub",
        qty: 1,
        price: order.total,
      }).run();

      const invoice = db.insert(schema.invoices).values({
        orderId: order.id,
        userId: user.id,
        amount: order.total,
        status: i === 0 ? "paid" : "unpaid",
      }).returning().get();

      if (i === 0) {
        db.insert(schema.payments).values({
          invoiceId: invoice.id,
          userId: user.id,
          method: "card",
          last4: "4242",
          amount: invoice.amount,
        }).run();
      }
    }

    if (firstOrderId !== null) {
      db.insert(schema.comments).values({
        userId: user.id,
        body: `Delivery was fast, thanks! — ${user.name.split(" ")[0]}`,
        targetType: "order",
        targetId: firstOrderId,
      }).run();
    }

    const ticket = db.insert(schema.supportTickets).values({
      userId: user.id,
      subject: `${user.name.split(" ")[0]} can't reach an invoice`,
      status: "open",
      assignedToUserId: support.id,
    }).returning().get();

    db.insert(schema.ticketMessages).values({
      ticketId: ticket.id,
      authorUserId: user.id,
      body: "Hi, I think one of my invoices is missing amounts. Can you check?",
    }).run();
    db.insert(schema.ticketMessages).values({
      ticketId: ticket.id,
      authorUserId: support.id,
      body: "Looking into it now — I'll follow up shortly.",
    }).run();

    db.insert(schema.notifications).values({
      userId: user.id,
      message: "Your latest order has shipped.",
      read: false,
    }).run();

    db.insert(schema.apiTokens).values({
      userId: user.id,
      organizationId: user.organizationId,
      token: `atk_${user.email.split("@")[0]}_${Math.random().toString(36).slice(2, 10)}`,
    }).run();

    db.insert(schema.files).values({
      folderId: opts.folderId,
      ownerId: user.id,
      name: `${user.name.split(" ")[0].toLowerCase()}-contract.pdf`,
      content: `Contract on file for ${user.name}. Confidential.`,
      isImage: false,
    }).run();

    db.insert(schema.files).values({
      folderId: opts.folderId,
      ownerId: user.id,
      name: `${user.name.split(" ")[0].toLowerCase()}-avatar.png`,
      content: `[binary image data placeholder for ${user.name}'s avatar]`,
      isImage: true,
    }).run();

    db.insert(schema.documents).values({
      workspaceId: opts.workspaceId,
      ownerId: user.id,
      title: `${user.name.split(" ")[0]}'s Planning Notes`,
      body: `Private planning notes belonging to ${user.name}.`,
    }).run();
  }

  buildUserBundle(alice, { folderId: acmeFolder.id, workspaceId: acmeWorkspace.id, orgLabel: "Acme Corp" });
  buildUserBundle(bob, { folderId: acmeFolder.id, workspaceId: acmeWorkspace.id, orgLabel: "Acme Corp" });
  buildUserBundle(charlie, { folderId: betaFolder.id, workspaceId: betaWorkspace.id, orgLabel: "Beta Corp" });
  buildUserBundle(david, { folderId: betaFolder.id, workspaceId: betaWorkspace.id, orgLabel: "Beta Corp" });

  console.log("[authzlab] seed complete:");
  console.log(`  organizations: Acme Corp (#${acme.id}), Beta Corp (#${beta.id})`);
  console.log(`  reports: #${acmeReport.id} (Acme), #${betaReport.id} (Beta)`);
  console.log("  users: alice, bob, charlie, david, moderator, support, manager, admin, superadmin");
  console.log(`  shared password: ${DEFAULT_PASSWORD}`);
}

// Allow `npm run db:seed` to run this standalone, always forcing a reset.
if (process.argv[1] && process.argv[1].endsWith("seed.ts")) {
  seed({ force: true }).then(() => {
    sqlite.close();
  });
}
