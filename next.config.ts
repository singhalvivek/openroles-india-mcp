import type { NextConfig } from "next";

/**
 * The public website and MCP endpoint (docs/PUBLIC-SITE.md). The app imports the server's own
 * TypeScript from src/ directly, with its .ts extensions; the bundler resolves those paths as they
 * are written, so no extra loader is needed.
 */
const nextConfig: NextConfig = {
  // The app has its own tsconfig (bundler resolution, JSX); tsconfig.json stays the server's (NodeNext).
  typescript: { tsconfigPath: "tsconfig.web.json" },
  // Database drivers load native or WASM files at run time: keep them out of the bundle.
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
