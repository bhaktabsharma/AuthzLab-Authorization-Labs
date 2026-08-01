import { Router } from "express";
import type { LabDefinition } from "../../engine/types";
import { createReadIdorLab } from "../shared/readIdorLabFactory";
import { createWriteIdorLab } from "../shared/writeIdorLabFactory";
import { completeIfBoundaryViolated } from "../../engine/completion";
import { recordAttempt } from "../../engine/progress";
import { registerResetHook } from "../../engine/resetHooks";
import { existsOnly } from "../../authorization/vulnerable";
import {
  getProfileByUserId,
  updateProfileFields,
  restoreProfileRow,
  searchProfilesByBio,
} from "../shared/dbHelpers";

const CATEGORY = "user-profile-objects";

export const editAnotherUsersProfile = createWriteIdorLab({
  id: `${CATEGORY}-edit-profile`,
  title: "Edit Another User's Profile",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "The 'update my profile' endpoint accepts a target user id in the URL and writes bio/phone/address — without checking that the id matches the logged-in session.",
  objective: "Modify the bio, phone, or address of a profile that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check on a write endpoint",
  method: "PUT",
  hints: [
    "This is the same missing check as the read-only labs, just on a PUT instead of a GET.",
    'Send a JSON body like {"bio": "..."} to the same kind of id you\'ve been using elsewhere.',
  ],
  xp: 60,
  solution: "PUT /api/lab/user-profile-objects-edit-profile/:id with a JSON body, where :id is a profile id that isn't yours.",
  remediation:
    "Verify `profile.userId === session.userId` (or an explicit admin override) before applying any write, not just on reads.",
  fetchRow: getProfileByUserId,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (userId, body) =>
    updateProfileFields(userId, {
      bio: typeof body.bio === "string" ? body.bio : undefined,
      phone: typeof body.phone === "string" ? body.phone : undefined,
      address: typeof body.address === "string" ? body.address : undefined,
    }),
  restoreRow: restoreProfileRow,
  toResponse: (row) => ({ id: row.id, bio: row.bio, phone: row.phone, address: row.address }),
});

export const changeAvatarMetadata = createWriteIdorLab({
  id: `${CATEGORY}-avatar-metadata`,
  title: "Change Another User's Avatar Metadata",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "A narrower endpoint just for avatar URLs — same missing check, smaller blast radius.",
  objective: "Change the avatarUrl belonging to another user's profile.",
  vulnerabilityType: "IDOR — missing ownership check on a write endpoint",
  method: "PATCH",
  hints: ['Send {"avatarUrl": "https://example.com/whatever.png"} to a profile id that is not yours.'],
  xp: 50,
  solution: "PATCH /api/lab/user-profile-objects-avatar-metadata/:id with an avatarUrl body field.",
  remediation: "Every field-scoped endpoint needs the same ownership check as the general-purpose one — narrowing scope doesn't imply safety.",
  fetchRow: getProfileByUserId,
  resolveOwnerId: (row) => row.userId,
  applyUpdate: (userId, body) =>
    updateProfileFields(userId, { avatarUrl: typeof body.avatarUrl === "string" ? body.avatarUrl : undefined }),
  restoreRow: restoreProfileRow,
  toResponse: (row) => ({ id: row.id, avatarUrl: row.avatarUrl }),
});

export const viewPrivateProfileFields = createReadIdorLab({
  id: `${CATEGORY}-private-fields`,
  title: "View Private Profile Fields",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description:
    "A 'team directory' feature is meant to show teammates only public info (name, bio) — but the handler returns the whole profile row, private notes included.",
  objective: "Read the privateNotes field on a profile that isn't yours via the directory endpoint.",
  vulnerabilityType: "Excessive data exposure via missing field-level filtering",
  hints: [
    "The directory endpoint takes a userId, not a profile id.",
    "Look at every field in the response, not just the ones the UI would normally show.",
  ],
  xp: 55,
  solution:
    "GET /api/lab/user-profile-objects-private-fields/:userId — the response includes privateNotes for any user id.",
  remediation:
    "Select an explicit, minimal field list for anything returned to other users; never serialize a full internal row into a 'public' response.",
  paramName: "userId",
  fetchRow: getProfileByUserId,
  boundary: "owner",
  resolveOwnerId: (row) => row.userId,
  toResponse: (row) => ({ bio: row.bio, privateNotes: row.privateNotes }),
});

// --- Search endpoint: bespoke handler (returns a list, not a single row) ---

