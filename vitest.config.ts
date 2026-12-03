import { defineConfig } from "vitest/config";

// The instrument's own tests: they prove the harness before the harness proves anything. The @acceptance lane is
// outside this include on purpose. It is red while the product breaks a promise, and that is not a unit failure.
process.env.TZ = "UTC";

export default defineConfig({
  test: {
    allowOnly: false,
    include: ["src/**/*.test.ts", "examples/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/*.accept.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
