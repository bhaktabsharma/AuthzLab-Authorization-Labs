import { Router } from "express";
import path from "node:path";
import type { LabDefinition } from "../../engine/types";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { existsOnly } from "../../authorization/vulnerable";
import { isOwner } from "../../authorization/secure";
import {
  getOrderById,
  getReportById,
  getFileById,
  getInvoiceById,
  getOrganizationById,
  getOrderItemById,
  updateOrderItemPrice,
  restoreOrderItemRow,
  deleteFileRow,
  reinsertFileRow,
} from "../shared/dbHelpers";

const CATEGORY = "bypass-techniques";

// --- 1. HTTP Parameter Pollution ---

const hppDefinition: LabDefinition = {
  id: `${CATEGORY}-parameter-pollution`,
  title: "HTTP Parameter Pollution",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The order-lookup endpoint validates ownership against the FIRST `orderId` query parameter — but the handler that actually fetches data uses the LAST one.",
  objective: "Send orderId twice in the query string: your own first, a stranger's second.",
  vulnerabilityType: "Authorization bypass via HTTP parameter pollution",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-parameter-pollution?orderId=:id&orderId=:id2`,
  hints: [
    "Repeat the same query key twice: ?orderId=<yours>&orderId=<theirs>.",
    "Validation logic often reads `req.query.x` assuming a single value — but duplicate keys produce an array, and 'which one did the developer use' is inconsistent across the codebase.",
  ],
  xp: 110,
  solution: `GET /api/lab/${CATEGORY}-parameter-pollution?orderId=<your own order id>&orderId=<another user's order id>`,
  remediation: "Reject requests with duplicate query parameters outright, or explicitly take the first occurrence everywhere, consistently, in validation AND in the handler.",
};
const hppRouter = Router();
hppRouter.get("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, hppDefinition.id);
  const raw = req.query.orderId;
  const ids = Array.isArray(raw) ? raw.map(Number) : raw !== undefined ? [Number(raw)] : [];
  if (ids.length === 0) return res.status(400).json({ error: "Provide at least one orderId" });

  const firstOrder = getOrderById(ids[0]);
  if (!firstOrder || firstOrder.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — the first orderId must be one of your own orders" });
  }

  // Intentionally vulnerable: the handler uses the LAST value, not the validated first one.
  const effectiveId = ids[ids.length - 1];
  const order = getOrderById(effectiveId);
  if (!order) return res.status(404).json({ error: "Not found" });
  existsOnly();

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, hppDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: order.userId,
  });
  res.json({ data: { id: order.id, status: order.status, total: order.total }, lab: { solved, flag } });
});
export const parameterPollution = { definition: hppDefinition, router: hppRouter };

// --- 2. Alternate Endpoint Bypass ---

const altEndpointDefinition: LabDefinition = {
  id: `${CATEGORY}-alternate-endpoint`,
  title: "Alternate Endpoint Bypass",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The documented `/reports/:id` path correctly requires an admin/org-manager role. An older, undocumented `/internal-alias/:id` path serves the exact same data — and was never wired up with the same check.",
  objective: "Read a report through the /internal-alias/:id path without holding an admin/org-manager role.",
  vulnerabilityType: "Authorization bypass via an alternate, unguarded route to the same resource",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-alternate-endpoint/reports/:id (checked)\nGET /api/lab/${CATEGORY}-alternate-endpoint/internal-alias/:id (not checked)`,
  hints: ["Confirm /reports/:id really is blocked for you first, then try the exact same id under /internal-alias/:id."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-alternate-endpoint/internal-alias/:id as a plain user — /reports/:id on the same id correctly 403s.`,
  remediation: "Route every access path for a resource through the same shared authorization check — never duplicate the handler logic across two routes.",
};
const altEndpointRouter = Router();
altEndpointRouter.get("/reports/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, altEndpointDefinition.id);
  const report = getReportById(Number(req.params.id));
  if (!report) return res.status(404).json({ error: "Not found" });
  if (!["admin", "org_manager", "super_admin"].includes(currentUser.role)) {
    return res.status(403).json({ error: "Forbidden — admin or org manager role required" });
  }
  res.json({ data: { id: report.id, title: report.title, body: report.body } });
});
altEndpointRouter.get("/internal-alias/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, altEndpointDefinition.id);
  const report = getReportById(Number(req.params.id));
  if (!report) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: this alias never re-implements the role check above
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, altEndpointDefinition.id, {
    type: "role",
    actualRole: currentUser.role,
    requiredRoles: ["admin", "org_manager", "super_admin"],
  });
  res.json({ data: { id: report.id, title: report.title, body: report.body }, lab: { solved, flag } });
});
export const alternateEndpointBypass = { definition: altEndpointDefinition, router: altEndpointRouter };

