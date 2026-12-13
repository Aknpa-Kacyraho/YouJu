#!/usr/bin/env node
/**
 * 发布包校验器。
 *
 * 校验 manifest.json、SHA256SUMS、文件哈希、禁止项和关键文件。
 * 只读，不修改包。
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN_NAMES = new Set([
  ".env",
  "auth.json",
  "cloud-saves.json",
  "auth.secret",
  "cloud.secret",
  "token.txt",
]);
const FORBIDDEN_EXT = [".pem", ".key", ".db", ".sqlite", ".sqlite3", ".bak"];

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function walk(dir, root, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (name === "node_modules") continue;
      walk(full, root, out);
    } else if (stat.isFile()) {
      out.push(relative(root, full).replaceAll("\\", "/"));
    }
  }
  return out;
}

export function verifyRelease(rootDir) {
  const root = resolve(rootDir);
  const failures = [];
  const warnings = [];
  const manifestFile = join(root, "manifest.json");
  const sumsFile = join(root, "SHA256SUMS");
  if (!existsSync(manifestFile)) {
    return { ok: false, failures: ["manifest.json missing"], warnings };
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  } catch {
    return { ok: false, failures: ["manifest.json invalid"], warnings };
  }
  if (!/^v1\.\d+\.\d+$/.test(manifest.release)) failures.push("release version mismatch");
  if (manifest.schema_version !== 1) failures.push("schema version mismatch");
  if (manifest.save_version !== 3) failures.push("save version mismatch");
  if (!Array.isArray(manifest.files)) {
    failures.push("manifest files missing");
    return { ok: false, failures, warnings };
  }

  const listed = new Set(manifest.files.map((entry) => entry.path));
  for (const entry of manifest.files) {
    const file = join(root, entry.path);
    if (!existsSync(file)) {
      failures.push(`${entry.path} missing`);
      continue;
    }
    const stat = statSync(file);
    if (stat.size !== entry.bytes) failures.push(`${entry.path} size mismatch`);
    if (sha256(file) !== entry.sha256) failures.push(`${entry.path} hash mismatch`);
    const parts = entry.path.split("/");
    const name = parts[parts.length - 1];
    if (FORBIDDEN_NAMES.has(name) || name.startsWith(".")) {
      failures.push(`${entry.path} forbidden file`);
    }
    if (FORBIDDEN_EXT.some((ext) => name.endsWith(ext))) {
      failures.push(`${entry.path} forbidden extension`);
    }
  }

  if (!existsSync(join(root, "app/server/game-core.mjs"))) {
    failures.push("game-core.mjs missing");
  }
  if (!existsSync(join(root, "app/server/server.mjs"))) {
    failures.push("server.mjs missing");
  }
  if (!existsSync(join(root, "app/dist/index.html"))) {
    failures.push("dist/index.html missing");
  }
  if (!existsSync(join(root, "app/server/migrate-to-sqlite.mjs"))) {
    failures.push("migrate-to-sqlite.mjs missing");
  }

  if (existsSync(sumsFile)) {
    const lines = readFileSync(sumsFile, "utf8")
      .split(/\r?\n/)
      .filter(Boolean);
    for (const line of lines) {
      const match = /^([a-f0-9]{64})\s{2}(.+)$/.exec(line);
      if (!match) {
        failures.push("SHA256SUMS line invalid");
        continue;
      }
      const [, hash, file] = match;
      if (!listed.has(file)) failures.push(`SHA256SUMS extra entry ${file}`);
      const full = join(root, file);
      if (!existsSync(full) || sha256(full) !== hash) {
        failures.push(`SHA256SUMS mismatch ${file}`);
      }
    }
    for (const entry of manifest.files) {
      if (!lines.some((line) => line.endsWith(`  ${entry.path}`))) {
        failures.push(`SHA256SUMS missing ${entry.path}`);
      }
    }
  } else {
    failures.push("SHA256SUMS missing");
  }

  const actual = walk(root, root).filter(
    (path) => path !== "manifest.json" && path !== "SHA256SUMS",
  );
  for (const path of actual) {
    if (!listed.has(path)) failures.push(`unlisted file ${path}`);
  }

  return { ok: failures.length === 0, failures, warnings, manifest };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = verifyRelease(process.argv[2] ?? ".");
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.ok ? 0 : 1);
}
