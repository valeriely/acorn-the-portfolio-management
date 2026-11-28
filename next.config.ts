import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Two lockfiles sit above this project; pin the root so tracing doesn't guess.
  outputFileTracingRoot: import.meta.dirname,
  devIndicators: false,
};

export default nextConfig;
