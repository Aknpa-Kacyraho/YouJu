#!/usr/bin/env node
/**
 * 生成星渡 v1.0.0 自包含发布包。
 *
 * 在仓库根目录运行：
 *   node deploy/starfall/build-release.mjs
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const VERSION = process.env.RELEASE_VERSION ?? "1.0.0";
const TAG = `starfall-release-v${VERSION}`;
const RELEASE_DIR = join(ROOT, "releases", `starfall-v${VERSION}`);
const SERVER_SRC = join(ROOT, "apps", "starfall-server");
const GUILD_SRC = join(ROOT, "apps", "starfall-guild");

const SERVER_FILES = [
  "server.mjs",
  "game-core.mjs",
  "game-store.mjs",
  "game-api.mjs",
  "auth.mjs",
  "cloud-save.mjs",
  "client-ip.mjs",
  "migration-preflight.mjs",
  "migrate-to-sqlite.mjs",
  "cleanup-legacy.mjs",
  "backup-db.mjs",
  "export-starfall-json.mjs",
  "import-starfall-json.mjs",
  "verify-export.mjs",
  "verify-export-cli.mjs",
  "cleanup-operations.mjs",
  "package.json",
];

const SCRIPT_FILES = [
  "verify-release.mjs",
  "production-preflight.mjs",
  "rehearsal.mjs",
  "cleanup-operations.sh",
  "RUNBOOK.md",
  "ROLLBACK.md",
];

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function walk(dir, root, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, root, out);
    else if (stat.isFile()) out.push(relative(root, full).replaceAll("\\", "/"));
  }
  return out;
}

function copy(relativeSource) {
  const source = join(ROOT, relativeSource);
  if (!existsSync(source)) throw new Error(`missing ${relativeSource}`);
  return source;
}

if (!existsSync(join(GUILD_SRC, "dist", "index.html"))) {
  throw new Error("frontend dist missing; run npm.cmd run build first");
}
if (!existsSync(join(SERVER_SRC, "game-core.mjs"))) {
  throw new Error("game-core.mjs missing; build game-core first");
}

rmSync(RELEASE_DIR, { recursive: true, force: true });
mkdirSync(join(RELEASE_DIR, "app", "dist"), { recursive: true });
mkdirSync(join(RELEASE_DIR, "app", "server"), { recursive: true });
mkdirSync(join(RELEASE_DIR, "scripts"), { recursive: true });
mkdirSync(join(RELEASE_DIR, "reports"), { recursive: true });

cpSync(join(GUILD_SRC, "dist"), join(RELEASE_DIR, "app", "dist"), {
  recursive: true,
});
for (const file of SERVER_FILES) {
  copy(join("apps", "starfall-server", file));
  cpSync(
    join(SERVER_SRC, file),
    join(RELEASE_DIR, "app", "server", file),
  );
}
for (const file of SCRIPT_FILES) {
  const source = join(ROOT, "deploy", "starfall", file);
  if (!existsSync(source)) throw new Error(`missing deploy/starfall/${file}`);
  cpSync(source, join(RELEASE_DIR, "scripts", file));
}
cpSync(
  join(ROOT, "docs", "verification", `starfall-release-v${VERSION}.md`),
  join(RELEASE_DIR, "RELEASE.md"),
);

const report = join(ROOT, "reports");
if (existsSync(report)) {
  cpSync(report, join(RELEASE_DIR, "reports"), { recursive: true });
}

const gitCommit = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: ROOT,
  encoding: "utf8",
}).trim();
const gitTag = execFileSync("git", ["describe", "--tags", "--exact-match"], {
  cwd: ROOT,
  encoding: "utf8",
}).trim();
if (gitTag !== TAG) {
  throw new Error(`HEAD tag is ${gitTag}, expected ${TAG}`);
}

const allFiles = walk(RELEASE_DIR, RELEASE_DIR).filter(
  (path) => path !== "manifest.json" && path !== "SHA256SUMS",
);
const files = allFiles.map((path) => ({
  path,
  bytes: statSync(join(RELEASE_DIR, path)).size,
  sha256: sha256(join(RELEASE_DIR, path)),
}));
const manifest = {
  package_format: 1,
  release: `v${VERSION}`,
  git_tag: TAG,
  git_commit: gitCommit,
  build_time: new Date().toISOString(),
  node_version: process.version,
  schema_version: 1,
  save_version: 3,
  rules_version: "3.0.0",
  files,
};
writeFileSync(
  join(RELEASE_DIR, "manifest.json"),
  JSON.stringify(manifest, null, 2),
  "utf8",
);
writeFileSync(
  join(RELEASE_DIR, "SHA256SUMS"),
  files.map((entry) => `${entry.sha256}  ${entry.path}`).join("\n") + "\n",
  "utf8",
);

const verify = execFileSync(
  process.execPath,
  [join(RELEASE_DIR, "scripts", "verify-release.mjs"), RELEASE_DIR],
  { cwd: ROOT, encoding: "utf8" },
);

const archive = join(ROOT, "releases", `starfall-v${VERSION}.tar.gz`);
rmSync(archive, { force: true });
execFileSync(
  "tar",
  ["-czf", archive, "-C", join(ROOT, "releases"), `starfall-v${VERSION}`],
  { cwd: ROOT, stdio: "ignore" },
);
console.log(
  JSON.stringify(
    {
      ok: true,
      releaseDir: RELEASE_DIR,
      archive,
      archiveSha256: sha256(archive),
      files: files.length,
      gitTag,
      gitCommit,
      verify: JSON.parse(verify).ok,
    },
    null,
    2,
  ),
);
