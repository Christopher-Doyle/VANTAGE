// Runs the local benchmark (tests/benchmark) against a production build on the test
// databases. It resets the owner test database. Results: benchmark-results/latest.json.
import { spawnSync } from "node:child_process";

const result = spawnSync(
  process.execPath,
  ["node_modules/@playwright/test/cli.js", "test", "--project=benchmark", "--reporter=list"],
  { stdio: "inherit", env: { ...process.env, BENCHMARK: "1" } },
);
process.exit(result.status ?? 1);
