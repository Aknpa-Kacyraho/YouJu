#!/usr/bin/env node
/**
 * SQLite 一致性备份。
 *
 * WAL 模式下不能只复制 starfall.db；先 checkpoint，再用 VACUUM INTO 生成快照。
 * 备份后打开快照执行 integrity_check。
 *
 * 用法：
 *   STARFALL_DATA_DIR=/opt/starfall/data BACKUP_DIR=/opt/starfall/backups node backup-db.mjs
 */

import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(process.cwd(), "data");
const OUT_DIR =
  process.env.BACKUP_DIR ?? join(process.cwd(), "backups");
const DB_FILE = join(DATA_DIR, "starfall.db");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = join(OUT_DIR, `starfall-${stamp}.db`);

mkdirSync(OUT_DIR, { recursive: true });

if (!existsSync(DB_FILE)) {
  console.error(JSON.stringify({ ok: false, error: "DB_NOT_FOUND", dbFile: DB_FILE }));
  process.exit(1);
}

const db = new DatabaseSync(DB_FILE);
try {
  db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}';`);
} finally {
  db.close();
}

const check = new DatabaseSync(target);
let integrity = "unknown";
let players = null;
try {
  const row = check.prepare("PRAGMA integrity_check").get();
  integrity = Object.values(row ?? {})[0] ?? "unknown";
  players = check.prepare("SELECT COUNT(*) AS count FROM players").get()?.count ?? null;
} finally {
  check.close();
}

for (const name of ["auth.json", "cloud-saves.json"]) {
  const source = join(DATA_DIR, name);
  if (existsSync(source)) {
    copyFileSync(source, join(OUT_DIR, `${name}.${stamp}`));
  }
}

const result = {
  ok: integrity === "ok",
  file: target,
  bytes: statSync(target).size,
  players,
  integrity,
  at: new Date().toISOString(),
};
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
