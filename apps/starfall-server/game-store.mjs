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
  ensureBannerSave,
  offlineEfficiency,
  ratePerSecond,
  settleOffline,
  weekKey,
} from "./game-core.mjs";

export const SEASON_ID = "S1";

/** 首期版本建造项目：星桥修复。固定阶段、不按人数缩放。 */
export const BUILD_PROJECT = {
  id: "star-bridge",
  title: "星桥修复",
  subtitle: "把断裂的星桥重新接上，让它通向边境的另一端。",
  durationMs: 42 * 24 * 60 * 60 * 1000,
  pointGold: 10_000,
  maxPointsPerContribution: 5,
  maxPointsPerProject: 20,
  phases: [
    {
      id: "foundation",
      label: "地基",
      target: 30,
      description: "清理断桥两侧的碎石，重新立起承重的星石基座。",
    },
    {
      id: "deck",
      label: "桥面",
      target: 50,
      description: "铺设桥面与护栏，让商队和远征队可以通行。",
    },
    {
      id: "lamps",
      label: "星灯",
      target: 40,
      description: "点亮桥上的星灯，为夜里归来的人照路。",
    },
  ],
};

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

function parseBuildProject(row) {
  let phases = [];
  let progress = [];
  try {
    phases = JSON.parse(row.phases_json);
    progress = JSON.parse(row.progress_json);
  } catch {
    throw new GameStoreError("CORRUPT", "建造项目配置损坏");
  }
  return {
    id: row.project_id,
    title: row.title,
    subtitle: row.subtitle,
    status: row.status,
    startedAt: row.started_at,
    endsAt: row.ends_at,
    phases,
    progress,
    currentPhase: row.current_phase,
    settledAt: row.settled_at,
  };
}

function buildPhaseViews(project) {
  return project.phases.map((phase, index) => {
    const current = project.progress[index] ?? 0;
    return {
      id: phase.id,
      label: phase.label,
      description: phase.description,
      target: phase.target,
      progress: Math.min(current, phase.target),
      complete: current >= phase.target,
      current: index === project.currentPhase && project.status === "ACTIVE",
    };
  });
}

