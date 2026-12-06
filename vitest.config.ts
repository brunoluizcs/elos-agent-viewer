import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    passWithNoTests: true,
    include: [
      "packages/*/src/**/*.test.ts",
      "apps/viewer/src/**/*.test.tsx",
      "scripts/**/*.test.ts",
      ".github/**/*.test.ts",
    ],
  },
});
