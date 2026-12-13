#!/usr/bin/env node
/**
 * operations 审计日志保留期清理。
 *
 * 幂等由 action_receipts 独立承担；本脚本只删除 operations 审计记录。
 * 默认 dry-run；--apply 才删除。保留最近 7 天，默认 90 天 / 10,000 条。
 */

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const KEEP_DAYS = 7;

export function cleanupOperations({
  dbFile,
  apply = false,
  days = 90,
  limit = 10000,
  now = Date.now(),
}) {
  if (!existsSync(dbFile)) {
    throw new Error("DB_NOT_FOUND");
  }
  if (!Number.isFinite(days) || days < 1 || !Number.isFinite(limit) || limit < 1) {
    throw new Error("INVALID_RETENTION");
  }
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const freshCutoff = now - KEEP_DAYS * 24 * 60 * 60 * 1000;
  const db = new DatabaseSync(resolve(dbFile));
  try {
    db.exec("PRAGMA foreign_keys = ON;");
    const before = db.prepare("SELECT COUNT(*) AS c FROM operations").get().c;
    const receiptsBefore = db
      .prepare("SELECT COUNT(*) AS c FROM action_receipts")
      .get().c;
    const oldRows = db
      .prepare(
        "SELECT rowid FROM operations WHERE created_at < ? AND created_at < ? ORDER BY created_at ASC",
      )
      .all(cutoff, freshCutoff).length;
    const excess = Math.max(0, before - oldRows - limit);
    const plan = {
      before,
      oldRows,
      excess,
      days,
      limit,
      keepDays: KEEP_DAYS,
      receiptsBefore,
    };

    if (!apply) {
      return { ok: true, dryRun: true, ...plan };
    }

    db.exec("BEGIN IMMEDIATE;");
    try {
      db.prepare(
        "DELETE FROM operations WHERE created_at < ? AND created_at < ?",
      ).run(cutoff, freshCutoff);
      const afterOld = db.prepare("SELECT COUNT(*) AS c FROM operations").get().c;
      const excessNow = Math.max(0, afterOld - limit);
      if (excessNow > 0) {
        db.prepare(
          `DELETE FROM operations WHERE rowid IN (
             SELECT rowid FROM operations
             WHERE created_at < ?
             ORDER BY created_at ASC LIMIT ?
           )`,
        ).run(freshCutoff, excessNow);
      }
      db.exec("COMMIT;");
    } catch (error) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // ignore
      }
      throw error;
    }

    const after = db.prepare("SELECT COUNT(*) AS c FROM operations").get().c;
    const receiptsAfter = db
      .prepare("SELECT COUNT(*) AS c FROM action_receipts")
      .get().c;
    const integrity = Object.values(db.prepare("PRAGMA integrity_check").get())[0];
    return {
      ok: integrity === "ok",
      dryRun: false,
      ...plan,
      after,
      deleted: plan.before - after,
      receiptsAfter,
      integrity,
    };
  } finally {
    db.close();
  }
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dbFile = process.env.STARFALL_DATA_DIR
    ? join(process.env.STARFALL_DATA_DIR, "starfall.db")
    : arg("db", "data/starfall.db");
  try {
    const result = cleanupOperations({
      dbFile,
      apply: process.argv.includes("--apply"),
      days: Number(arg("days", "90")),
      limit: Number(arg("limit", "10000")),
    });
    console.log(JSON.stringify(result));
    process.exit(result.ok ? 0 : 1);
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message ?? error) }));
    process.exit(1);
  }
}
