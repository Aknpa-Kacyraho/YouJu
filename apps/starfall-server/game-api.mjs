/**
 * 服务器权威存档 API。
 *
 * 前端只提交意图；服务端执行规则、写事务。
 * 路由：
 *   GET  /api/game/v1/state
 *   GET  /api/game/v1/build
 *   POST /api/game/v1/build/contribute
 *   POST /api/game/v1/build/claim
 *   POST /api/game/v1/session.enter
 *   POST /api/game/v1/action
 *   POST /api/game/v1/import
 *   POST /api/game/v1/import/cleanup-ack
 */

import { createHash, randomUUID } from "node:crypto";

import {
  GameStoreError,
  SEASON_ID,
} from "./game-store.mjs";
import { getClientIp } from "./client-ip.mjs";
import {
  RULES_VERSION,
  WEEKLY_GOAL_TIERS,
  migrateSave,
  ratePerSecond,
  weekKey,
} from "./game-core.mjs";

const MAX_ACTION_BODY = 32 * 1024;
const MAX_IMPORT_BODY = 300 * 1024;
const WEEKLY_GLOBAL_TARGET =
  WEEKLY_GOAL_TIERS[WEEKLY_GOAL_TIERS.length - 1].threshold;
const LEADERBOARD_PUBLIC_LIMIT = 60;
const LEADERBOARD_USER_LIMIT = 120;
const LEADERBOARD_WINDOW_MS = 60 * 60 * 1000;

const windows = new Map();

