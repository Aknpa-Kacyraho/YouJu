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

console.log(
  JSON.stringify({ event: "standalone_prepared", target: standalone }),
);
