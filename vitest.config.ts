import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./tests/env-setup.ts"],
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
