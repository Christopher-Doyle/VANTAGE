// Runs `next dev` / `next start` bound to APP_HOST:APP_PORT (default 127.0.0.1:4310), or
// `next build`. Binding to all interfaces must be an explicit choice, never a silent
// default. Next.js usage telemetry is always switched off: nothing leaves this machine.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
process.env.NEXT_TELEMETRY_DISABLED = "1";

const mode = process.argv[2] ?? "dev";
const host = process.env.APP_HOST || "127.0.0.1";
const port = process.env.APP_PORT || "4310";

if (host === "0.0.0.0" || host === "::") {
  console.warn(`[vantage] WARNING: APP_HOST=${host} exposes the app beyond this machine.`);
}

const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    mode,
    ...(mode === "build" ? [] : ["-H", host, "-p", port]),
    ...process.argv.slice(3),
  ],
  { stdio: "inherit", env: process.env },
);
// Pass stop signals on, so stopping this wrapper never leaves a server holding the port.
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
