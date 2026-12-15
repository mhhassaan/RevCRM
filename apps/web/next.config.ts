import type { NextConfig } from "next";

// The browser only talks to the Next server; /api/* is forwarded to the NestJS API.
// This keeps everything same-origin so the httpOnly auth cookie just works (no CORS).
const API_URL = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
