import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Next 默认在 Proxy 之前做 trailing-slash 308；双入口需要先拦截 /api/ 与 /games/。
  // 保留 play 域的 trailing-slash 行为由 src/proxy.ts 负责。
  skipTrailingSlashRedirect: true,
  serverExternalPackages: [
    "better-sqlite3",
    "@prisma/adapter-better-sqlite3",
  ],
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