// --- 3. Case-Sensitivity Bypass ---

const caseSensitivityDefinition: LabDefinition = {
  id: `${CATEGORY}-case-sensitivity`,
  title: "Case-Sensitivity Bypass",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "A security guard checks the request path with a strict, case-sensitive string comparison against `/users` — but the route it protects underneath is reachable regardless of casing. `/Users` or `/USERS` slips right past the guard.",
  objective: "Reach the admin user list via a differently-cased path than the one the guard checks for.",
  vulnerabilityType: "Authorization bypass via inconsistent case handling between a guard and the route it protects",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-case-sensitivity/users (checked)\nGET /api/lab/${CATEGORY}-case-sensitivity/Users (guard bypassed)`,
  hints: ["Try /users first — blocked. Now try /Users or /USERS instead — same data, same handler, different path casing."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-case-sensitivity/Users (or any other casing besides exactly "/users") as a plain user.`,
  remediation: "Normalize path casing (or compare case-insensitively) before any authorization check — never rely on exact-case string matching for a security guard.",
};
const caseSensitivityRouter = Router();
caseSensitivityRouter.get("/:seg", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, caseSensitivityDefinition.id);
  if (req.params.seg.toLowerCase() !== "users") return res.status(404).json({ error: "Not found" });

  const exactCaseMatch = req.params.seg === "users";
  if (exactCaseMatch) {
    // The guard: strict, case-sensitive comparison.
    if (!["admin", "super_admin"].includes(currentUser.role)) {
      return res.status(403).json({ error: "Forbidden — admin role required" });
    }
  } else {
    // Any other casing skips the guard entirely.
    existsOnly();
  }

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, caseSensitivityDefinition.id, {
    type: "custom",
    violated: !exactCaseMatch && !["admin", "super_admin"].includes(currentUser.role),
  });
  res.json({ data: { note: `You reached this via "/${req.params.seg}"` }, lab: { solved, flag } });
});
export const caseSensitivityBypass = { definition: caseSensitivityDefinition, router: caseSensitivityRouter };

// --- 4. Path Normalization Bypass ---

const pathNormDefinition: LabDefinition = {
  id: `${CATEGORY}-path-normalization`,
  title: "Path Normalization Bypass",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "A simplistic authorization check looks only at the FIRST path segment after /files/ — but the actual file lookup normalizes `..` segments first, so `/files/<your file id>/../<their file id>` gets checked against your own id and resolved against theirs.",
  objective: "Use an encoded `..` path segment so the authorization check sees your own file id while the actual lookup resolves to someone else's.",
  vulnerabilityType: "Authorization bypass via path traversal segments disagreeing between the check and the resolver",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-path-normalization/:fileId/%2e%2e/:otherFileId`,
  hints: [
    "Plain \"../\" in a URL gets silently normalized away by your browser (and curl) before the request is even sent — use the URL-encoded form, %2e%2e, instead.",
    "The URL /files/<A>/%2e%2e/<B> — a naive check sees '<A>' as the first segment, but a path.normalize() call resolves the whole thing down to just '<B>'.",
    "Use one of your own file ids for <A> and a stranger's for <B>.",
  ],
  xp: 120,
  solution: `GET /api/lab/${CATEGORY}-path-normalization/<your file id>/%2e%2e/<another user's file id>`,
  remediation: "Normalize the path FIRST, then run authorization checks against the normalized result — never check a raw, unnormalized segment.",
};
const pathNormRouter = Router();
pathNormRouter.get("/*", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, pathNormDefinition.id);

  const tail = (req.params as unknown as { 0: string })[0] ?? "";
  const segments = tail.split("/").filter(Boolean);
  if (segments.length === 0) return res.status(400).json({ error: "Provide a file id" });

  // The (naive, vulnerable) check: only ever looks at the first raw segment.
  const checkedId = Number(segments[0]);
  const checkedFile = getFileById(checkedId);
  if (!checkedFile || checkedFile.ownerId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — the first path segment must be one of your own files" });
  }

  // The actual resolver: normalizes ".." segments, which can point somewhere else entirely.
  const normalized = path.posix.normalize("/" + tail).replace(/^\/+/, "");
  const effectiveId = Number(normalized.split("/")[0]);
  const file = getFileById(effectiveId);
  if (!file) return res.status(404).json({ error: "Not found" });
  existsOnly();

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, pathNormDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: file.ownerId,
  });
  res.json({ data: { id: file.id, name: file.name, content: file.content }, lab: { solved, flag } });
});
export const pathNormalizationBypass = { definition: pathNormDefinition, router: pathNormRouter };

