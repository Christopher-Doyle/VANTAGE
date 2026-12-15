import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  typedRoutes: true,
  // The app is local-first: no remote images, no external asset hosts.
  images: { unoptimized: true },
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  // Keep screenshots clean and the working tree free of generated helper files.
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
