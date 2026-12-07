import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    hookTimeout: 30000,
    testTimeout: 15000,
    setupFiles: ["./src/tests/setup.ts"],
    sequence: {
      concurrent: false,
    },
    // .migration-backup is a stale full copy of the project; collecting its tests
    // would run duplicate suites against the live database.
    exclude: ["**/node_modules/**", "**/.next/**", "**/.migration-backup/**", "**/filmcraft-main/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