// --- 5. HTTP Method Override Bypass ---

const methodOverrideDefinition: LabDefinition = {
  id: `${CATEGORY}-method-override`,
  title: "HTTP Method Override Bypass",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The delete-file endpoint's ownership check only runs when `req.method === 'DELETE'`. A POST request carrying an `X-HTTP-Method-Override: DELETE` header performs the same deletion — but since the literal method is POST, that DELETE-only guard never fires.",
  objective: "Delete a file that isn't yours by sending POST with an X-HTTP-Method-Override: DELETE header.",
  vulnerabilityType: "Authorization bypass via HTTP method override",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-method-override/:fileId (header: X-HTTP-Method-Override: DELETE)`,
  hints: ["Set the header X-HTTP-Method-Override to DELETE, but send the request itself as POST."],
  xp: 110,
  solution: `POST /api/lab/${CATEGORY}-method-override/:fileId with header X-HTTP-Method-Override: DELETE, for a file that isn't yours.`,
  remediation: "If you support method override at all, normalize it BEFORE any authorization logic runs — checks must key off the effective method, not the literal one.",
};
const methodOverrideRouter = Router();
const deletedByOverride = new Map<number, ReturnType<typeof getFileById>>();
methodOverrideRouter.post("/:fileId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, methodOverrideDefinition.id);
  const file = getFileById(Number(req.params.fileId));
  if (!file) return res.status(404).json({ error: "Not found (already deleted? try resetting the lab)" });

  const overrideMethod = req.header("x-http-method-override");
  // The guard: only ever checked for a LITERAL DELETE request, which this never is.
  if (req.method === "DELETE" && file.ownerId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden" });
  }
  if (overrideMethod?.toUpperCase() !== "DELETE") {
    return res.status(400).json({ error: "Send X-HTTP-Method-Override: DELETE to perform the delete" });
  }

  existsOnly(); // vulnerable: the override path never re-runs the ownership check
  deletedByOverride.set(file.id, file);
  deleteFileRow(file.id);
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, methodOverrideDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: file.ownerId,
  });
  res.json({ data: { deletedId: file.id }, lab: { solved, flag } });
});
registerResetHook(methodOverrideDefinition.id, () => {
  for (const [id, row] of deletedByOverride) {
    if (row && !getFileById(id)) reinsertFileRow(row);
  }
  deletedByOverride.clear();
});
export const methodOverrideBypass = { definition: methodOverrideDefinition, router: methodOverrideRouter };

// --- 6. Client-Side-Only Authorization ---

