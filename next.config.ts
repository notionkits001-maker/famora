import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Database drivers and ffmpeg run as normal Node packages, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg", "ffmpeg-static"],
  // Files read at runtime that hosting (e.g. Vercel) must include with the server code.
  outputFileTracingIncludes: {
    "/**": ["./db/schema.sql"],
    "/api/posts": ["./node_modules/ffmpeg-static/ffmpeg"],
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