function windowLimited(key, limit, windowMs) {
  const now = Date.now();
  const entry = windows.get(key) ?? { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  windows.set(key, entry);
  return entry.count > limit;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function gameError(res, json, status, code, message, extra = {}) {
  json(res, status, { ok: false, error: { code, message, ...extra } });
}

function storeFailure(res, json, error) {
  if (error instanceof GameStoreError) {
    if (error.code === "OPERATION_CONFLICT") {
      gameError(res, json, 409, "OPERATION_CONFLICT", error.message);
      return;
    }
    if (error.code === "STATE_CONFLICT") {
      gameError(res, json, 409, "STATE_CONFLICT", error.message, {
        currentRevision: error.extra?.currentRevision,
      });
      return;
    }
    if (error.code === "PLAYER_NOT_FOUND" || error.code === "NOT_INITIALIZED") {
      gameError(res, json, 404, "NOT_INITIALIZED", "需要初始化存档");
      return;
    }
    if (error.code === "PLAYER_ID_CONFLICT") {
      gameError(res, json, 409, "PLAYER_ID_CONFLICT", error.message);
      return;
    }
    if (error.code === "ACTION_REJECTED") {
      gameError(res, json, 422, "ACTION_REJECTED", error.message);
      return;
    }
    if (error.code === "INVALID_ACTION") {
      gameError(res, json, 400, "INVALID_ACTION", error.message);
      return;
    }
    if (
      [
        "PROJECT_CLOSED",
        "PROJECT_COMPLETE",
        "PHASE_COMPLETE",
        "PLAYER_LIMIT",
        "GOLD_NOT_ENOUGH",
        "INVALID_POINTS",
        "REWARD_NOT_FOUND",
        "REWARD_NOT_ELIGIBLE",
        "REWARD_CLAIMED",
      ].includes(error.code)
    ) {
      gameError(res, json, 422, error.code, error.message);
      return;
    }
    if (error.code === "UNKNOWN_ACTION") {
      gameError(res, json, 422, "UNKNOWN_ACTION", error.message);
      return;
    }
    if (error.code === "CORRUPT" || error.code === "IO") {
      console.error(`starfall game: ${error.code}`);
      gameError(res, json, 503, "STORAGE_UNAVAILABLE", "存档存储暂时不可用");
      return;
    }
  }
  console.error("starfall game: unexpected error", error);
  gameError(res, json, 500, "INTERNAL_ERROR", "存档服务暂时不可用");
}

function currentPlayer(store, session, json, res) {
  const player = store.getPlayer(session.userId);
  if (!player) {
    gameError(res, json, 404, "NOT_INITIALIZED", "需要初始化存档");
    return null;
  }
  return player;
}

function statePayload(player) {
  return {
    state: player.state,
    revision: player.revision,
    settledAt: player.lastSettledAt,
    ratePerSecond: ratePerSecond(player.state),
    rulesVersion: RULES_VERSION,
    serverNow: Date.now(),
  };
}

/**
 * 删除账号旧云档；返回是否确认没有可读残留。
 * UNINITIALIZED 表示云档存储尚未初始化，此时不存在可读云档。
 */
function cleanupLegacyCloudSave({
  cloudSaves,
  cloudSecret,
  deriveCloudKey,
  hashSyncKey,
  userId,
}) {
  try {
    const hash = hashSyncKey(deriveCloudKey(cloudSecret, userId));
    cloudSaves.remove(hash);
    return true;
  } catch (error) {
    if (error?.code === "UNINITIALIZED") return true;
    return false;
  }
}

/**
 * 启动时对账未完成导入的旧云档清理。
 * 只处理服务端云档，不代替客户端 cleanup-ack。
 */
export function reconcileMigrationCleanup({
  store,
  cloudSaves,
  cloudSecret,
  deriveCloudKey,
  hashSyncKey,
}) {
  const jobs = store.listPendingCleanup();
  let cleaned = 0;
  let failed = 0;
  for (const job of jobs) {
    const ok = cleanupLegacyCloudSave({
      cloudSaves,
      cloudSecret,
      deriveCloudKey,
      hashSyncKey,
      userId: job.user_id,
    });
    if (ok) {
      store.markCleanupPending(job.user_id);
      cleaned += 1;
    } else {
      failed += 1;
    }
  }
  return { scanned: jobs.length, cleaned, failed };
}

function parseAction(body) {
  if (!body || typeof body !== "object") return null;
  if (typeof body.type !== "string" || body.type.length > 64) return null;
  const payload =
    body.payload && typeof body.payload === "object" && !Array.isArray(body.payload)
      ? body.payload
      : {};
  return { ...payload, type: body.type };
}

function isValidWeekKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return false;
  return weekKey(date.getTime()) === value;
}

function rankEntries(entries) {
  let previous = null;
  let rank = 0;
  return entries.map((entry, index) => {
    if (previous === null || entry.score !== previous) rank = index + 1;
    previous = entry.score;
    return { rank, name: entry.name, score: entry.score };
  });
}

function leaderboardPayload(store, session, week) {
  const board = store.getLeaderboard(week);
  const weekly = rankEntries(
    board.weekly.map((entry) => ({
      name: entry.display_name,
      score: entry.week_score,
    })),
  );
  const overall = rankEntries(
    board.overall.map((entry) => ({
      name: entry.display_name,
      score: entry.total,
    })),
  );
  // me 始终表示当前周的个人状态；week 参数只影响公开榜单。
  const me = session
    ? store.getPlayerRank(weekKey(store.now()), session.playerId)
    : null;
  return {
    week,
    season: SEASON_ID,
    target: WEEKLY_GLOBAL_TARGET,
    progress: board.progress,
    weekly,
    overall,
    me: me
      ? {
          name: me.name ?? session.displayName,
          weekScore: me.weekScore,
          total: me.total,
          weeklyRank: me.weeklyRank,
          overallRank: me.overallRank,
        }
      : null,
  };
}

export async function handleGameApi(req, res, url, deps) {
  const {
    store,
    session,
    json,
    readBody,
    cloudSaves,
    cloudSecret,
    deriveCloudKey,
    hashSyncKey,
    validateSave,
    isAllowedOrigin,
    getClientIp,
  } = deps;

  const clientHeader = req.headers["x-starfall-client"];
  if (typeof clientHeader === "string" && /^web\/0\./.test(clientHeader)) {
    gameError(
      res,
      json,
      426,
      "CLIENT_UPGRADE_REQUIRED",
      "当前客户端版本过旧，请刷新页面。",
      { minimumVersion: "1.0.0" },
    );
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/game/v1/build") {
    const ip = getClientIp(req);
    if (windowLimited(`build-public:${ip}`, 60, 60_000)) {
      gameError(res, json, 429, "RATE_LIMITED", "读取建造进度过于频繁");
      return;
    }
    try {
      json(res, 200, {
        ok: true,
        data: store.getBuildState(session?.userId ?? null),
      });
    } catch (error) {
      storeFailure(res, json, error);
    }
    return;
  }

  const anonymousLeaderboard =
    !session &&
    req.method === "GET" &&
    url.pathname === "/api/game/v1/leaderboard";
  if (!session && !anonymousLeaderboard) {
    gameError(res, json, 401, "UNAUTHORIZED", "请先登录游局账号");
    return;
  }

  if (
    req.method === "POST" &&
    typeof isAllowedOrigin === "function" &&
    !isAllowedOrigin(req)
  ) {
    gameError(res, json, 403, "FORBIDDEN", "来源无效");
    return;
  }

  const userId = session?.userId ?? null;

  if (
    req.method === "POST" &&
    (url.pathname === "/api/game/v1/build/contribute" ||
      url.pathname === "/api/game/v1/build/claim")
  ) {
    let body;
    try {
      body = JSON.parse(await readBody(req, MAX_ACTION_BODY));
    } catch (error) {
      if (error?.code === "BODY_TOO_LARGE") {
        gameError(res, json, 413, "BODY_TOO_LARGE", "请求内容过大");
        return;
      }
      gameError(res, json, 400, "INVALID_JSON", "请求格式无效");
      return;
    }
    const operationId = body?.operationId;
    if (
      typeof operationId !== "string" ||
      !/^[A-Za-z0-9_-]{8,80}$/.test(operationId)
    ) {
      gameError(res, json, 400, "INVALID_OPERATION_ID", "操作 ID 无效");
      return;
    }
    const isContribute = url.pathname.endsWith("/contribute");
    const limitKey = isContribute
      ? `build-contribute:${userId}`
      : `build-claim:${userId}`;
    if (windowLimited(limitKey, isContribute ? 30 : 20, 60_000)) {
      gameError(res, json, 429, "RATE_LIMITED", "建造操作过于频繁");
      return;
    }
    try {
      if (isContribute) {
        const points = Number(body.points);
        if (!Number.isInteger(points) || points < 1 || points > 5) {
          gameError(res, json, 400, "INVALID_POINTS", "捐献点数无效");
          return;
        }
        const result = store.contributeToBuild({
          userId,
          operationId,
          points,
          requestHash: sha256(
            JSON.stringify({ type: "build.contribute", points }),
          ),
          now: store.now(),
        });
        json(res, 200, { ok: true, data: result });
        return;
      }
      const tierId = typeof body.tierId === "string" ? body.tierId : "";
      if (!tierId || tierId.length > 32) {
        gameError(res, json, 400, "INVALID_ACTION", "纪念 ID 无效");
        return;
      }
      const result = store.claimBuildReward({
        userId,
        operationId,
        tierId,
        requestHash: sha256(
          JSON.stringify({ type: "build.claim", tierId }),
        ),
        now: store.now(),
      });
      json(res, 200, { ok: true, data: result });
      return;
    } catch (error) {
      storeFailure(res, json, error);
      return;
    }
  }

  if (req.method === "GET" && url.pathname === "/api/game/v1/state") {
    if (windowLimited(`state:${userId}`, 120, 60_000)) {
      gameError(res, json, 429, "RATE_LIMITED", "读取存档过于频繁");
      return;
    }
    const player = currentPlayer(store, session, json, res);
    if (!player) return;
    json(res, 200, { ok: true, data: statePayload(player) });
    return;
  }

  if (
    req.method === "POST" &&
    (url.pathname === "/api/game/v1/session.enter" ||
      url.pathname === "/api/game/v1/action")
  ) {
    let body;
    try {
      body = JSON.parse(await readBody(req, MAX_ACTION_BODY));
    } catch (error) {
      if (error?.code === "BODY_TOO_LARGE") {
        gameError(res, json, 413, "BODY_TOO_LARGE", "请求内容过大");
        return;
      }
      gameError(res, json, 400, "INVALID_JSON", "请求格式无效");
      return;
    }

    const isSessionEnter = url.pathname.endsWith("/session.enter");
    const action = isSessionEnter
      ? { type: "session.enter" }
      : parseAction(body);
    if (!action) {
      gameError(res, json, 400, "INVALID_ACTION", "动作格式无效");
      return;
    }
    const operationId =
      isSessionEnter && !body?.operationId
        ? `session-${randomUUID()}`
        : body?.operationId;
    if (
      typeof operationId !== "string" ||
      !/^[A-Za-z0-9_-]{8,80}$/.test(operationId)
    ) {
      gameError(res, json, 400, "INVALID_OPERATION_ID", "操作 ID 无效");
      return;
    }
    const kind =
      action.type === "gacha.pull"
        ? "gacha"
        : action.type === "click.batch"
          ? "click"
          : "action";
    const limit = kind === "gacha" ? 30 : kind === "click" ? 10 : 60;
    if (windowLimited(`${kind}:${userId}`, limit, 60_000)) {
      gameError(res, json, 429, "RATE_LIMITED", "操作过于频繁");
      return;
    }

    const expectedRevision = Number.isInteger(body?.expectedRevision)
      ? body.expectedRevision
      : undefined;
    try {
      const result = store.applyGameAction({
        userId,
        operationId,
        actionType: action.type,
        requestHash: sha256(JSON.stringify({ type: action.type, payload: action })),
        action,
        weeklyProgress: store.getWeeklyProgress(weekKey(store.now())),
        expectedRevision,
      });
      if (result.replay) {
        const player = store.getPlayer(userId);
        json(res, 200, {
          ok: true,
          data: {
            replay: true,
            result: result.result?.result,
            report: result.result?.report,
            ...(player
              ? statePayload(player)
              : { revision: result.result?.revision }),
          },
        });
        return;
      }
      json(res, 200, {
        ok: true,
        data: {
          state: result.state,
          revision: result.revision,
          settledAt: result.settledAt,
          ratePerSecond: result.ratePerSecond,
          rulesVersion: RULES_VERSION,
          serverNow: Date.now(),
          result: result.result?.result,
          report: result.result?.report,
        },
      });
    } catch (error) {
      storeFailure(res, json, error);
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/game/v1/import") {
    if (windowLimited(`import:${userId}`, 5, 60 * 60 * 1000)) {
      gameError(res, json, 429, "RATE_LIMITED", "迁移过于频繁");
      return;
    }
    let body;
    try {
      body = JSON.parse(await readBody(req, MAX_IMPORT_BODY));
    } catch (error) {
      if (error?.code === "BODY_TOO_LARGE") {
        gameError(res, json, 413, "BODY_TOO_LARGE", "请求内容过大");
        return;
      }
      gameError(res, json, 400, "INVALID_JSON", "请求格式无效");
      return;
    }
    const job = store.getMigrationJob(userId);
    if (job && ["IMPORTED", "CLEANUP_PENDING", "COMPLETED"].includes(job.status)) {
      const player = store.getPlayer(userId);
      let cloudCleaned = true;
      if (job.status !== "COMPLETED") {
        cloudCleaned = cleanupLegacyCloudSave({
          cloudSaves,
          cloudSecret,
          deriveCloudKey,
          hashSyncKey,
          userId,
        });
        if (cloudCleaned) store.markCleanupPending(userId);
      }
      const after = store.getMigrationJob(userId) ?? job;
      json(res, 200, {
        ok: true,
        data: {
          ...(player ? statePayload(player) : {}),
          migrationStatus: after.status,
          cleanupRequired: after.status !== "COMPLETED",
          ...(cloudCleaned ? {} : { cloudCleanupPending: true }),
          importedRevision: after.imported_revision,
        },
      });
      return;
    }

    let source = "new";
    let save = null;
    let sourceUpdatedAt = null;

    const key = deriveCloudKey(cloudSecret, userId);
    const hash = hashSyncKey(key);
    let cloud = null;
    try {
      cloud = cloudSaves.get(hash);
    } catch (error) {
      if (error?.code === "UNINITIALIZED") {
        cloud = null;
      } else {
        gameError(
          res,
          json,
          503,
          "STORAGE_UNAVAILABLE",
          "账号云存档暂时不可用，请稍后重试",
        );
        return;
      }
    }
    if (cloud?.save) {
      const invalid = validateSave(cloud.save);
      if (invalid) {
        gameError(res, json, 400, "INVALID_SAVE", `账号云存档无效：${invalid}`);
        return;
      }
      source = "account-cloud";
      save = cloud.save;
      sourceUpdatedAt = cloud.updatedAt ?? null;
    } else if (body?.localSave !== undefined) {
      const invalid = validateSave(body.localSave);
      if (invalid) {
        gameError(res, json, 400, "INVALID_SAVE", `本地存档无效：${invalid}`);
        return;
      }
      source = "guest-local";
      save = body.localSave;
      sourceUpdatedAt = Number.isFinite(body.localSave.lastSettledAt)
        ? body.localSave.lastSettledAt
        : Number.isFinite(body.localSave.lastTickAt)
          ? body.localSave.lastTickAt
          : null;
    }

    try {
      const player = store.getPlayer(userId);
      if (!player && !save) {
        const created = store.ensurePlayer({
          userId,
          playerId: session.playerId,
          displayName: session.displayName,
        });
        json(res, 200, {
          ok: true,
          data: {
            ...statePayload(created),
            migrationStatus: "COMPLETED",
            cleanupRequired: false,
            importedRevision: created.revision,
          },
        });
        return;
      }
      if (player && !job) {
        // 已有权威档但没有迁移记录：说明是新系统初始化过，不再覆盖。
        json(res, 200, {
          ok: true,
          data: {
            ...statePayload(player),
            migrationStatus: "COMPLETED",
            cleanupRequired: false,
            importedRevision: player.revision,
          },
        });
        return;
      }
      if (!save) {
        gameError(res, json, 400, "NO_SOURCE", "没有可迁移的存档");
        return;
      }
      try {
        save = migrateSave(save, store.now());
      } catch {
        gameError(res, json, 400, "INVALID_SAVE", "存档版本不兼容");
        return;
      }
      const migratedInvalid = validateSave(save);
      if (migratedInvalid) {
        gameError(res, json, 400, "INVALID_SAVE", `迁移后的存档无效：${migratedInvalid}`);
        return;
      }

      const migrated = {
        ...save,
        explorePoints: 0,
        exploreWeek: null,
        weeklyGoal: null,
        leaderboardResetAt: store.now(),
      };
      const fingerprint = sha256(JSON.stringify(migrated));
      store.commitImport({
        userId,
        playerId: session.playerId,
        displayName: session.displayName,
        state: migrated,
        source,
        sourceFingerprint: fingerprint,
      });
      const cloudCleaned = cleanupLegacyCloudSave({
        cloudSaves,
        cloudSecret,
        deriveCloudKey,
        hashSyncKey,
        userId,
      });
      store.markCleanupPending(userId);
      const updated = store.getPlayer(userId);
      const after = store.getMigrationJob(userId);
      json(res, 200, {
        ok: true,
        data: {
          ...statePayload(updated),
          migrationStatus: after?.status ?? "IMPORTED",
          cleanupRequired: true,
          ...(cloudCleaned ? {} : { cloudCleanupPending: true }),
          importedRevision: updated.revision,
        },
      });
    } catch (error) {
      storeFailure(res, json, error);
    }
    return;
  }

  if (
    req.method === "POST" &&
    url.pathname === "/api/game/v1/import/cleanup-ack"
  ) {
    const job = store.getMigrationJob(userId);
    if (!job) {
      gameError(res, json, 404, "NOT_FOUND", "没有迁移记录");
      return;
    }
    const cloudCleaned = cleanupLegacyCloudSave({
      cloudSaves,
      cloudSecret,
      deriveCloudKey,
      hashSyncKey,
      userId,
    });
    if (!cloudCleaned) {
      if (job.status === "IMPORTED") store.markCleanupPending(userId);
      const pending = store.getMigrationJob(userId) ?? job;
      json(res, 200, {
        ok: true,
        data: {
          migrationStatus: pending.status,
          cleanupRequired: true,
          cloudCleanupPending: true,
        },
      });
      return;
    }
    const done = store.ackCleanup(userId);
    json(res, 200, {
      ok: true,
      data: {
        migrationStatus: done?.status ?? job.status,
        cleanupRequired: (done?.status ?? job.status) !== "COMPLETED",
      },
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/game/v1/leaderboard") {
    const clientIp =
      typeof getClientIp === "function" ? getClientIp(req) : "unknown";
    const limiterKey = session
      ? `leaderboard:user:${session.userId}`
      : `leaderboard:ip:${clientIp}`;
    const limit = session ? LEADERBOARD_USER_LIMIT : LEADERBOARD_PUBLIC_LIMIT;
    if (windowLimited(limiterKey, limit, LEADERBOARD_WINDOW_MS)) {
      res.setHeader("Retry-After", "300");
      gameError(res, json, 429, "RATE_LIMITED", "读取排行榜过于频繁", {
        retryAfterSeconds: 300,
      });
      return;
    }

    const weekParam = url.searchParams.get("week");
    let week = weekKey(store.now());
    if (weekParam !== null) {
      if (!isValidWeekKey(weekParam)) {
        gameError(res, json, 400, "INVALID_WEEK", "周标识无效");
        return;
      }
      week = weekParam;
    }

    json(res, 200, {
      ok: true,
      data: leaderboardPayload(store, session, week),
    });
    return;
  }

  gameError(res, json, 404, "NOT_FOUND", "接口不存在");
}
