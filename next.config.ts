
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // The PDF export reads the bundled Amiri fonts from disk at runtime, so
  // file tracing would otherwise omit them from the standalone output.
  outputFileTracingIncludes: {
    "/api/v1/attendance/report-export": ["./src/assets/fonts/**/*"],
  },

  allowedDevOrigins: ["10.1.201.116"],

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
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
