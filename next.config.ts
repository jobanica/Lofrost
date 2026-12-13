import type { NextConfig } from "next";

// Cache Components is left off: almost every LOFROST screen is per-user and reads the session,
// so plain dynamic rendering is simpler and avoids Suspense wrappers around every auth read.
const nextConfig: NextConfig = {
  // The service worker must never be served from a cache, or phones keep an old copy.
  async headers() {
    return [
      // Basic hardening for every page: no framing by other sites (clickjacking), no MIME
      // sniffing, no full URLs leaked to other sites, and camera / location only for LOFROST
      // itself (photos and the "use my location" buttons).
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
