import "server-only";
import packageJson from "@/package.json";

/** Version from package.json; build SHA fixed when the app was built (next.config.ts). */
export function buildInfo(): { version: string; buildSha: string } {
  return {
    version: packageJson.version,
    buildSha: (process.env.BUILD_SHA || "unknown").slice(0, 12),
  };
}