const clientSideOnlyDefinition: LabDefinition = {
  id: `${CATEGORY}-client-side-only`,
  title: "Client-Side-Only Authorization",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The 'Archive organization' button only renders in the UI for super admins — but the API endpoint behind it has no server-side role check of its own.",
  objective: "Archive an organization by calling the endpoint directly, without a super_admin role.",
  vulnerabilityType: "Authorization bypass — control hidden client-side only, never enforced server-side",
  method: "POST",
  endpointHint: `POST /api/lab/${CATEGORY}-client-side-only/:orgId/archive`,
  hints: ["No UI in the world protects an API — if the button is the only thing stopping you, it isn't stopping you at all."],
  xp: 100,
  solution: `POST /api/lab/${CATEGORY}-client-side-only/:orgId/archive as a non-super_admin account.`,
  remediation: "Add the real check server-side — a hidden or disabled UI control is a UX nicety, never a security boundary.",
};
const clientSideOnlyRouter = Router();
clientSideOnlyRouter.post("/:orgId/archive", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, clientSideOnlyDefinition.id);
  const org = getOrganizationById(Number(req.params.orgId));
  if (!org) return res.status(404).json({ error: "Not found" });
  existsOnly(); // vulnerable: no role check exists here at all
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, clientSideOnlyDefinition.id, {
    type: "role",
    actualRole: currentUser.role,
    requiredRoles: ["super_admin"],
  });
  res.json({ data: { organization: org.name, archived: true }, lab: { solved, flag } });
});
export const clientSideOnlyAuthorization = { definition: clientSideOnlyDefinition, router: clientSideOnlyRouter };

// --- 7. Frontend/API Inconsistency ---

const frontendApiDefinition: LabDefinition = {
  id: `${CATEGORY}-frontend-api-inconsistency`,
  title: "Frontend/API Inconsistency",
  categorySlug: CATEGORY,
  difficulty: "advanced",
  description:
    "The single-page app's client-side router refuses to even render the admin reports screen unless you're an admin — but that's a UI routing rule, not a security control, and the API it calls underneath has no check of its own.",
  objective: "Call the reports API directly, bypassing the frontend route guard entirely.",
  vulnerabilityType: "Authorization bypass — protection exists only in frontend routing, not the API",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-frontend-api-inconsistency/reports/:id`,
  hints: ["The React route guard never even talks to the server — it's just conditional rendering. This API doesn't know it exists."],
  xp: 100,
  solution: `GET /api/lab/${CATEGORY}-frontend-api-inconsistency/reports/:id as a plain user, calling the API directly rather than through the app's UI.`,
  remediation: "Frontend routing guards are a UX convenience — the API underneath always needs its own independent authorization check.",
};
const frontendApiRouter = Router();
frontendApiRouter.get("/reports/:id", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, frontendApiDefinition.id);
  const report = getReportById(Number(req.params.id));
  if (!report) return res.status(404).json({ error: "Not found" });
  existsOnly();
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, frontendApiDefinition.id, {
    type: "role",
    actualRole: currentUser.role,
    requiredRoles: ["admin", "org_manager", "super_admin"],
  });
  res.json({ data: { id: report.id, title: report.title, body: report.body }, lab: { solved, flag } });
});
export const frontendApiInconsistency = { definition: frontendApiDefinition, router: frontendApiRouter };

// --- 8. Cache-Interaction Authorization Bypass ---

