import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Do not let `next dev` write an AGENTS.md into the workspace.
  agentRules: false,
  devIndicators: false,
  // npm workspace: the lockfile and node_modules live one level up.
  turbopack: { root: path.resolve(__dirname, "..") },
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  // HCM Coach (the extension) reads HCM Updates, its search words and questions, and (2.0) Oracle screen names, and the activity flow address from these files.
  async headers() {
    const live = [{ key: "Access-Control-Allow-Origin", value: "*" }, { key: "Cache-Control", value: "public, max-age=0, must-revalidate" }];
    return ["/coach-updates.json", "/coach-guide.json", "/coach-screens.json", "/coach-config.json"].map((source) => ({ source, headers: live }));
  },
};

export default nextConfig;
