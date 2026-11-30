import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Two lockfiles sit above this project; pin the root so tracing doesn't guess.
  outputFileTracingRoot: import.meta.dirname,
  devIndicators: false,
  // The Docker build sets this to ship a self-contained server; `npm start` is unaffected.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
};

export default nextConfig;
