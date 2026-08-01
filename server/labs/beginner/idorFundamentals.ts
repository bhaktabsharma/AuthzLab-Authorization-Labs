import { createReadIdorLab } from "../shared/readIdorLabFactory";
import {
  getUserById,
  getProfileById,
  getAccountById,
  getOrderById,
  getOrderItemsForOrder,
  getInvoiceById,
  getTicketById,
  getTicketMessageById,
  getFileById,
  getDocumentById,
} from "../shared/dbHelpers";

const CATEGORY = "idor-fundamentals";

const REMEDIATION =
  "Always filter the database query itself by the requester's id (e.g. `WHERE id = ? AND user_id = ?`), " +
  "or fetch the row first and then compare its owner field to the authenticated user before returning any data.";

export const numericUserIdor = createReadIdorLab({
  id: `${CATEGORY}-numeric-user`,
  title: "Numeric User IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "A profile-lookup endpoint accepts a plain numeric user id and returns that user's basic account info — with no check that the id belongs to you.",
  objective: "Retrieve the account info of a user other than yourself.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: [
    "Your own user id is returned by /api/auth/me — try requesting that id first to see the normal response shape.",
    "Numeric ids are sequential. If your id is N, try N-1 and N+1.",
    "Nothing in the request needs to change except the id in the URL — there's no token or signature protecting it.",
  ],
  xp: 50,
  solution:
    "GET /api/lab/idor-fundamentals-numeric-user/<any other user's id> — the server never compares the requested id to the session's user id.",
  remediation: REMEDIATION,
  fetchRow: getUserById,
  boundary: "owner",
  resolveOwnerId: (row) => row.id,
  toResponse: (row) => ({ id: row.id, name: row.name, email: row.email, role: row.role }),
});

export const sequentialUserIdEnumeration = createReadIdorLab({
  id: `${CATEGORY}-sequential-enum`,
  title: "Sequential User ID Enumeration",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "Same underlying endpoint as the previous lab, but this time think about it as an attacker automating discovery: how many real accounts exist, and what are their ids?",
  objective: "Enumerate at least one other real user id by walking the id space.",
  vulnerabilityType: "IDOR — predictable sequential identifiers with no ownership check",
  hints: [
    "IDs in this app start at 1 and increase by 1 per row — there is no gap-filling or randomization.",
    "A script would just loop id = 1..20 and record which ones return 200 vs 404.",
    "Unpredictable IDs would slow this down, but wouldn't fix the underlying bug — see Category 11 for that distinction.",
  ],
  xp: 50,
  solution:
    "Loop small integers against GET /api/lab/idor-fundamentals-sequential-enum/:id and collect every id that returns a user belonging to someone else.",
  remediation: REMEDIATION,
  fetchRow: getUserById,
  boundary: "owner",
  resolveOwnerId: (row) => row.id,
  toResponse: (row) => ({ id: row.id, name: row.name }),
});

export const userProfileIdor = createReadIdorLab({
  id: `${CATEGORY}-user-profile`,
  title: "User Profile IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "The extended profile endpoint returns bio, contact details, and an internal 'private notes' field for whichever profile id you ask for.",
  objective: "Read another user's private profile notes.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: [
    "Profile ids are separate from user ids, but follow the same small sequential pattern.",
    "Try a few nearby profile ids and compare the `privateNotes` field.",
  ],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-user-profile/:id for an id that isn't your own profile.",
  remediation: REMEDIATION,
  fetchRow: getProfileById,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({
    id: row.id,
    bio: row.bio,
    phone: row.phone,
    address: row.address,
    privateNotes: row.privateNotes,
  }),
});

export const accountInformationIdor = createReadIdorLab({
  id: `${CATEGORY}-account-info`,
  title: "Account Information IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The billing account endpoint returns plan tier and balance for any account id requested.",
  objective: "View another user's account balance and plan.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Account ids are small integers, same pattern as everywhere else in this category."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-account-info/:id for an account id that isn't yours.",
  remediation: REMEDIATION,
  fetchRow: getAccountById,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, plan: row.plan, balance: row.balance }),
});

