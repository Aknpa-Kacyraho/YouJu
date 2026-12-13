#!/usr/bin/env node
/**
 * 只读导出 SQLite 权威存档为 JSON。
 *
 * 用于灾备、迁移演练和 SQLite → JSON 回灌验证。
 * 不修改源数据库；导出期间使用只读事务保证一致性。
 */

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const TABLES = [
  {
    name: "players",
    file: "players.json",
    order: "user_id",
  },
  {
    name: "player_identities",
    file: "player_identities.json",
    order: "player_id",
  },
  {
    name: "operations",
    file: "operations.json",
    order: "user_id, operation_id",
  },
  {
    name: "migration_jobs",
    file: "migration_jobs.json",
    order: "user_id",
  },
  {
    name: "leaderboard_seasons",
    file: "leaderboard_seasons.json",
    order: "season_id",
  },
  {
    name: "leaderboard_scores",
    file: "leaderboard_scores.json",
    order: "season_id, player_id",
  },
  {
    name: "leaderboard_weeks",
    file: "leaderboard_weeks.json",
    order: "week",
  },
  {
    name: "leaderboard_archive",
    file: "leaderboard_archive.json",
    order: "season_id, player_id, week",
  },
  {
    name: "schema_migrations",
    file: "schema_migrations.json",
    order: "version",
  },
];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function exportDatabase({ dbFile, outDir }) {
  if (!dbFile) throw new Error("dbFile required");
  if (!outDir) throw new Error("outDir required");
  mkdirSync(outDir, { recursive: true });

  const db = new DatabaseSync(resolve(dbFile), { readOnly: true });
  const files = [];
  const counts = {};
  try {
    db.exec("PRAGMA query_only = ON;");
    db.exec("BEGIN;");
    for (const table of TABLES) {
      const rows = db
        .prepare(`SELECT * FROM ${table.name} ORDER BY ${table.order}`)
        .all();
      let payload = rows;
      if (table.name === "players") {
        payload = rows.map((row) => {
          const { save_json, ...rest } = row;
          return { ...rest, save: JSON.parse(save_json) };
        });
      }
      const text = JSON.stringify(payload, null, 2);
      const file = join(outDir, table.file);
      writeFileSync(file, text, "utf8");
      counts[table.name] = rows.length;
      files.push({
        file: table.file,
        table: table.name,
        rows: rows.length,
        bytes: Buffer.byteLength(text),
        sha256: sha256(text),
      });
    }
    db.exec("COMMIT;");
  } catch (error) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      // ignore
    }
    throw error;
  } finally {
    db.close();
  }

  const schema = counts.schema_migrations ?? 0;
  const manifest = {
    format: "starfall-sqlite-export",
    version: 1,
    generatedAt: new Date().toISOString(),
    sourceDb: resolve(dbFile),
    schemaRows: schema,
    counts,
    files,
  };
  writeFileSync(
    join(outDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dbFile =
    process.env.STARFALL_DATA_DIR
      ? join(process.env.STARFALL_DATA_DIR, "starfall.db")
      : args[0];
  const outDir = args[1] ?? `export-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  try {
    const manifest = exportDatabase({ dbFile, outDir });
    console.log(JSON.stringify({ ok: true, outDir, counts: manifest.counts }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error.message ?? error) }));
    process.exit(1);
  }
}
