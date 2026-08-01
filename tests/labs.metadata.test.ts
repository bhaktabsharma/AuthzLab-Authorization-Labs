import { describe, it, expect, beforeAll } from "vitest";
import "../server/labs"; // side effect: registers every lab
import { getAllLabs } from "../server/engine/registry";
import { CATEGORIES, TOTAL_PLANNED_LABS } from "../server/engine/categories";

describe("lab catalog", () => {
  let labs: ReturnType<typeof getAllLabs>;

  beforeAll(() => {
    labs = getAllLabs();
  });

  it("registers exactly the planned number of labs", () => {
    expect(TOTAL_PLANNED_LABS).toBe(121);
    expect(labs.length).toBe(121);
  });

  it("has no duplicate lab ids", () => {
    const ids = labs.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every category's registered count matches its planned count", () => {
    for (const cat of CATEGORIES) {
      const count = labs.filter((l) => l.categorySlug === cat.slug).length;
      expect(count, `category ${cat.slug}`).toBe(cat.plannedCount);
    }
  });

  it("every lab belongs to a known category", () => {
    const knownSlugs = new Set(CATEGORIES.map((c) => c.slug));
    for (const lab of labs) {
      expect(knownSlugs.has(lab.categorySlug), `${lab.id} has unknown category ${lab.categorySlug}`).toBe(true);
    }
  });

  it("every lab has complete, non-empty metadata", () => {
    for (const lab of labs) {
      expect(lab.title.length, `${lab.id} title`).toBeGreaterThan(0);
      expect(lab.description.length, `${lab.id} description`).toBeGreaterThan(0);
      expect(lab.objective.length, `${lab.id} objective`).toBeGreaterThan(0);
      expect(lab.vulnerabilityType.length, `${lab.id} vulnerabilityType`).toBeGreaterThan(0);
      expect(lab.solution.length, `${lab.id} solution`).toBeGreaterThan(0);
      expect(lab.remediation.length, `${lab.id} remediation`).toBeGreaterThan(0);
      expect(lab.hints.length, `${lab.id} hints`).toBeGreaterThan(0);
      expect(lab.xp, `${lab.id} xp`).toBeGreaterThan(0);
      expect(["beginner", "intermediate", "advanced", "expert", "pro"], `${lab.id} difficulty`).toContain(lab.difficulty);
    }
  });

  it("every lab id is kebab-case", () => {
    for (const lab of labs) {
      expect(lab.id, `${lab.id} format`).toMatch(/^[a-z0-9-]+$/);
    }
  });
});
