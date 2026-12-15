import { z } from "zod";
import { isSameDatabase } from "./db-identity";

const booleanString = z
  .enum(["true", "false", "1", "0"])
  .default("false")
  .transform((value) => value === "true" || value === "1");

const configSchema = z.object({
  APP_ENV: z.enum(["development", "demo", "test", "production"]).default("development"),
  APP_HOST: z.string().min(1).default("127.0.0.1"),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4310),
  DATABASE_URL: z.string().min(1).optional(),
  DEMO_DATABASE_URL: z.string().min(1).optional(),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DEMO_MODE: booleanString,
  // The https://… address users reach when a reverse proxy serves the app (optional).
  PUBLIC_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
  DATA_DIR: z.string().min(1).default("./data"),
  RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  APP_VERSION: z.string().default("0.0.0"),
  BUILD_SHA: z.string().default("unknown"),
});

export type AppConfig = z.infer<typeof configSchema> & {
  /** True when the app is reachable beyond the loopback interface. */
  exposedBeyondLoopback: boolean;
};

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

/** Parses and validates process configuration. Throws with field names only, never values. */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid configuration for: ${fields}`);
  }
  const config = result.data;
  if (config.DEMO_MODE && !config.DEMO_DATABASE_URL) {
    throw new Error("Invalid configuration for: DEMO_DATABASE_URL (required when DEMO_MODE=true)");
  }
  if (
    config.DEMO_DATABASE_URL &&
    config.DATABASE_URL &&
    isSameDatabase(config.DEMO_DATABASE_URL, config.DATABASE_URL)
  ) {
    throw new Error(
      "Invalid configuration for: DEMO_DATABASE_URL (must be a different database from DATABASE_URL)",
    );
  }
  return { ...config, exposedBeyondLoopback: !LOOPBACK_HOSTS.has(config.APP_HOST) };
}

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  cached ??= parseConfig(process.env);
  return cached;
}
