import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import { createDeleteIdorLab } from "../shared/deleteIdorLabFactory";
import {
  getImageFileById,
  getDocumentById,
  getReportById,
  updateDocumentTitle,
  restoreDocumentRow,
  getFileById,
  deleteFileRow,
  reinsertFileRow,
  getNotificationById,
} from "../shared/dbHelpers";

const CATEGORY = "files-documents";

export const imageIdor = createReadIdorLab({
  id: `${CATEGORY}-image`,
  title: "Image IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The avatar/image endpoint serves file content for any file id flagged as an image.",
  objective: "Retrieve image file content that belongs to another user.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has exactly one avatar image, uploaded right after their contract file."],
  xp: 50,
  solution: `GET /api/lab/${CATEGORY}-image/:id for an image file owned by another user.`,
  remediation: "Scope the file lookup query to the authenticated user's id, same as any other resource.",
  boundary: "owner",
  fetchRow: getImageFileById,
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, name: row.name, content: row.content }),
});

export const documentDownloadIdor = createReadIdorLab({
  id: `${CATEGORY}-document-download`,
  title: "Document Download IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The 'download as text' endpoint formats a workspace document for export, for any document id.",
  objective: "Download a document that belongs to another user.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Export/download endpoints are exploitable the same way as plain JSON reads — see Category 3's receipt lab for the same pattern."],
  xp: 50,
  solution: `GET /api/lab/${CATEGORY}-document-download/:id for a document owned by another user.`,
  remediation: "Apply the ownership check before generating any exported/downloadable representation of a resource.",
  boundary: "owner",
  fetchRow: getDocumentById,
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ filename: `${row.title}.txt`, content: row.body }),
});

export const reportDownloadIdor = createReadIdorLab({
  id: `${CATEGORY}-report-download`,
  title: "Report Download IDOR",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description:
    "Internal organization reports are meant to stay inside their own company — but the report endpoint returns any report id regardless of which organization requested it.",
  objective: "Read an internal report that belongs to an organization you're not a member of.",
  vulnerabilityType: "IDOR — missing organization/tenant check",
  hints: [
    "This one isn't about a specific *user* owning the object — it's about the *organization* boundary.",
    "There are two reports seeded, one per organization — try both ids.",
  ],
  xp: 70,
  solution: `GET /api/lab/${CATEGORY}-report-download/:id for a report belonging to the other organization.`,
  remediation: "Filter the report query by the requester's organization id — cross-tenant access needs its own explicit check, separate from per-user ownership.",
  boundary: "org",
  fetchRow: getReportById,
  resolveOrgId: (row) => row.organizationId,
  toResponse: (row) => ({ id: row.id, title: row.title, body: row.body }),
});

export const modifyDocumentMetadata = createWriteIdorLab({
  id: `${CATEGORY}-modify-document`,
  title: "Modify Document Metadata",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The document-rename endpoint updates the title field for any document id.",
  objective: "Rename a document that belongs to another user.",
  vulnerabilityType: "IDOR — missing ownership check on a write endpoint",
  method: "PATCH",
  hints: ['Send {"title": "renamed"} to a document id that is not yours.'],
  xp: 60,
  solution: `PATCH /api/lab/${CATEGORY}-modify-document/:id with a "title" body field.`,
  remediation: "Verify `document.ownerId === session.userId` before applying the write.",
  fetchRow: getDocumentById,
  resolveOwnerId: (row) => row.ownerId,
  applyUpdate: (id, body) => {
    if (typeof body.title === "string") updateDocumentTitle(id, body.title);
  },
  restoreRow: restoreDocumentRow,
  toResponse: (row) => ({ id: row.id, title: row.title }),
});

export const deleteAnothersFile = createDeleteIdorLab({
  id: `${CATEGORY}-delete-file`,
  title: "Delete Another User's File",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description: "The file-delete endpoint removes any file id from storage, with no ownership check.",
  objective: "Delete a file that belongs to another user.",
  vulnerabilityType: "IDOR — missing ownership check on a destructive endpoint",
  hints: ["Use 'Reset lab' afterward to restore the file if you want to try again."],
  xp: 65,
  solution: `DELETE /api/lab/${CATEGORY}-delete-file/:id for a file owned by another user.`,
  remediation: "Verify `file.ownerId === session.userId` before performing the delete.",
  fetchRow: getFileById,
  resolveOwnerId: (row) => row.ownerId,
  deleteRow: deleteFileRow,
  reinsertRow: reinsertFileRow,
});

export const notificationIdor = createReadIdorLab({
  id: `${CATEGORY}-notification`,
  title: "Notification IDOR",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "The notification-detail endpoint returns message content for any notification id.",
  objective: "Read a notification that was sent to another user.",
  vulnerabilityType: "IDOR — missing ownership check",
  hints: ["Every seeded user has exactly one notification."],
  xp: 50,
  solution: `GET /api/lab/${CATEGORY}-notification/:id for a notification belonging to another user.`,
  remediation: "Scope the notification lookup query to the authenticated user's id.",
  boundary: "owner",
  fetchRow: getNotificationById,
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, message: row.message, read: row.read }),
});

export const filesDocumentsLabs = [
  imageIdor,
  documentDownloadIdor,
  reportDownloadIdor,
  modifyDocumentMetadata,
  deleteAnothersFile,
  notificationIdor,
];
