import type { NextConfig } from "next";

// Cache Components is left off: almost every LOFROST screen is per-user and reads the session,
// so plain dynamic rendering is simpler and avoids Suspense wrappers around every auth read.
const nextConfig: NextConfig = {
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
