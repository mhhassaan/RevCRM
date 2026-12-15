import type { NextConfig } from "next";

// The browser only talks to the Next server; /api/* is forwarded to the NestJS API.
// This keeps everything same-origin so the httpOnly auth cookie just works (no CORS).
const API_URL = process.env.API_URL ?? "http://localhost:4000";

// Baseline security headers for every route. A strict Content-Security-Policy is deliberately
// NOT set here: Next.js injects inline bootstrap scripts, so a useful CSP needs per-request nonces
// (dynamic rendering for every page). The API (helmet) does send a CSP; see README "Security".
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // do not advertise "X-Powered-By: Next.js"
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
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
