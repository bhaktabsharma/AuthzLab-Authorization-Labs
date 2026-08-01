import type { LabDefinition } from "./types";

const registry = new Map<string, LabDefinition>();

export function registerLab(def: LabDefinition) {
  if (registry.has(def.id)) {
    throw new Error(`Duplicate lab id registered: ${def.id}`);
  }
  registry.set(def.id, def);
}

export function getAllLabs(): LabDefinition[] {
  return [...registry.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function getLab(id: string): LabDefinition | undefined {
  return registry.get(id);
}

export function getLabsByCategory(categorySlug: string): LabDefinition[] {
  return getAllLabs().filter((l) => l.categorySlug === categorySlug);
}