const cacheBypassDefinition: LabDefinition = {
  id: `${CATEGORY}-cache-interaction`,
  title: "Cache-Interaction Authorization Bypass",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The invoice endpoint caches responses to reduce database load — keyed only by invoice id, not by who's asking. Once any user legitimately fetches an invoice, that exact response gets served to the next requester too, ownership check skipped entirely.",
  objective: "Get an invoice's cached response served to you after another user was the one who originally populated the cache.",
  vulnerabilityType: "Authorization bypass via a cache key that doesn't include the requester's identity",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-cache-interaction/:invoiceId`,
  hints: [
    "Switch to the invoice's real owner account and fetch it once (as them) to warm the cache.",
    "Switch back to your own account and request the exact same invoice id — the cached response comes back with no fresh check.",
  ],
  xp: 140,
  solution: `Have the invoice's owner request it once (populating the cache), then request the same id yourself — the cached response is returned unchecked.`,
  remediation: "Never key a shared cache purely by resource id for per-user data — include the requester's id (or skip caching entirely) for anything ownership-gated.",
};
const cacheBypassRouter = Router();
const invoiceCache = new Map<number, { data: unknown; cachedForUserId: number }>();
cacheBypassRouter.get("/:invoiceId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, cacheBypassDefinition.id);
  const id = Number(req.params.invoiceId);

  const cached = invoiceCache.get(id);
  if (cached) {
    // Intentionally vulnerable: served straight from cache, no ownership check at all.
    existsOnly();
    const { solved, flag } = completeIfBoundaryViolated(currentUser.id, cacheBypassDefinition.id, {
      type: "custom",
      violated: cached.cachedForUserId !== currentUser.id,
    });
    return res.json({ data: cached.data, lab: { solved, flag, servedFromCache: true } });
  }

  const invoice = getInvoiceById(id);
  if (!invoice) return res.status(404).json({ error: "Not found" });
  // First request for this id: correctly checked...
  if (invoice.userId !== currentUser.id) {
    return res.status(403).json({ error: "Forbidden — not your invoice (and nothing cached for it yet)" });
  }
  const data = { id: invoice.id, amount: invoice.amount, status: invoice.status };
  invoiceCache.set(id, { data, cachedForUserId: currentUser.id }); // ...but the result gets cached with no per-user scoping.
  res.json({ data, lab: { solved: false, servedFromCache: false } });
});
registerResetHook(cacheBypassDefinition.id, () => {
  invoiceCache.clear();
});
export const cacheInteractionBypass = { definition: cacheBypassDefinition, router: cacheBypassRouter };

// --- 9. Race Condition Authorization Bypass ---

const raceDefinition: LabDefinition = {
  id: `${CATEGORY}-race-condition`,
  title: "Race Condition Authorization Bypass",
  categorySlug: CATEGORY,
  difficulty: "pro",
  description:
    "The 'claim an unclaimed order' flow issues a claim token when the order is unclaimed, then a separate confirm step completes the transfer using that token — without re-checking whether the order is STILL unclaimed at confirm time.",
  objective: "Get a claim token while the shared demo order is unclaimed, let it get claimed by someone else, then still successfully confirm your stale token.",
  vulnerabilityType: "Time-of-check-to-time-of-use (TOCTOU) authorization bypass",
  method: "GET/POST",
  endpointHint: `GET /api/lab/${CATEGORY}-race-condition/claim-token\nPOST /api/lab/${CATEGORY}-race-condition/confirm-claim`,
  hints: [
    "Step 1: GET .../claim-token — issued as long as the shared demo order is currently unclaimed, regardless of who asks.",
    "Step 2 (as a different account): GET .../claim-token then POST .../confirm-claim to legitimately claim it first.",
    "Step 3 (back on your original account): POST .../confirm-claim with YOUR earlier token — it still works, even though the order was already claimed in step 2.",
  ],
  xp: 140,
  solution: "Obtain a claim token while unclaimed, let another account claim the order, then confirm with your own stale token anyway.",
  remediation: "Re-validate the current state at commit time, inside the same atomic operation as the write — a check performed earlier (and separately) can always go stale.",
};
const raceRouter = Router();
type RaceState = { status: "unclaimed" | "claimed"; ownerId: number | null };
let raceState: RaceState = { status: "unclaimed", ownerId: null };
const issuedTokens = new Map<string, boolean>(); // token -> still valid (was ever issued while unclaimed)
raceRouter.get("/claim-token", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, raceDefinition.id);
  if (raceState.status !== "unclaimed") {
    return res.status(409).json({ error: "Already claimed — but any token you got earlier is still live. That's the bug." });
  }
  const token = `race_${currentUser.id}_${Math.random().toString(36).slice(2, 10)}`;
  issuedTokens.set(token, true);
  res.json({ data: { token } });
});
raceRouter.post("/confirm-claim", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, raceDefinition.id);
  const token = typeof req.body?.token === "string" ? req.body.token : "";
  if (!issuedTokens.has(token)) return res.status(400).json({ error: "Unknown or already-used token" });

  const wasAlreadyClaimedByAnother = raceState.status === "claimed" && raceState.ownerId !== currentUser.id;

  // Intentionally vulnerable: no re-check of current state before committing — the token alone is trusted.
  existsOnly();
  raceState = { status: "claimed", ownerId: currentUser.id };
  issuedTokens.delete(token);

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, raceDefinition.id, {
    type: "custom",
    violated: wasAlreadyClaimedByAnother,
  });
  res.json({ data: { status: raceState.status, ownerId: raceState.ownerId }, lab: { solved, flag } });
});
registerResetHook(raceDefinition.id, () => {
  raceState = { status: "unclaimed", ownerId: null };
  issuedTokens.clear();
});
export const raceConditionBypass = { definition: raceDefinition, router: raceRouter };

