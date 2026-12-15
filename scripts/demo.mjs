// One command for the public demo: starts PostgreSQL, applies migrations to the demo
// database, reseeds it with synthetic data, builds the app and serves it in demo mode on
// APP_HOST:APP_PORT (default 127.0.0.1:4310). The owner database is never opened.
// Pass --dev to skip the production build and use `next dev`.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (!existsSync(".env")) {
  console.error("No .env file. Run `npm run env:init` first.");
  process.exit(1);
}
process.loadEnvFile(".env");

const node = process.execPath;
const env = { ...process.env, DEMO_MODE: "true", NEXT_TELEMETRY_DISABLED: "1" };
const step = (label, command, args, extra = {}) => {
  console.log(`\n${label}`);
  const result = spawnSync(command, args, { stdio: "inherit", env: { ...env, ...extra } });
  if (result.status !== 0) {
    console.error(`${label} failed.`);
    process.exit(result.status ?? 1);
  }
};

step("Starting PostgreSQL", "docker", ["compose", "up", "-d", "--wait", "db"]);
step("Applying migrations to the demo database", node, ["scripts/db-migrate.mjs", "demo"]);
step("Seeding synthetic demo data", node, ["node_modules/tsx/dist/cli.mjs", "prisma/seed-demo.ts"]);

const dev = process.argv.includes("--dev");
if (!dev) step("Building", node, ["node_modules/next/dist/bin/next", "build"]);

const host = env.APP_HOST || "127.0.0.1";
const port = env.APP_PORT || "4310";
console.log(`\nDemo running at http://${host}:${port}/demo (synthetic data only)`);
const child = spawn(node, ["scripts/next.mjs", dev ? "dev" : "start"], { stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
