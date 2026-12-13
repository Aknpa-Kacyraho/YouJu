#!/usr/bin/env node
/**
 * 导出 → 空白库回灌 → 再导出，比较业务数据哈希。
 *
 * 用于上线前的可恢复性验收。
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { exportDatabase } from "./export-starfall-json.mjs";
import { importDatabase } from "./import-starfall-json.mjs";

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function verifyExport({ dbFile }) {
  const root = mkdtempSync(join(tmpdir(), "starfall-verify-"));
  try {
    const firstDir = join(root, "first");
    const secondDir = join(root, "second");
    const copyDb = join(root, "copy.db");
    const first = exportDatabase({ dbFile, outDir: firstDir });
    const imported = importDatabase({ dir: firstDir, dbFile: copyDb });
    if (imported.integrity !== "ok" || imported.foreignKeyErrors !== 0) {
      throw new Error("回灌后完整性检查失败");
    }
    const second = exportDatabase({ dbFile: copyDb, outDir: secondDir });
    const firstManifest = readJson(join(firstDir, "manifest.json"));
    const secondManifest = readJson(join(secondDir, "manifest.json"));
    const mismatches = [];
    for (const file of firstManifest.files) {
      const other = secondManifest.files.find((entry) => entry.table === file.table);
      if (!other) {
        mismatches.push({ table: file.table, reason: "MISSING" });
        continue;
      }
      if (file.sha256 !== other.sha256) {
        mismatches.push({
          table: file.table,
          reason: "HASH_MISMATCH",
          first: file.sha256,
          second: other.sha256,
        });
      }
      if (file.rows !== other.rows) {
        mismatches.push({
          table: file.table,
          reason: "ROW_COUNT_MISMATCH",
          first: file.rows,
          second: other.rows,
        });
      }
    }
    return {
      ok: mismatches.length === 0,
      counts: first.counts,
      imported,
      mismatches,
      firstGeneratedAt: first.generatedAt,
      secondGeneratedAt: second.generatedAt,
    };
  } finally {
    try {
      rmSync(root, { recursive: true, force: true });
    } catch {
      // Windows 文件锁；临时目录交给系统清理。
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dbFile =
    process.env.STARFALL_DATA_DIR
      ? join(process.env.STARFALL_DATA_DIR, "starfall.db")
      : process.argv[2];
  try {
    const result = verifyExport({ dbFile });
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message ?? error) }));
    process.exit(1);
  }
}