function buildRewardDefs(project, myPoints, claimed) {
  const allComplete = project.phases.every(
    (phase, index) => (project.progress[index] ?? 0) >= phase.target,
  );
  const defs = [
    {
      id: "first",
      label: "参与纪念",
      description: "第一次为星桥捐出一份力。",
      eligible: myPoints > 0,
    },
    {
      id: "personal-10",
      label: "十点建设者",
      description: "本期累计捐献 10 点建设物资。",
      eligible: myPoints >= 10,
    },
    {
      id: "personal-20",
      label: "二十点建设者",
      description: "本期累计捐献 20 点建设物资。",
      eligible: myPoints >= 20,
    },
    {
      id: "complete",
      label: "星桥落成纪念",
      description: "星桥全部阶段完成，所有参与者共享的纪念。",
      eligible:
        project.status === "SETTLED" && allComplete && myPoints > 0,
    },
  ];
  return defs.map((def) => ({
    ...def,
    claimed: claimed.includes(def.id),
  }));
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

CREATE TABLE IF NOT EXISTS build_projects (
  project_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  phases_json TEXT NOT NULL,
  progress_json TEXT NOT NULL,
  current_phase INTEGER NOT NULL DEFAULT 0,
  settled_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS build_contributions (
  player_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  phase INTEGER NOT NULL,
  points INTEGER NOT NULL,
  gold_spent INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_build_contributions_project
  ON build_contributions(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_build_contributions_player
  ON build_contributions(project_id, player_id);

CREATE TABLE IF NOT EXISTS build_rewards (
  project_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, player_id, tier_id)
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

  /** 服务端启动时用于重试旧云档清理；不改客户端本地清理状态。 */
  listPendingCleanup() {
    return this.db
      .prepare(
        `SELECT user_id, status FROM migration_jobs
         WHERE status IN ('IMPORTED','CLEANUP_PENDING')
         ORDER BY started_at ASC`,
      )
      .all();
  }

  getWeeklyProgress(week) {
    const row = this.db
      .prepare("SELECT progress FROM leaderboard_weeks WHERE week = ?")
      .get(week);
    return row?.progress ?? 0;
  }

  /**
   * 周切换后把上一周的正分榜归档到 leaderboard_archive，再重置当前周分数。
   * 由 addLeaderboardScore 在写入新周分数前调用；同一周重复调用幂等。
   */
  archivePreviousWeeks(currentWeek) {
    const now = this.now();
    const hasPrevious = this.db
      .prepare(
        `SELECT 1 FROM leaderboard_scores
         WHERE season_id = ? AND week < ? LIMIT 1`,
      )
      .get(SEASON_ID, currentWeek);
    if (!hasPrevious) return;

    this.db
      .prepare(
        `INSERT OR IGNORE INTO leaderboard_archive
         (season_id, player_id, week, week_score, total, weekly_rank, overall_rank, archived_at)
         SELECT s.season_id, s.player_id, s.week, s.week_score, s.total,
           (SELECT COUNT(*) + 1 FROM leaderboard_scores r
            WHERE r.season_id = s.season_id AND r.week = s.week
              AND (r.week_score > s.week_score
                OR (r.week_score = s.week_score AND r.player_id < s.player_id))),
           (SELECT COUNT(*) + 1 FROM leaderboard_scores o
            WHERE o.season_id = s.season_id
              AND (o.total > s.total
                OR (o.total = s.total AND o.player_id < s.player_id))),
           ?
         FROM leaderboard_scores s
         WHERE s.season_id = ? AND s.week < ? AND s.week_score > 0`,
      )
      .run(now, SEASON_ID, currentWeek);

    // total 是赛季累计，不能清零；只把“当前周”指针和本周分数重置。
    this.db
      .prepare(
        `UPDATE leaderboard_scores SET week = ?, week_score = 0
         WHERE season_id = ? AND week < ?`,
      )
      .run(currentWeek, SEASON_ID, currentWeek);
  }

  addLeaderboardScore({ playerId, displayName, week, score }) {
    if (!Number.isFinite(score) || score <= 0) return;
    const now = this.now();
    this.archivePreviousWeeks(week);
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
    const isCurrentWeek = week === weekKey(this.now());
    const archived = isCurrentWeek
      ? []
      : this.db
          .prepare(
            `SELECT a.player_id, i.display_name, a.week_score
             FROM leaderboard_archive a
             JOIN player_identities i ON i.player_id = a.player_id
             WHERE a.season_id = ? AND a.week = ?
             ORDER BY a.week_score DESC, a.player_id ASC LIMIT 50`,
          )
          .all(SEASON_ID, week);
    // 历史周尚未触发归档（整周无人产生新分数）时仍读 leaderboard_scores。
    const weekly =
      archived.length > 0
        ? archived
        : this.db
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
   * 建造项目：首期只有「星桥修复」一个项目。
   * 项目到期后惰性结算；历史项目保留，不覆盖。
   */
  ensureBuildProject(now = this.now()) {
    const active = this.db
      .prepare(
        "SELECT * FROM build_projects WHERE status='ACTIVE' ORDER BY started_at DESC LIMIT 1",
      )
      .get();
    if (active) return parseBuildProject(active);
    const existing = this.db
      .prepare("SELECT * FROM build_projects WHERE project_id=?")
      .get(BUILD_PROJECT.id);
    if (existing) return parseBuildProject(existing);
    this.db
      .prepare(
        `INSERT OR IGNORE INTO build_projects
         (project_id, title, subtitle, status, started_at, ends_at,
          phases_json, progress_json, current_phase, settled_at, created_at)
         VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, 0, NULL, ?)`,
      )
      .run(
        BUILD_PROJECT.id,
        BUILD_PROJECT.title,
        BUILD_PROJECT.subtitle,
        now,
        now + BUILD_PROJECT.durationMs,
        JSON.stringify(BUILD_PROJECT.phases),
        JSON.stringify(BUILD_PROJECT.phases.map(() => 0)),
        now,
      );
    return parseBuildProject(
      this.db
        .prepare("SELECT * FROM build_projects WHERE project_id=?")
        .get(BUILD_PROJECT.id),
    );
  }

  settleBuildProject(project, now = this.now()) {
    const allComplete = project.phases.every(
      (phase, index) => (project.progress[index] ?? 0) >= phase.target,
    );
    if (project.status !== "ACTIVE") return project;
    if (now < project.endsAt && !allComplete) return project;
    this.db
      .prepare(
        "UPDATE build_projects SET status='SETTLED', settled_at=? WHERE project_id=? AND status='ACTIVE'",
      )
      .run(now, project.id);
    return { ...project, status: "SETTLED", settledAt: now };
  }

  getBuildState(userId, now = this.now()) {
    const project = this.settleBuildProject(this.ensureBuildProject(now), now);
    const phases = buildPhaseViews(project);
    const totalProgress = phases.reduce((sum, phase) => sum + phase.progress, 0);
    const totalTarget = phases.reduce((sum, phase) => sum + phase.target, 0);
    const participants =
      this.db
        .prepare(
          "SELECT COUNT(DISTINCT player_id) AS count FROM build_contributions WHERE project_id=?",
        )
        .get(project.id)?.count ?? 0;
    const recent = this.db
      .prepare(
        `SELECT c.points, c.phase, c.created_at, i.display_name
         FROM build_contributions c
         JOIN player_identities i ON i.player_id = c.player_id
         WHERE c.project_id=?
         ORDER BY c.created_at DESC LIMIT 8`,
      )
      .all(project.id)
      .map((row) => ({
        name: row.display_name,
        points: row.points,
        phase: project.phases[row.phase]?.label ?? "",
        at: row.created_at,
      }));

    let me = null;
    if (userId) {
      const player = this.getPlayer(userId);
      if (player) {
        const mine = this.db
          .prepare(
            `SELECT COALESCE(SUM(points),0) AS points,
                    COALESCE(SUM(gold_spent),0) AS gold
             FROM build_contributions WHERE project_id=? AND player_id=?`,
          )
          .get(project.id, player.playerId);
        const claimed = this.db
          .prepare(
            "SELECT tier_id FROM build_rewards WHERE project_id=? AND player_id=?",
          )
          .all(project.id, player.playerId)
          .map((row) => row.tier_id);
        me = {
          points: mine.points,
          gold: mine.gold,
          maxPoints: BUILD_PROJECT.maxPointsPerProject,
          rewards: buildRewardDefs(project, mine.points, claimed),
        };
      }
    }

    return {
      project: {
        id: project.id,
        title: project.title,
        subtitle: project.subtitle,
        status: project.status,
        startedAt: project.startedAt,
        endsAt: project.endsAt,
        settledAt: project.settledAt,
      },
      phases,
      totalProgress,
      totalTarget,
      participants,
      recent,
      me,
      pointGold: BUILD_PROJECT.pointGold,
      maxPointsPerContribution: BUILD_PROJECT.maxPointsPerContribution,
      serverNow: now,
    };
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
   * 全服建造捐献：扣个人金币、加公共进度、写贡献流水与幂等收据。
   * 只在单个 SQLite 写事务内完成；不信任客户端上报的金币。
   */
  contributeToBuild({ userId, operationId, points, requestHash, now = this.now() }) {
    if (
      !Number.isInteger(points) ||
      points < 1 ||
      points > BUILD_PROJECT.maxPointsPerContribution
    ) {
      throw new GameStoreError("INVALID_POINTS", "捐献点数无效");
    }
    return this.transaction(() => {
      const existing = this.db
        .prepare(
          "SELECT request_hash, result_json FROM action_receipts WHERE user_id=? AND operation_id=?",
        )
        .get(userId, operationId);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new GameStoreError("OPERATION_CONFLICT", "同一操作 ID 对应不同请求");
        }
        return { replay: true, result: JSON.parse(existing.result_json) };
      }

      const row = this.db
        .prepare("SELECT * FROM players WHERE user_id=?")
        .get(userId);
      if (!row) throw new GameStoreError("PLAYER_NOT_FOUND", "玩家存档不存在");

      let state = ensureBannerSave(parseState(row));
      const elapsed = Math.max(0, now - state.lastSettledAt);
      const efficiency = elapsed <= 180_000 ? 1 : offlineEfficiency(state);
      state = settleOffline(state, now, efficiency).save;

      const project = this.settleBuildProject(
        this.ensureBuildProject(now),
        now,
      );
      if (project.status !== "ACTIVE" || now >= project.endsAt) {
        throw new GameStoreError("PROJECT_CLOSED", "本期建造已经结束");
      }
      const phaseIndex = project.currentPhase;
      const phase = project.phases[phaseIndex];
      if (!phase) {
        throw new GameStoreError("PROJECT_COMPLETE", "本期建设已经完成");
      }

      const mine = this.db
        .prepare(
          `SELECT COALESCE(SUM(points),0) AS points
           FROM build_contributions WHERE project_id=? AND player_id=?`,
        )
        .get(project.id, row.player_id);
      const personalRemaining =
        BUILD_PROJECT.maxPointsPerProject - mine.points;
      if (personalRemaining < 1) {
        throw new GameStoreError(
          "PLAYER_LIMIT",
          `本期个人捐献上限为 ${BUILD_PROJECT.maxPointsPerProject} 点`,
        );
      }

      const current = project.progress[phaseIndex] ?? 0;
      const remaining = Math.max(0, phase.target - current);
      const accepted = Math.min(points, personalRemaining, remaining);
      if (accepted < 1) {
        throw new GameStoreError("PHASE_COMPLETE", "当前阶段已经完成");
      }
      const goldSpent = accepted * BUILD_PROJECT.pointGold;
      if (state.gold < goldSpent) {
        throw new GameStoreError("GOLD_NOT_ENOUGH", "金币不足");
      }

      state = { ...state, gold: state.gold - goldSpent };
      const progress = [...project.progress];
      progress[phaseIndex] = current + accepted;
      let currentPhase = project.currentPhase;
      if (progress[phaseIndex] >= phase.target) currentPhase += 1;

      const nextRevision = row.revision + 1;
      const updated = this.db
        .prepare(
          `UPDATE players SET save_json=?, revision=?, updated_at=?,
           last_settled_at=? WHERE user_id=? AND revision=?`,
        )
        .run(
          JSON.stringify(state),
          nextRevision,
          now,
          state.lastSettledAt ?? now,
          userId,
          row.revision,
        );
      if (updated.changes !== 1) {
        throw new GameStoreError("STATE_CONFLICT", "存档版本冲突");
      }

      this.db
        .prepare(
          `UPDATE build_projects
           SET progress_json=?, current_phase=? WHERE project_id=?`,
        )
        .run(JSON.stringify(progress), currentPhase, project.id);

      this.db
        .prepare(
          `INSERT INTO build_contributions
           (player_id, operation_id, project_id, phase, points, gold_spent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          row.player_id,
          operationId,
          project.id,
          phaseIndex,
          accepted,
          goldSpent,
          now,
        );

      const result = {
        acceptedPoints: accepted,
        requestedPoints: points,
        goldSpent,
        phase: phase.id,
        phaseProgress: progress[phaseIndex],
        phaseTarget: phase.target,
        projectComplete: currentPhase >= project.phases.length,
      };
      this.db
        .prepare(
          `INSERT INTO action_receipts
           (user_id, operation_id, request_hash, result_json, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(userId, operationId, requestHash, JSON.stringify(result), now);

      return {
        replay: false,
        state,
        revision: nextRevision,
        result,
        settledAt: state.lastSettledAt ?? now,
      };
    });
  }

  claimBuildReward({ userId, operationId, tierId, requestHash, now = this.now() }) {
    return this.transaction(() => {
      const existing = this.db
        .prepare(
          "SELECT request_hash, result_json FROM action_receipts WHERE user_id=? AND operation_id=?",
        )
        .get(userId, operationId);
      if (existing) {
        if (existing.request_hash !== requestHash) {
          throw new GameStoreError("OPERATION_CONFLICT", "同一操作 ID 对应不同请求");
        }
        return { replay: true, result: JSON.parse(existing.result_json) };
      }

      const player = this.getPlayer(userId);
      if (!player) throw new GameStoreError("PLAYER_NOT_FOUND", "玩家存档不存在");
      const project = this.settleBuildProject(
        this.ensureBuildProject(now),
        now,
      );
      const mine = this.db
        .prepare(
          `SELECT COALESCE(SUM(points),0) AS points
           FROM build_contributions WHERE project_id=? AND player_id=?`,
        )
        .get(project.id, player.playerId);
      const claimed = this.db
        .prepare(
          "SELECT tier_id FROM build_rewards WHERE project_id=? AND player_id=?",
        )
        .all(project.id, player.playerId)
        .map((entry) => entry.tier_id);
      const reward = buildRewardDefs(project, mine.points, claimed).find(
        (entry) => entry.id === tierId,
      );
      if (!reward) throw new GameStoreError("REWARD_NOT_FOUND", "纪念不存在");
      if (!reward.eligible) {
        throw new GameStoreError("REWARD_NOT_ELIGIBLE", "条件尚未达成");
      }
      if (reward.claimed) {
        throw new GameStoreError("REWARD_CLAIMED", "纪念已经领取");
      }

      const inserted = this.db
        .prepare(
          `INSERT OR IGNORE INTO build_rewards
           (project_id, player_id, tier_id, claimed_at) VALUES (?, ?, ?, ?)`,
        )
        .run(project.id, player.playerId, tierId, now);
      if (inserted.changes !== 1) {
        throw new GameStoreError("REWARD_CLAIMED", "纪念已经领取");
      }

      const result = { tierId, claimedAt: now };
      this.db
        .prepare(
          `INSERT INTO action_receipts
           (user_id, operation_id, request_hash, result_json, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(userId, operationId, requestHash, JSON.stringify(result), now);
      return { replay: false, result };
    });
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
    random = serverRandom,
  }) {
    const now = this.now();
    return this.transaction(() => {
      const existing =
        this.db
          .prepare(
            "SELECT request_hash, result_json FROM action_receipts WHERE user_id=? AND operation_id=?",
          )
          .get(userId, operationId) ??
        this.db
          .prepare(
            "SELECT request_hash, result_json FROM operations WHERE user_id=? AND operation_id=?",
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

      const state = ensureBannerSave(parseState(row));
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
        random,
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
      const resultJson = JSON.stringify(resultPayload);
      // 普通动作写入永久幂等收据；session.enter 只写可轮转的 operations，
      // 避免每次进入游戏都新增一条永不清理的 receipt。
      if (action.type !== "session.enter") {
        this.db
          .prepare(
            `INSERT INTO action_receipts
             (user_id, operation_id, request_hash, result_json, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(userId, operationId, requestHash, resultJson, now);
      }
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
