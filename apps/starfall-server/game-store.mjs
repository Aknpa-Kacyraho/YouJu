/**
 * 《星渡公会》服务器权威存档存储层。
 *
 * - SQLite（node:sqlite）单文件；WAL；短事务。
 * - 一次动作 = 一个事务：幂等检查 → 读档 → 结算/规则 → 写档 + operation。
 * - 不在事务内做网络/文件 IO。
 */

import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  RULES_VERSION,
  applyAction,
  createNewSave,
  ratePerSecond,
  weekKey,
} from "./game-core.mjs";

export const SEASON_ID = "S1";

export class GameStoreError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = "GameStoreError";
    this.code = code;
    this.extra = extra;
  }
}

function serverRandom() {
  return randomBytes(4).readUInt32BE(0) / 2 ** 32;
}

function parseState(row) {
  try {
    return JSON.parse(row.save_json);
  } catch {
    throw new GameStoreError("CORRUPT", "权威存档 JSON 损坏");
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_identities (
  player_id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS players (
  user_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  revision INTEGER NOT NULL,
  save_json TEXT NOT NULL,
  save_version INTEGER NOT NULL,
  rules_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_settled_at INTEGER NOT NULL,
  FOREIGN KEY (player_id) REFERENCES player_identities(player_id)
);

CREATE TABLE IF NOT EXISTS operations (
  user_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_operations_user_time
  ON operations(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_operations_created_at
  ON operations(created_at);

CREATE TABLE IF NOT EXISTS action_receipts (
  user_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_action_receipts_created_at
  ON action_receipts(created_at);

CREATE TABLE IF NOT EXISTS migration_jobs (
  user_id TEXT PRIMARY KEY,
  migration_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  source_fingerprint TEXT,
  status TEXT NOT NULL,
  imported_revision INTEGER,
  started_at INTEGER NOT NULL,
  committed_at INTEGER,
  cleanup_completed_at INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS leaderboard_seasons (
  season_id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  season_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  week TEXT NOT NULL,
  week_score INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_week_rank
  ON leaderboard_scores(season_id, week, week_score DESC, player_id);
CREATE INDEX IF NOT EXISTS idx_leaderboard_total_rank
  ON leaderboard_scores(season_id, total DESC, player_id);

CREATE TABLE IF NOT EXISTS leaderboard_weeks (
  week TEXT PRIMARY KEY,
  progress INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS leaderboard_archive (
  season_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  week TEXT NOT NULL,
  week_score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  weekly_rank INTEGER,
  overall_rank INTEGER,
  archived_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_id, week)
);
`;

export class GameStore {
  constructor({ file, now = () => Date.now() }) {
    this.file = file;
    this.now = now;
    mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec(SCHEMA);
    const version = this.db
      .prepare("SELECT version FROM schema_migrations WHERE version = 1")
      .get();
    if (!version) {
      this.db
        .prepare(
          "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?)",
        )
        .run(this.now());
    }
    const season = this.db
      .prepare("SELECT season_id FROM leaderboard_seasons WHERE season_id = ?")
      .get(SEASON_ID);
    if (!season) {
      this.db
        .prepare(
          "INSERT INTO leaderboard_seasons (season_id, started_at, status) VALUES (?, ?, 'active')",
        )
        .run(SEASON_ID, this.now());
    }
    // 把已有 operations 回填为独立幂等收据；之后清理 operations 不影响重放。
    this.db.exec(
      `INSERT OR IGNORE INTO action_receipts
       (user_id, operation_id, request_hash, result_json, created_at)
       SELECT user_id, operation_id, request_hash, result_json, created_at
       FROM operations;`,
    );
  }

  close() {
    this.db.close();
  }

  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // ignore
      }
      throw error;
    }
  }

  getPlayer(userId) {
    const row = this.db
      .prepare("SELECT * FROM players WHERE user_id = ?")
      .get(userId);
    if (!row) return null;
    return {
      userId: row.user_id,
      playerId: row.player_id,
      displayName: row.display_name,
      revision: row.revision,
      state: parseState(row),
      saveVersion: row.save_version,
      rulesVersion: row.rules_version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastSettledAt: row.last_settled_at,
    };
  }

  ensurePlayer({ userId, playerId, displayName }) {
    const existing = this.getPlayer(userId);
    if (existing) return existing;
    const now = this.now();
    const name = (displayName || "团长").slice(0, 16);
    const initial = createNewSave(now);
    this.transaction(() => {
      const identity = this.db
        .prepare("SELECT user_id FROM player_identities WHERE player_id = ?")
        .get(playerId);
      if (identity && identity.user_id && identity.user_id !== userId) {
        throw new GameStoreError("PLAYER_ID_CONFLICT", "玩家身份已被占用");
      }
      this.db
        .prepare(
          `INSERT INTO player_identities (player_id, user_id, display_name, created_at, status)
           VALUES (?, ?, ?, ?, 'active')
           ON CONFLICT(player_id) DO UPDATE SET
             user_id = excluded.user_id,
             display_name = excluded.display_name`,
        )
        .run(playerId, userId, name, now);
      this.db
        .prepare(
          `INSERT INTO players
           (user_id, player_id, display_name, revision, save_json, save_version,
            rules_version, created_at, updated_at, last_settled_at)
           VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          playerId,
          name,
          JSON.stringify(initial),
          initial.version,
          RULES_VERSION,
          now,
          now,
          now,
        );
    });
    return this.getPlayer(userId);
  }

  /**
   * 迁移脚本专用：直接落一个权威档，不写 migration_jobs。
   * 玩家首次登录时仍走 import 流程；seed 只负责把旧账号云档搬进 SQLite。
   */
  seedPlayer({ userId, playerId, displayName, state }) {
    return this.transaction(() => {
      const existing = this.getPlayer(userId);
      if (existing) return { skipped: true, revision: existing.revision };
      const now = this.now();
      const name = (displayName || state.playerName || "团长").slice(0, 16);
      const identity = this.db
        .prepare("SELECT user_id FROM player_identities WHERE player_id = ?")
        .get(playerId);
      if (identity && identity.user_id && identity.user_id !== userId) {
        throw new GameStoreError("PLAYER_ID_CONFLICT", "玩家身份已被占用");
      }
      this.db
        .prepare(
          `INSERT INTO player_identities (player_id, user_id, display_name, created_at, status)
           VALUES (?, ?, ?, ?, 'active')
           ON CONFLICT(player_id) DO UPDATE SET
             user_id = excluded.user_id,
             display_name = excluded.display_name`,
        )
        .run(playerId, userId, name, now);
      this.db
        .prepare(
          `INSERT INTO players
           (user_id, player_id, display_name, revision, save_json, save_version,
            rules_version, created_at, updated_at, last_settled_at)
           VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          playerId,
          name,
          JSON.stringify(state),
          state.version,
          RULES_VERSION,
          state.createdAt ?? now,
          now,
          state.lastSettledAt ?? now,
        );
      return { skipped: false, revision: 1 };
    });
  }

  getMigrationJob(userId) {
    return (
      this.db
        .prepare("SELECT * FROM migration_jobs WHERE user_id = ?")
        .get(userId) ?? null
    );
  }

  createMigrationJob({ userId, source, sourceFingerprint }) {
    const existing = this.getMigrationJob(userId);
    if (existing) return existing;
    this.db
      .prepare(
        `INSERT INTO migration_jobs
         (user_id, migration_id, source, source_fingerprint, status, started_at)
         VALUES (?, ?, ?, ?, 'PENDING', ?)`,
      )
      .run(userId, randomUUID(), source, sourceFingerprint, this.now());
    return this.getMigrationJob(userId);
  }

  markImportFailed(userId, message) {
    this.db
      .prepare(
        "UPDATE migration_jobs SET status = 'FAILED', last_error = ? WHERE user_id = ?",
      )
      .run(String(message).slice(0, 500), userId);
  }

  commitImport({ userId, playerId, displayName, state, source, sourceFingerprint }) {
    const now = this.now();
    const name = (displayName || state.playerName || "团长").slice(0, 16);
    return this.transaction(() => {
      const job = this.getMigrationJob(userId);
      if (job && (job.status === "IMPORTED" || job.status === "CLEANUP_PENDING" || job.status === "COMPLETED")) {
        return { alreadyImported: true, job };
      }
      if (!job) {
        this.db
          .prepare(
            `INSERT INTO migration_jobs
             (user_id, migration_id, source, source_fingerprint, status, started_at)
             VALUES (?, ?, ?, ?, 'PENDING', ?)`,
          )
          .run(userId, randomUUID(), source, sourceFingerprint, now);
      }
      const identity = this.db
        .prepare("SELECT user_id FROM player_identities WHERE player_id = ?")
        .get(playerId);
      if (identity && identity.user_id && identity.user_id !== userId) {
        throw new GameStoreError("PLAYER_ID_CONFLICT", "玩家身份已被占用");
      }
      this.db
        .prepare(
          `INSERT INTO player_identities (player_id, user_id, display_name, created_at, status)
           VALUES (?, ?, ?, ?, 'active')
           ON CONFLICT(player_id) DO UPDATE SET
             user_id = excluded.user_id,
             display_name = excluded.display_name`,
        )
        .run(playerId, userId, name, now);
      const existing = this.getPlayer(userId);
      if (existing) {
        const updated = this.db
          .prepare(
            `UPDATE players SET player_id=?, display_name=?, revision=revision+1,
             save_json=?, save_version=?, rules_version=?, updated_at=?,
             last_settled_at=? WHERE user_id=? AND revision=?`,
          )
          .run(
            playerId,
            name,
            JSON.stringify(state),
            state.version,
            RULES_VERSION,
            now,
            state.lastSettledAt ?? now,
            userId,
            existing.revision,
          );
        if (updated.changes !== 1) {
          throw new GameStoreError("STATE_CONFLICT", "导入时存档版本冲突");
        }
      } else {
        this.db
          .prepare(
            `INSERT INTO players
             (user_id, player_id, display_name, revision, save_json, save_version,
              rules_version, created_at, updated_at, last_settled_at)
             VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            userId,
            playerId,
            name,
            JSON.stringify(state),
            state.version,
            RULES_VERSION,
            state.createdAt ?? now,
            now,
            state.lastSettledAt ?? now,
          );
      }
      const revision = this.getPlayer(userId).revision;
      this.db
        .prepare(
          `UPDATE migration_jobs SET status='IMPORTED', imported_revision=?,
           committed_at=?, source=?, source_fingerprint=?, last_error=NULL
           WHERE user_id=?`,
        )
        .run(revision, now, source, sourceFingerprint ?? null, userId);
      return { alreadyImported: false, revision };
    });
  }

  markCleanupPending(userId) {
    this.db
      .prepare(
        "UPDATE migration_jobs SET status='CLEANUP_PENDING' WHERE user_id=? AND status='IMPORTED'",
      )
      .run(userId);
  }

  ackCleanup(userId) {
    this.db
      .prepare(
        "UPDATE migration_jobs SET status='COMPLETED', cleanup_completed_at=? WHERE user_id=? AND status IN ('IMPORTED','CLEANUP_PENDING')",
      )
      .run(this.now(), userId);
    return this.getMigrationJob(userId);
  }

  getWeeklyProgress(week) {
    const row = this.db
      .prepare("SELECT progress FROM leaderboard_weeks WHERE week = ?")
      .get(week);
    return row?.progress ?? 0;
  }

  addLeaderboardScore({ playerId, displayName, week, score }) {
    if (!Number.isFinite(score) || score <= 0) return;
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO leaderboard_scores
         (season_id, player_id, week, week_score, total, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(season_id, player_id) DO UPDATE SET
           week = excluded.week,
           week_score = CASE WHEN leaderboard_scores.week = excluded.week
             THEN leaderboard_scores.week_score + excluded.week_score
             ELSE excluded.week_score END,
           total = leaderboard_scores.total + excluded.total,
           updated_at = excluded.updated_at`,
      )
      .run(SEASON_ID, playerId, week, score, score, now);
    this.db
      .prepare(
        `INSERT INTO leaderboard_weeks (week, progress) VALUES (?, ?)
         ON CONFLICT(week) DO UPDATE SET progress = progress + excluded.progress`,
      )
      .run(week, score);
  }

  getLeaderboard(week) {
    const weekly = this.db
      .prepare(
        `SELECT s.player_id, i.display_name, s.week_score
         FROM leaderboard_scores s
         JOIN player_identities i ON i.player_id = s.player_id
         WHERE s.season_id = ? AND s.week = ?
         ORDER BY s.week_score DESC, s.player_id ASC LIMIT 50`,
      )
      .all(SEASON_ID, week);
    const overall = this.db
      .prepare(
        `SELECT s.player_id, i.display_name, s.total
         FROM leaderboard_scores s
         JOIN player_identities i ON i.player_id = s.player_id
         WHERE s.season_id = ?
         ORDER BY s.total DESC, s.player_id ASC LIMIT 50`,
      )
      .all(SEASON_ID);
    const progress = this.getWeeklyProgress(week);
    return { weekly, overall, progress };
  }

  /**
   * 返回玩家在当前赛季的个人名次。
   * 同分同名次：名次 = 同赛季中严格高于自己的玩家数 + 1。
   */
  getPlayerRank(week, playerId) {
    const row = this.db
      .prepare(
        `SELECT s.week, s.week_score, s.total, i.display_name
         FROM leaderboard_scores s
         JOIN player_identities i ON i.player_id = s.player_id
         WHERE s.season_id = ? AND s.player_id = ?`,
      )
      .get(SEASON_ID, playerId);
    if (!row) {
      return {
        name: null,
        week: null,
        weekScore: 0,
        total: 0,
        weeklyRank: null,
        overallRank: null,
      };
    }
    const weeklyRank =
      row.week === week
        ? this.db
            .prepare(
              `SELECT COUNT(*) + 1 AS rank
               FROM leaderboard_scores
               WHERE season_id = ? AND week = ? AND week_score > ?`,
            )
            .get(SEASON_ID, week, row.week_score)?.rank ?? null
        : null;
    const overallRank =
      this.db
        .prepare(
          `SELECT COUNT(*) + 1 AS rank
           FROM leaderboard_scores
           WHERE season_id = ? AND total > ?`,
        )
        .get(SEASON_ID, row.total)?.rank ?? null;
    return {
      name: row.display_name,
      week: row.week,
      weekScore: row.week === week ? row.week_score : 0,
      total: row.total,
      weeklyRank,
      overallRank,
    };
  }

  /**
   * 执行一次权威动作。
   * handler 返回 { nextState, result, leaderboard? }；leaderboard 在同一事务内写入。
   */
  applyGameAction({
    userId,
    operationId,
    actionType,
    requestHash,
    action,
    weeklyProgress,
    expectedRevision,
  }) {
    const now = this.now();
    return this.transaction(() => {
      const existing = this.db
        .prepare(
          "SELECT request_hash, result_json FROM action_receipts WHERE user_id=? AND operation_id=?",
        )
        .get(userId, operationId);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new GameStoreError(
            "OPERATION_CONFLICT",
            "同一操作 ID 对应不同请求",
          );
        }
        return {
          replay: true,
          result: JSON.parse(existing.result_json),
        };
      }

      const row = this.db
        .prepare("SELECT * FROM players WHERE user_id = ?")
        .get(userId);
      if (!row) throw new GameStoreError("PLAYER_NOT_FOUND", "玩家存档不存在");

      const state = parseState(row);
      if (
        expectedRevision !== undefined &&
        expectedRevision !== null &&
        expectedRevision !== row.revision
      ) {
        throw new GameStoreError("STATE_CONFLICT", "存档版本冲突", {
          currentRevision: row.revision,
        });
      }
      const currentWeek = weekKey(now);
      const personalRow = this.db
        .prepare(
          `SELECT week, week_score FROM leaderboard_scores
           WHERE season_id = ? AND player_id = ?`,
        )
        .get(SEASON_ID, row.player_id);
      const personalWeekScore =
        personalRow?.week === currentWeek ? personalRow.week_score : 0;
      const effectiveWeeklyProgress =
        action.type === "weekly.claim"
          ? this.getWeeklyProgress(currentWeek)
          : weeklyProgress;
      const outcome = applyAction(state, action, {
        now,
        random: serverRandom,
        weeklyProgress: effectiveWeeklyProgress,
        personalWeekScore,
        rulesVersion: RULES_VERSION,
      });
      if (!outcome.ok) {
        throw new GameStoreError(outcome.code, outcome.message);
      }

      const next = outcome.state;
      const nextRevision = row.revision + 1;
      const updated = this.db
        .prepare(
          `UPDATE players SET save_json=?, revision=?, updated_at=?,
           last_settled_at=?, display_name=COALESCE(?, display_name)
           WHERE user_id=? AND revision=?`,
        )
        .run(
          JSON.stringify(next),
          nextRevision,
          now,
          next.lastSettledAt ?? now,
          action.type === "profile.rename" ? next.playerName ?? null : null,
          userId,
          row.revision,
        );
      if (updated.changes !== 1) {
        throw new GameStoreError("STATE_CONFLICT", "存档版本冲突");
      }

      if (action.type === "profile.rename" && next.playerName) {
        this.db
          .prepare(
            "UPDATE player_identities SET display_name=? WHERE player_id=?",
          )
          .run(next.playerName, row.player_id);
      }

      const resultPayload = {
        result: outcome.result,
        revision: nextRevision,
        report: outcome.report,
      };
      if (action.type !== "session.enter") {
        const resultJson = JSON.stringify(resultPayload);
        this.db
          .prepare(
            `INSERT INTO action_receipts
             (user_id, operation_id, request_hash, result_json, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(userId, operationId, requestHash, resultJson, now);
        this.db
          .prepare(
            `INSERT INTO operations
             (user_id, operation_id, action_type, request_hash, result_json, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            userId,
            operationId,
            actionType,
            requestHash,
            resultJson,
            now,
          );
      }

      if (
        action.type === "expedition.claim" &&
        outcome.result &&
        outcome.result.reward &&
        Number.isFinite(outcome.result.reward.explorePoints)
      ) {
        const week = weekKey(now);
        this.addLeaderboardScore({
          playerId: row.player_id,
          displayName: row.display_name,
          week,
          score: outcome.result.reward.explorePoints,
        });
      }

      return {
        replay: false,
        state: next,
        revision: nextRevision,
        result: resultPayload,
        settledAt: next.lastSettledAt ?? now,
        ratePerSecond: ratePerSecond(next),
      };
    });
  }
}
