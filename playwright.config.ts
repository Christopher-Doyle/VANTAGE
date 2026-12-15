import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://127.0.0.1:4311";

export default defineConfig({
  testDir: "tests",
  testMatch: ["integration/**/*.spec.ts", "e2e/**/*.spec.ts", "benchmark/**/*.spec.ts"],
  fullyParallel: false,
  workers: 1, // tests share one test database and run in a defined order
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["dot"], ["github"]] : [["dot"]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    extraHTTPHeaders: { origin: BASE_URL },
    trace: "retain-on-failure",
  },
  projects: [
    { name: "integration", testMatch: "integration/**/*.spec.ts" },
    {
      name: "e2e",
      testMatch: "e2e/**/*.spec.ts",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
      dependencies: ["integration"],
    },
    // Opt-in local benchmark: only defined when BENCHMARK=1 (npm run benchmark).
    ...(process.env.BENCHMARK === "1"
      ? [{ name: "benchmark", testMatch: "benchmark/**/*.spec.ts" }]
      : []),
  ],
  webServer: {
    command: "node scripts/test-server.mjs",
    url: `${BASE_URL}/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
