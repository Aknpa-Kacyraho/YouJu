import "dotenv/config";
import path from "node:path";
import { pathToFileURL } from "node:url";

// 本地生产启动入口：加载根目录 .env，并把相对 DATABASE_URL 解析为绝对路径。
// standalone 的 server.js 会 chdir 到 .next/standalone，相对路径会指错位置。
const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const databaseUrl = process.env.DATABASE_URL;

if (databaseUrl?.startsWith("file:")) {
  const [rawPath] = databaseUrl.slice("file:".length).split("?");
  if (rawPath && !path.isAbsolute(rawPath)) {
    process.env.DATABASE_URL = `file:${path.resolve(root, rawPath)}`;
  }
}

process.chdir(standalone);
await import(pathToFileURL(path.join(standalone, "server.js")).href);
