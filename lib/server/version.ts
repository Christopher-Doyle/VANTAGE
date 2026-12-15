import "server-only";
import { execSync } from "node:child_process";
import packageJson from "@/package.json";

let cachedSha: string | undefined;

/** Version from package.json; build SHA from BUILD_SHA, else the local git checkout. */
export function buildInfo(): { version: string; buildSha: string } {
  if (cachedSha === undefined) {
    cachedSha = process.env.BUILD_SHA || process.env.GITHUB_SHA || "";
    if (!cachedSha) {
      try {
        cachedSha = execSync("git rev-parse --short=12 HEAD", {
          stdio: ["ignore", "pipe", "ignore"],
        })
          .toString()
          .trim();
      } catch {
        cachedSha = "unknown";
      }
    }
  }
  return { version: packageJson.version, buildSha: cachedSha.slice(0, 12) };
}