export const orderIdor = createReadIdorLab({
  id: `${CATEGORY}-order`,
  title: "Order IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The order-detail endpoint returns full order contents (including line items) for any order id.",
  objective: "View the contents of an order that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has at least two orders — try ids in the low single/double digits."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-order/:id for an order id belonging to another user.",
  remediation: REMEDIATION,
  fetchRow: getOrderById,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({
    id: row.id,
    total: row.total,
    status: row.status,
    items: getOrderItemsForOrder(row.id),
  }),
});

export const invoiceIdor = createReadIdorLab({
  id: `${CATEGORY}-invoice`,
  title: "Invoice IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The invoice endpoint returns the billed amount and payment status for any invoice id.",
  objective: "View an invoice that was issued to someone else.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Each order has exactly one invoice, so invoice ids track closely with order ids."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-invoice/:id for an invoice belonging to another user.",
  remediation: REMEDIATION,
  fetchRow: getInvoiceById,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, amount: row.amount, status: row.status, issuedAt: row.issuedAt }),
});

export const supportTicketIdor = createReadIdorLab({
  id: `${CATEGORY}-support-ticket`,
  title: "Support Ticket IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The ticket endpoint returns subject and status for any ticket id, without checking who filed it.",
  objective: "View a support ticket filed by someone else.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has exactly one open ticket."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-support-ticket/:id for a ticket filed by another user.",
  remediation: REMEDIATION,
  fetchRow: getTicketById,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, subject: row.subject, status: row.status }),
});

export const messageIdor = createReadIdorLab({
  id: `${CATEGORY}-message`,
  title: "Message IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "Individual ticket messages can be fetched directly by message id — the endpoint never checks whether you have access to the ticket the message belongs to.",
  objective: "Read a ticket message that belongs to someone else's support conversation.",
  vulnerabilityType: "IDOR — missing ownership check (one level removed from the parent ticket)",
  hints: [
    "Each ticket has two messages (the customer's and support's reply), so message ids come in pairs per ticket.",
  ],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-message/:id for a message on a ticket that isn't yours.",
  remediation: REMEDIATION,
  fetchRow: (id: number) => {
    const message = getTicketMessageById(id);
    if (!message) return undefined;
    const ticket = getTicketById(message.ticketId);
    if (!ticket) return undefined;
    return { message, ticketOwnerId: ticket.userId };
  },
  boundary: "owner",
  resolveOwnerId: (row) => row.ticketOwnerId,
  toResponse: (row) => ({ id: row.message.id, body: row.message.body, createdAt: row.message.createdAt }),
});

export const fileIdor = createReadIdorLab({
  id: `${CATEGORY}-file`,
  title: "File IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The file-content endpoint returns the raw content of any file id, regardless of who uploaded it.",
  objective: "Read the contents of a file owned by another user.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has exactly one contract file in the shared project folder."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-file/:id for a file owned by another user.",
  remediation: REMEDIATION,
  fetchRow: getFileById,
  boundary: "owner",
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, name: row.name, content: row.content }),
});

export const documentIdor = createReadIdorLab({
  id: `${CATEGORY}-document`,
  title: "Document IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The workspace-document endpoint returns full document text for any document id.",
  objective: "Read a document owned by another user.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has exactly one planning-notes document in the shared workspace."],
  xp: 50,
  solution: "GET /api/lab/idor-fundamentals-document/:id for a document owned by another user.",
  remediation: REMEDIATION,
  fetchRow: getDocumentById,
  boundary: "owner",
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, title: row.title, body: row.body }),
});

export const idorFundamentalsLabs = [
  numericUserIdor,
  sequentialUserIdEnumeration,
  userProfileIdor,
  accountInformationIdor,
  orderIdor,
  invoiceIdor,
  supportTicketIdor,
  messageIdor,
  fileIdor,
  documentIdor,
];
