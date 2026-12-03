import { defineConfig } from "vitest/config";

// The @acceptance lane: `npm run test:accept`. Every case under a describe tagged "@acceptance", one cell per case.
// UTC everywhere, one clock for the whole run, one file at a time (two walks over one subject would corrupt each other).
process.env.TZ = "UTC";

export default defineConfig({
  test: {
    allowOnly: false,
    include: ["**/*.accept.test.ts"],
    testNamePattern: /@acceptance/,
    globalSetup: ["./src/lane-setup.ts"],
    fileParallelism: false,
    // Never a retry: a red is a fact to attribute.
    retry: 0,
    // A hang detector, not a speed budget.
    testTimeout: 600_000,
    hookTimeout: 60_000,
  },
});
