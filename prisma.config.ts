import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Local development reads .env; CI and containers provide real environment variables.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Placeholder lets `prisma generate` run without a database (for example in CI builds).
    url: process.env.DATABASE_URL ?? "postgresql://placeholder@127.0.0.1:5432/placeholder",
  },
});