// --- 10. Access Control + Business Logic Bypass ---

const businessLogicDefinition: LabDefinition = {
  id: `${CATEGORY}-business-logic`,
  title: "Access Control + Business Logic Bypass",
  categorySlug: CATEGORY,
  difficulty: "expert",
  description:
    "The line-item price editor correctly checks that the item belongs to one of your own orders — but never validates the price itself, letting you set it to essentially zero.",
  objective: "Set the price of an item on one of your own orders to less than a cent.",
  vulnerabilityType: "Business-logic authorization gap — object-level check is correct, but no validation on the value being set",
  method: "PATCH",
  endpointHint: `PATCH /api/lab/${CATEGORY}-business-logic/:itemId`,
  hints: [
    "This one isn't about reaching someone else's data — the ownership check here genuinely works.",
    'Send {"price": 0} (or any tiny number) to one of your own order\'s line items.',
  ],
  xp: 110,
  solution: `PATCH /api/lab/${CATEGORY}-business-logic/:itemId with {"price": 0} on your own order item.`,
  remediation: "Authorization answers 'can this user touch this object' — it doesn't answer 'is this value reasonable.' Both checks are needed; validate business rules (minimum price, quantity bounds) independently of who's asking.",
};
const businessLogicRouter = Router();
const itemSnapshots = new Map<number, { price: number; qty: number }>();
businessLogicRouter.patch("/:itemId", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, businessLogicDefinition.id);
  const item = getOrderItemById(Number(req.params.itemId));
  if (!item) return res.status(404).json({ error: "Not found" });
  const order = getOrderById(item.orderId);
  if (!order) return res.status(404).json({ error: "Not found" });

  // This check is genuinely correct:
  const ownerCheck = isOwner(currentUser.id, order.userId);
  if (!ownerCheck.allowed) return res.status(403).json({ error: `Forbidden — ${ownerCheck.reason}` });

  if (!itemSnapshots.has(item.id)) itemSnapshots.set(item.id, { price: item.price, qty: item.qty });

  const requestedPrice = typeof req.body?.price === "number" ? req.body.price : undefined;
  // Intentionally vulnerable: no minimum-price / sanity validation on a value the owner is otherwise allowed to edit.
  if (requestedPrice !== undefined) updateOrderItemPrice(item.id, requestedPrice);

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, businessLogicDefinition.id, {
    type: "custom",
    violated: requestedPrice !== undefined && requestedPrice < 0.01,
  });
  res.json({ data: { id: item.id, price: requestedPrice ?? item.price }, lab: { solved, flag } });
});
registerResetHook(businessLogicDefinition.id, () => {
  for (const [id, snap] of itemSnapshots) {
    restoreOrderItemRow({ id, price: snap.price, qty: snap.qty } as Parameters<typeof restoreOrderItemRow>[0]);
  }
  itemSnapshots.clear();
});
export const businessLogicBypass = { definition: businessLogicDefinition, router: businessLogicRouter };

export const bypassTechniquesLabs = [
  parameterPollution,
  alternateEndpointBypass,
  caseSensitivityBypass,
  pathNormalizationBypass,
  methodOverrideBypass,
  clientSideOnlyAuthorization,
  frontendApiInconsistency,
  cacheInteractionBypass,
  raceConditionBypass,
  businessLogicBypass,
];
