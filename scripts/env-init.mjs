// Creates .env from .env.example with a freshly generated local database password.
// Refuses to overwrite an existing .env and never prints secret values.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (existsSync(".env") && !process.argv.includes("--force")) {
  console.log(".env already exists; leaving it untouched (use --force to regenerate).");
  process.exit(0);
}

const password = randomBytes(24).toString("base64url");
const template = readFileSync(".env.example", "utf8");
const output = template.replaceAll("change-me-local-only", password);
writeFileSync(".env", output, { mode: 0o600 });
console.log("Wrote .env with a new random local database password.");
