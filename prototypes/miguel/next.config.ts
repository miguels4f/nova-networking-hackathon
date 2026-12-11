import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The kit and the store live outside this folder (../../data), read at runtime on the server.
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default nextConfig;
