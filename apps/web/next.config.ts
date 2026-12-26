import type { NextConfig } from "next";

// Fonts, logo and photos that generated images read while the app is running.
const imageAssets = ["./assets/**/*"];

const nextConfig: NextConfig = {
  transpilePackages: ["@ignova/shared-types"],
  outputFileTracingIncludes: {
    "/api/og": imageAssets,
    "/api/generate-image": imageAssets,
    "/api/generate-infographic": imageAssets,
  },
};

export default nextConfig;