const searchDefinition: LabDefinition = {
  id: `${CATEGORY}-search-leak`,
  title: "Profile Search Leaks Other Users",
  categorySlug: CATEGORY,
  difficulty: "intermediate",
  description:
    "A bio-keyword search is meant to help you find your own saved drafts, but it queries across every user in the system — every org — and returns private notes in the results.",
  objective: "Get another user's privateNotes back from the search endpoint.",
  vulnerabilityType: "IDOR — missing per-user/per-org filter on a search/list endpoint",
  method: "GET",
  endpointHint: `GET /api/lab/${CATEGORY}-search-leak?q=:keyword`,
  hints: [
    'Try a very common keyword, like "a" or "corp" — bios were seeded with each user\'s org name in them.',
    "The search has no WHERE clause scoping it to your own account or organization.",
  ],
  xp: 65,
  solution: `GET /api/lab/${CATEGORY}-search-leak?q=corp returns every matching profile across both organizations, private notes included.`,
  remediation: "List/search endpoints need the same ownership/tenant filter as single-object lookups — add `WHERE organization_id = ?` (or stricter) to the query itself.",
};

const searchRouter = Router();
searchRouter.get("/", (req, res) => {
  const currentUser = req.currentUser!;
  recordAttempt(currentUser.id, searchDefinition.id);

  const q = typeof req.query.q === "string" ? req.query.q : "";
  const matches = q ? searchProfilesByBio(q) : [];

  // Intentionally vulnerable: no per-user or per-org filter on the query.
  existsOnly();

  const leaksSomeoneElse = matches.some((m) => m.userId !== currentUser.id);
  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, searchDefinition.id, {
    type: "custom",
    violated: leaksSomeoneElse,
  });

  res.json({
    data: matches.map((m) => ({ userId: m.userId, bio: m.bio, privateNotes: m.privateNotes })),
    lab: { solved, flag, yourUserId: currentUser.id },
  });
});

export const profileSearchLeak = { definition: searchDefinition, router: searchRouter };

// --- Delete-a-field endpoint: bespoke handler (clears avatarUrl, not the whole row) ---

const deleteFieldDefinition: LabDefinition = {
  id: `${CATEGORY}-delete-field`,
  title: "Delete Another User's Profile Field",
  categorySlug: CATEGORY,
  difficulty: "beginner",
  description: "A 'remove my avatar' endpoint clears the avatarUrl field for whatever user id is given in the URL.",
  objective: "Clear the avatarUrl belonging to a profile that isn't yours.",
  vulnerabilityType: "IDOR — missing ownership check on a destructive write endpoint",
  method: "DELETE",
  endpointHint: `DELETE /api/lab/${CATEGORY}-delete-field/:userId`,
  hints: ["This behaves like the avatar-metadata lab, but the HTTP verb is DELETE and it always clears the field to empty."],
  xp: 55,
  solution: `DELETE /api/lab/${CATEGORY}-delete-field/:userId for a userId that isn't yours.`,
  remediation: "Ownership checks apply to every HTTP method, including DELETE — the verb doesn't change what needs verifying.",
};

const deleteFieldRouter = Router();
const deleteFieldSnapshots = new Map<number, string>();
deleteFieldRouter.delete("/:userId", (req, res) => {
  const currentUser = req.currentUser!;
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: "userId must be a positive integer" });
  }
  recordAttempt(currentUser.id, deleteFieldDefinition.id);

  const profile = getProfileByUserId(userId);
  if (!profile) return res.status(404).json({ error: "Not found" });

  if (!deleteFieldSnapshots.has(userId)) deleteFieldSnapshots.set(userId, profile.avatarUrl ?? "");

  // Intentionally vulnerable: existence is the only check performed here.
  existsOnly();

  updateProfileFields(userId, { avatarUrl: "" });

  const { solved, flag } = completeIfBoundaryViolated(currentUser.id, deleteFieldDefinition.id, {
    type: "owner",
    actualUserId: currentUser.id,
    expectedOwnerId: profile.userId,
  });

  res.json({ data: { userId, avatarUrl: "" }, lab: { solved, flag, yourUserId: currentUser.id } });
});

registerResetHook(deleteFieldDefinition.id, () => {
  for (const [userId, avatarUrl] of deleteFieldSnapshots) {
    updateProfileFields(userId, { avatarUrl });
  }
  deleteFieldSnapshots.clear();
});

export const deleteProfileField = { definition: deleteFieldDefinition, router: deleteFieldRouter };

export const userProfileObjectsLabs = [
  editAnotherUsersProfile,
  changeAvatarMetadata,
  viewPrivateProfileFields,
  profileSearchLeak,
  deleteProfileField,
];
