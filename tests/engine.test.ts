import { describe, it, expect } from "vitest";
import { isOwner, isSameOrg, hasRole, belongsToParent, allInBatchPass } from "../server/authorization/secure";
import { existsOnly, orgMatchesButNotOwner, firstIdOnlyInBatch } from "../server/authorization/vulnerable";
import { computeFlag, isCorrectFlag } from "../server/engine/flags";

describe("authorization/secure", () => {
  it("isOwner allows only the actual owner", () => {
    expect(isOwner(1, 1).allowed).toBe(true);
    expect(isOwner(1, 2).allowed).toBe(false);
  });

  it("isSameOrg denies when either side is null", () => {
    expect(isSameOrg(1, 1).allowed).toBe(true);
    expect(isSameOrg(1, 2).allowed).toBe(false);
    expect(isSameOrg(null, 1).allowed).toBe(false);
    expect(isSameOrg(1, null).allowed).toBe(false);
  });

  it("hasRole checks membership in the allowed list", () => {
    expect(hasRole("admin", ["admin", "super_admin"]).allowed).toBe(true);
    expect(hasRole("user", ["admin", "super_admin"]).allowed).toBe(false);
  });

  it("belongsToParent compares child's parent id to the authorized parent", () => {
    expect(belongsToParent(5, 5).allowed).toBe(true);
    expect(belongsToParent(5, 6).allowed).toBe(false);
  });

  it("allInBatchPass fails on the first id that fails the predicate", () => {
    expect(allInBatchPass([1, 2, 3], () => true).allowed).toBe(true);
    expect(allInBatchPass([1, 2, 3], (id) => id !== 2).allowed).toBe(false);
  });
});

describe("authorization/vulnerable", () => {
  it("existsOnly always allows", () => {
    expect(existsOnly().allowed).toBe(true);
  });

  it("orgMatchesButNotOwner allows on org match alone", () => {
    expect(orgMatchesButNotOwner(1, 1).allowed).toBe(true);
    expect(orgMatchesButNotOwner(1, 2).allowed).toBe(false);
    expect(orgMatchesButNotOwner(null, null).allowed).toBe(false);
  });

  it("firstIdOnlyInBatch only ever checks the first element", () => {
    // Only id 1 passes the predicate, but it's first in the batch — vulnerable variant still allows.
    const result = firstIdOnlyInBatch([1, 2, 3], (id) => id === 1);
    expect(result.allowed).toBe(true);
  });

  it("firstIdOnlyInBatch denies if even the first element fails", () => {
    const result = firstIdOnlyInBatch([2, 1, 1], (id) => id === 1);
    expect(result.allowed).toBe(false);
  });
});

describe("engine/flags", () => {
  it("computeFlag is deterministic for the same lab id", () => {
    expect(computeFlag("some-lab-id")).toBe(computeFlag("some-lab-id"));
  });

  it("computeFlag differs across lab ids", () => {
    expect(computeFlag("lab-a")).not.toBe(computeFlag("lab-b"));
  });

  it("isCorrectFlag validates against the computed flag, trimming whitespace", () => {
    const flag = computeFlag("some-lab-id");
    expect(isCorrectFlag("some-lab-id", flag)).toBe(true);
    expect(isCorrectFlag("some-lab-id", `  ${flag}  `)).toBe(true);
    expect(isCorrectFlag("some-lab-id", "AUTHZLAB{wrong}")).toBe(false);
  });
});
