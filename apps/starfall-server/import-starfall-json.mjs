#!/usr/bin/env node
/**
 * 把 export-starfall-json.mjs 的 JSON 回灌到空白 SQLite。
 *
 * 只允许写入不存在或空的新数据库；不覆盖现有生产库。
 */

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { GameStore } from "./game-store.mjs";

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function importDatabase({ dir, dbFile }) {
  const manifest = readJson(join(dir, "manifest.json"));
  if (manifest.format !== "starfall-sqlite-export" || manifest.version !== 1) {
    throw new Error("导出清单格式不兼容");
  }
  const dbPath = resolve(dbFile);
  if (existsSync(dbPath)) {
    throw new Error("目标数据库已存在；只允许导入空白库");
  }
  const store = new GameStore({ file: dbPath });
  const counts = {};
  try {
    const data = {};
    for (const file of manifest.files ?? []) {
      data[file.table] = readJson(join(dir, file.file));
      counts[file.table] = data[file.table].length;
    }
    store.transaction(() => {
      const db = store.db;
      db.exec("DELETE FROM leaderboard_archive;");
      db.exec("DELETE FROM leaderboard_scores;");
      db.exec("DELETE FROM leaderboard_weeks;");
      db.exec("DELETE FROM leaderboard_seasons;");
      db.exec("DELETE FROM operations;");
      db.exec("DELETE FROM migration_jobs;");
      db.exec("DELETE FROM players;");
      db.exec("DELETE FROM player_identities;");
      db.exec("DELETE FROM schema_migrations;");

      for (const row of data.player_identities ?? []) {
        db.prepare(
          `INSERT INTO player_identities
           (player_id, user_id, display_name, created_at, status)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(
          row.player_id,
          row.user_id,
          row.display_name,
          row.created_at,
          row.status,
        );
      }
      for (const row of data.players ?? []) {
        db.prepare(
          `INSERT INTO players
           (user_id, player_id, display_name, revision, save_json, save_version,
            rules_version, created_at, updated_at, last_settled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          row.user_id,
          row.player_id,
          row.display_name,
          row.revision,
          JSON.stringify(row.save),
          row.save_version,
          row.rules_version,
          row.created_at,
          row.updated_at,
          row.last_settled_at,
        );
      }
      for (const row of data.operations ?? []) {
        db.prepare(
          `INSERT INTO operations
           (user_id, operation_id, action_type, request_hash, result_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          row.user_id,
          row.operation_id,
          row.action_type,
          row.request_hash,
          row.result_json,
          row.created_at,
        );
      }
      for (const row of data.migration_jobs ?? []) {
        db.prepare(
          `INSERT INTO migration_jobs
           (user_id, migration_id, source, source_fingerprint, status,
            imported_revision, started_at, committed_at, cleanup_completed_at, last_error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          row.user_id,
          row.migration_id,
          row.source,
          row.source_fingerprint,
          row.status,
          row.imported_revision,
          row.started_at,
          row.committed_at,
          row.cleanup_completed_at,
          row.last_error,
        );
      }
      for (const row of data.leaderboard_seasons ?? []) {
        db.prepare(
          `INSERT INTO leaderboard_seasons
           (season_id, started_at, ended_at, status)
           VALUES (?, ?, ?, ?)`,
        ).run(row.season_id, row.started_at, row.ended_at, row.status);
      }
      for (const row of data.leaderboard_scores ?? []) {
        db.prepare(
          `INSERT INTO leaderboard_scores
           (season_id, player_id, week, week_score, total, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(
          row.season_id,
          row.player_id,
          row.week,
          row.week_score,
          row.total,
          row.updated_at,
        );
      }
      for (const row of data.leaderboard_weeks ?? []) {
        db.prepare(
          "INSERT INTO leaderboard_weeks (week, progress) VALUES (?, ?)",
        ).run(row.week, row.progress);
      }
      for (const row of data.leaderboard_archive ?? []) {
        db.prepare(
          `INSERT INTO leaderboard_archive
           (season_id, player_id, week, week_score, total, weekly_rank,
            overall_rank, archived_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          row.season_id,
          row.player_id,
          row.week,
          row.week_score,
          row.total,
          row.weekly_rank,
          row.overall_rank,
          row.archived_at,
        );
      }
      for (const row of data.schema_migrations ?? []) {
        db.prepare(
          "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
        ).run(row.version, row.applied_at);
      }
    });
    const integrity = store.db.prepare("PRAGMA integrity_check").get();
    const fk = store.db.prepare("PRAGMA foreign_key_check").all();
    return {
      counts,
      integrity: Object.values(integrity ?? {})[0] ?? "unknown",
      foreignKeyErrors: fk.length,
    };
  } finally {
    store.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  try {
    const result = importDatabase({ dir: args[0], dbFile: args[1] });
    console.log(JSON.stringify({ ok: result.integrity === "ok" && result.foreignKeyErrors === 0, ...result }, null, 2));
    process.exit(result.integrity === "ok" && result.foreignKeyErrors === 0 ? 0 : 1);
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message ?? error) }));
    process.exit(1);
  }
}
