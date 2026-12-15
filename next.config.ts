import { execSync } from "node:child_process";
import type { NextConfig } from "next";

/** The commit being built, read once at build time (never by a running server). */
function buildSha(): string {
  const fromEnv = process.env.BUILD_SHA || process.env.GITHUB_SHA;
  if (fromEnv) return fromEnv.slice(0, 12);
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The test server builds into its own directory so it can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  env: { BUILD_SHA: buildSha() },
  // Pin the workspace root so a lockfile in a parent folder is never picked up.
  turbopack: { root: process.cwd() },
  typedRoutes: true,
  // The app is local-first: no remote images, no external asset hosts.
  images: { unoptimized: true },
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  // Keep screenshots clean and the working tree free of generated helper files.
  devIndicators: false,
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // The proxy buffers request bodies and silently truncates beyond this size. Keep it
    // above the import limit (10 MB file + form overhead) so the route handler always sees
    // the whole body and can refuse oversized uploads itself with a 413.
    proxyClientMaxBodySize: "12mb",
  },
};

export default nextConfig;
