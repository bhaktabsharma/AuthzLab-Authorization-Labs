export type WorkplaceKind =
  | "order"
  | "invoice"
  | "ticket"
  | "file"
  | "document"
  | "profile"
  | "notification"
  | "report"
  | "organization"
  | "admin"
  | "ops";

type WorkplaceConfig = {
  siteName: string;
  breadcrumb: string;
  monogram: string;
  accent: string; // tailwind color prefix, e.g. "brand"
  intro: string;
};

export const WORKPLACE_CONFIG: Record<WorkplaceKind, WorkplaceConfig> = {
  order: {
    siteName: "Acme Retail — Order Management",
    breadcrumb: "Orders",
    monogram: "OR",
    accent: "brand",
    intro: "Look up an order to view its status and contents.",
  },
  invoice: {
    siteName: "Acme Billing Portal",
    breadcrumb: "Invoices",
    monogram: "IN",
    accent: "brand",
    intro: "Look up an invoice to view billing details.",
  },
  ticket: {
    siteName: "Acme Helpdesk",
    breadcrumb: "Support Tickets",
    monogram: "TK",
    accent: "warning",
    intro: "Search for a support ticket to view the conversation.",
  },
  file: {
    siteName: "Acme File Manager",
    breadcrumb: "Files",
    monogram: "FL",
    accent: "brand",
    intro: "Look up a file to preview its contents.",
  },
  document: {
    siteName: "Acme Workspace",
    breadcrumb: "Documents",
    monogram: "DC",
    accent: "brand",
    intro: "Look up a document to view or edit it.",
  },
  profile: {
    siteName: "Acme People Directory",
    breadcrumb: "Profiles",
    monogram: "PR",
    accent: "success",
    intro: "Look up a teammate's profile.",
  },
  notification: {
    siteName: "Acme Notification Center",
    breadcrumb: "Notifications",
    monogram: "NT",
    accent: "warning",
    intro: "Look up a notification by id.",
  },
  report: {
    siteName: "Acme Business Intelligence",
    breadcrumb: "Reports",
    monogram: "RP",
    accent: "danger",
    intro: "Look up an internal report.",
  },
  organization: {
    siteName: "Acme Admin Console",
    breadcrumb: "Organizations",
    monogram: "OG",
    accent: "danger",
    intro: "Look up organization or workspace details.",
  },
  admin: {
    siteName: "Acme Admin Console",
    breadcrumb: "Administration",
    monogram: "AD",
    accent: "danger",
    intro: "Internal administrative tooling.",
  },
  ops: {
    siteName: "Acme Internal Tools",
    breadcrumb: "Operations Console",
    monogram: "OP",
    accent: "brand",
    intro: "Internal operations tooling.",
  },
};

export function inferWorkplaceKind(lab: { id: string; categorySlug: string }): WorkplaceKind {
  if (lab.categorySlug === "vertical-escalation" || lab.categorySlug === "function-level-authz") {
    return "admin";
  }
  const id = lab.id.toLowerCase();
  if (id.includes("notification")) return "notification";
  if (id.includes("report")) return "report";
  if (id.includes("invoice") || id.includes("payment")) return "invoice";
  if (id.includes("ticket") || id.includes("message")) return "ticket";
  if (id.includes("order")) return "order";
  if (id.includes("image")) return "file";
  if (id.includes("file")) return "file";
  if (id.includes("document")) return "document";
  if (id.includes("organization") || id.includes("tenant") || id.includes("project") || id.includes("workspace") || id.includes("folder")) {
    return "organization";
  }
  if (id.includes("profile") || id.includes("account") || id.includes("user")) return "profile";
  return "ops";
}

const FRIENDLY_PARAM_LABELS: Record<string, string> = {
  id: "Record ID",
  orderId: "Order ID",
  invoiceId: "Invoice ID",
  ticketId: "Ticket ID",
  messageId: "Message ID",
  fileId: "File ID",
  documentId: "Document ID",
  userId: "User ID",
  projectId: "Project ID",
  folderId: "Folder ID",
  workspaceId: "Workspace ID",
  accountId: "Account ID",
  orgId: "Organization ID",
  reportId: "Report ID",
  commentId: "Comment ID",
  ref: "Reference Code",
  token: "Reference Code",
  publicId: "Reference Code",
  uid: "User ID",
};

export function friendlyParamLabel(name: string): string {
  return FRIENDLY_PARAM_LABELS[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}

/** Everything after "/api/lab/<labId>" in the endpoint hint, e.g. "/:orderId/invoice/:invoiceId" or "?invoiceId=:id". */
export function deriveTemplate(lab: { id: string; endpointHint: string }): string {
  const escapedId = lab.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`/api/lab/${escapedId}(\\S*)`).exec(lab.endpointHint);
  return match && match[1] ? match[1] : "/:id";
}

/** Param names found in the template, in first-occurrence order, deduplicated. */
export function extractParamNames(template: string): string[] {
  const found: string[] = [];
  const re = /:(\w+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(template))) {
    if (!found.includes(m[1])) found.push(m[1]);
  }
  return found;
}

export function buildPath(labId: string, template: string, values: Record<string, string>): string {
  const filled = template.replace(/:(\w+)/g, (_, name) => encodeURIComponent(values[name]?.trim() || "1"));
  return `/api/lab/${labId}${filled}`;
}

const METHOD_ACTION_LABEL: Record<string, string> = {
  GET: "View",
  POST: "Submit",
  PUT: "Replace",
  PATCH: "Update",
  DELETE: "Delete",
};

export function actionLabelForMethod(method: string): string {
  return METHOD_ACTION_LABEL[method] ?? method;
}
