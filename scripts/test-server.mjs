// Starts the app on 127.0.0.1:4311 against the test databases for Playwright.
// Migrations are applied and the test demo database is reseeded first.
// Set E2E_DEV=1 to use `next dev` instead of a production build.
import { spawnSync, spawn } from "node:child_process";
import { testEnv } from "./test-env.mjs";

const env = testEnv();
const node = process.execPath;
const run = (args, extra = {}) => {
  const result = spawnSync(node, args, { stdio: "inherit", env: { ...env, ...extra } });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run(["node_modules/prisma/build/index.js", "migrate", "deploy"]);
run(["node_modules/prisma/build/index.js", "migrate", "deploy"], {
  DATABASE_URL: env.DEMO_DATABASE_URL,
});
run(["node_modules/tsx/dist/cli.mjs", "prisma/seed-demo.ts"], {
  DATABASE_URL: env.TEST_DATABASE_URL,
});

const dev = process.env.E2E_DEV === "1";
if (!dev) run(["node_modules/next/dist/bin/next", "build"]);
const child = spawn(
  node,
  ["node_modules/next/dist/bin/next", dev ? "dev" : "start", "-H", "127.0.0.1", "-p", "4311"],
  { stdio: "inherit", env },
);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 0));
