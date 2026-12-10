import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

// Next standalone 默认不复制 public 与 .next/static；
// 这里在 build 后补齐，保证 `npm start` 与容器运行一致。
const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");

await mkdir(path.join(standalone, ".next"), { recursive: true });
await cp(path.join(root, "public"), path.join(standalone, "public"), {
  recursive: true,
  force: true,
});
await cp(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"), {
  recursive: true,
  force: true,
});

// Next 会把项目 .env 复制进 standalone；本地/镜像都不应把秘密留在构建产物里。
// 本地 `npm start` 由 scripts/start-standalone.mjs 从项目根加载 .env。
await rm(path.join(standalone, ".env"), { force: true });

// media.ts 的动态文件访问会让 Turbopack 追踪整个项目，把源码、文档、部署配置、
// 本地 .git/.opencode/.tmp 都复制进 standalone。生产 runner 只需要
// server.js、.next、node_modules、public；其余在这里清掉，避免镜像膨胀和
// 本地配置进入容器。
const removable = [
  ".git",
  ".opencode",
  ".playwright-mcp",
  ".tmp",
  "backups",
  "coverage",
  "data",
  "deploy",
  "docs",
  "tests",
  "tools",
  "AGENTS.md",
  "ARCHITECTURE.md",
  "PROJECT_PLAN.md",
  "README.md",
  "Caddyfile",
  "Dockerfile",
  "docker-compose.yml",
  "eslint.config.mjs",
  "next.config.ts",
  "package-lock.json",
  "prisma",
  "prisma7.config.ts",
  "scripts",
  "tsconfig.tsbuildinfo",
  ".dockerignore",
  ".env.example",
  ".gitignore",
  ".nvmrc",
];
for (const entry of removable) {
  await rm(path.join(standalone, entry), { recursive: true, force: true });
}

// src/generated 是 Prisma Client，运行时需要；其余 TS 源码已编译进 .next。
for (const entry of [
  "app",
  "components",
  "content",
  "games",
  "lib",
  "platform",
  "instrumentation.ts",
  "proxy.ts",
]) {
  await rm(path.join(standalone, "src", entry), {
    recursive: true,
    force: true,
  });
}

console.log(
  JSON.stringify({ event: "standalone_prepared", target: standalone }),
);
