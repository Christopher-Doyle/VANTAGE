// Shared environment for the integration/E2E test server: test databases only.
import { existsSync } from "node:fs";

export function testEnv() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const owner = process.env.TEST_DATABASE_URL;
  if (!owner) throw new Error("TEST_DATABASE_URL is required for tests.");
  const demoUrl = new URL(owner);
  demoUrl.pathname = "/vantage_test_demo";
  const demo = process.env.TEST_DEMO_DATABASE_URL || demoUrl.toString();
  if (owner === process.env.DATABASE_URL)
    throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL.");
  return {
    ...process.env,
    APP_ENV: "test",
    APP_HOST: "127.0.0.1",
    APP_PORT: "4311",
    DATABASE_URL: owner,
    DEMO_DATABASE_URL: demo,
    TEST_DATABASE_URL: owner,
    TEST_DEMO_DATABASE_URL: demo,
    DEMO_MODE: "false",
    LOG_LEVEL: process.env.TEST_LOG_LEVEL || "warn",
    NEXT_DIST_DIR: ".next-test",
    NEXT_TELEMETRY_DISABLED: "1",
  };
}
