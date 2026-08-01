import { createReadIdorLab } from "../shared/readIdorLabFactory";
import {
  getOrderById,
  getInvoiceById,
  getDocumentByPublicId,
  getFileByPublicId,
  getReportByPublicId,
} from "../shared/dbHelpers";

const CATEGORY = "indirect-references";

export const base64EncodedReference = createReadIdorLab({
  id: `${CATEGORY}-base64`,
  title: "Base64-Encoded Reference Still Unauthorized",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The order-lookup endpoint takes a base64-encoded reference instead of a plain integer — it looks more secure, but it's just an encoding, not a check.",
  objective: "Decode (or construct) a base64 reference for an order that isn't yours.",
  vulnerabilityType: "IDOR — obfuscated identifier, no ownership check underneath",
  paramName: "ref",
  idType: "string",
  hints: [
    "Base64-decode a reference you already have (e.g. your own order id, base64-encoded) to see the format: it's just the numeric id, encoded.",
    "Encoding isn't encryption — anyone can decode it, and even if they couldn't, they could still just encode a guessed id themselves.",
  ],
  xp: 95,
  solution: `GET /api/lab/${CATEGORY}-base64/:ref where :ref is base64(orderId) for another user's order.`,
  remediation: "However the identifier is represented on the wire, the authorization check underneath still has to run — encoding is not access control.",
  boundary: "owner",
  fetchRow: (ref: string) => {
    let decoded: string;
    try {
      decoded = Buffer.from(ref, "base64").toString("utf8");
    } catch {
      return undefined;
    }
    const id = Number(decoded);
    if (!Number.isInteger(id) || id <= 0) return undefined;
    return getOrderById(id);
  },
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, status: row.status, total: row.total }),
});

export const compositeIdReference = createReadIdorLab({
  id: `${CATEGORY}-composite-id`,
  title: "Composite ID Reference",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: 'The invoice endpoint takes a composite reference like "inv_7_a1b2c3" — the real id is embedded in it, unchecked once extracted.',
  objective: 'Construct a composite reference ("inv_<id>_<anything>") for an invoice that isn\'t yours.',
  vulnerabilityType: "IDOR — composite/structured identifier, no ownership check underneath",
  paramName: "ref",
  idType: "string",
  hints: [
    'The format is "inv_<numeric id>_<anything>" — the suffix after the id is never validated, only the id is used.',
    "Structuring an id to look complex doesn't make it any less of a direct object reference once something parses the real id back out.",
  ],
  xp: 95,
  solution: `GET /api/lab/${CATEGORY}-composite-id/:ref where :ref is "inv_<id>_x" for another user's invoice.`,
  remediation: "Whatever shape the identifier takes, the authorization check has to run on the real underlying id after parsing — obscuring the format doesn't substitute for it.",
  boundary: "owner",
  fetchRow: (ref: string) => {
    const match = /^inv_(\d+)/.exec(ref);
    if (!match) return undefined;
    return getInvoiceById(Number(match[1]));
  },
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ id: row.id, amount: row.amount, status: row.status }),
});

export const referenceTokenFromMetadata = createReadIdorLab({
  id: `${CATEGORY}-reference-token`,
  title: "Reference Token from Response Metadata",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "Documents carry a real, unguessable UUID (meant for share links) — but the 'fetch by token' endpoint behind that UUID never checks who's asking, only that the UUID is real.",
  objective: "Fetch a document by its UUID token, where the document isn't yours.",
  vulnerabilityType: "IDOR — unguessable UUID reference, no ownership check underneath",
  paramName: "token",
  idType: "string",
  hints: [
    "This UUID isn't guessable the way a sequential id is — but that only makes it harder to *find*, not harder to *use* once you have one.",
    "If a token like this ever appears in a URL, a log, a referrer header, or a shared link, this endpoint will hand over the document to anyone who has it.",
  ],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-reference-token/:token for another user's document publicId.`,
  remediation: "An unguessable token proves you *have* the token, not that you're *authorized* — check ownership in addition to validating the token's existence.",
  boundary: "owner",
  fetchRow: getDocumentByPublicId,
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, title: row.title, body: row.body }),
});

export const mappedOpaqueIdReference = createReadIdorLab({
  id: `${CATEGORY}-mapped-opaque-id`,
  title: "Mapped/Opaque ID Reference",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description: "Files are addressed by a real UUID (their `publicId`) instead of the numeric primary key — but the ownership check was dropped along with the numeric id.",
  objective: "Fetch a file by its opaque UUID reference, where the file isn't yours.",
  vulnerabilityType: "IDOR — opaque identifier, no ownership check underneath",
  paramName: "publicId",
  idType: "string",
  hints: ["Every file in this app already has a real UUID — you don't need to guess one, just use one that isn't yours."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-mapped-opaque-id/:publicId for another user's file.`,
  remediation: "Switching from sequential ids to opaque ids is good practice against *enumeration*, but it's not a substitute for an ownership check.",
  boundary: "owner",
  fetchRow: getFileByPublicId,
  resolveOwnerId: (row) => row.ownerId,
  toResponse: (row) => ({ id: row.id, name: row.name, content: row.content }),
});

export const reportDownloadLink = createReadIdorLab({
  id: `${CATEGORY}-download-link`,
  title: "Reference Discovered via Download Link",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "Internal reports are downloadable via a UUID link, meant to be shared only within the organization — but the download endpoint never checks which organization the link's report actually belongs to.",
  objective: "Download a report belonging to the other organization via its UUID download token.",
  vulnerabilityType: "IDOR — unguessable download token, no tenant check underneath",
  paramName: "token",
  idType: "string",
  hints: ["Same lesson as the other labs in this category, at the tenant boundary instead of the per-user one."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-download-link/:token for a report belonging to the other organization.`,
  remediation: "A shareable link still needs an authorization check on every request it's used for — 'only people we sent it to have it' is not enforcement.",
  boundary: "org",
  fetchRow: getReportByPublicId,
  resolveOrgId: (row) => row.organizationId,
  toResponse: (row) => ({ id: row.id, title: row.title, body: row.body }),
});

export const indirectReferencesLabs = [
  base64EncodedReference,
  compositeIdReference,
  referenceTokenFromMetadata,
  mappedOpaqueIdReference,
  reportDownloadLink,
];
