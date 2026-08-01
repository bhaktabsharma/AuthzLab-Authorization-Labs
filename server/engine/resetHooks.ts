const hooks = new Map<string, () => void>();

export function registerResetHook(labId: string, hook: () => void) {
  hooks.set(labId, hook);
}

export function runResetHook(labId: string) {
  hooks.get(labId)?.();
}
