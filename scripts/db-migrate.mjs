// Applies committed migrations (never generates or drops anything) to one or more
// databases: `owner` (DATABASE_URL), `demo` (DEMO_DATABASE_URL), `test` (TEST_DATABASE_URL).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const targets = { owner: "DATABASE_URL", demo: "DEMO_DATABASE_URL", test: "TEST_DATABASE_URL" };
const requested = process.argv[2] ?? "owner";
const names = requested === "all" ? Object.keys(targets) : [requested];

for (const name of names) {
  const variable = targets[name];
  if (!variable) {
    console.error(`Unknown target "${name}". Use owner, demo, test or all.`);
    process.exit(2);
  }
  const url = process.env[variable];
  if (!url) {
    console.error(`${variable} is not set; skipping ${name}.`);
    if (requested !== "all") process.exit(1);
    continue;
  }
  console.log(`Applying migrations to the ${name} database...`);
  const result = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: url },
    },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
