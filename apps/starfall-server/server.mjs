#!/usr/bin/env node
/**
 * 《星渡公会》多人探索排行榜服务
 *
 * 独立轻量服务：Node 原生 HTTP + JSON 文件存储。
 * 运行：node server.mjs
 * 环境变量：PORT（默认 8787）、STARFALL_DATA_DIR（默认 ./data）
 */

import { createServer } from "node:http";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getClientIp } from "./client-ip.mjs";
import {
  CloudSaveStore,
  CloudStoreError,
  MAX_SAVE_BYTES,
  hashSyncKey,
  isSyncKey,
  validateSave,
} from "./cloud-save.mjs";
import { GameStore } from "./game-store.mjs";
import { handleGameApi } from "./game-api.mjs";
import {
  AuthStore,
  OAUTH_COOKIE,
  OAUTH_TTL_MS,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  buildAuthorizeUrl,
  createOAuthState,
  deriveCloudKey,
  exchangeAuthorizationCode,
  parseCookies,
  readOAuthState,
  resolveAuthConfig,
  resolveAuthSecret,
  resolveCloudSecret,
  safeCompare,
  serializeCookie,
} from "./auth.mjs";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(ROOT, "data");
const DATA_FILE = join(DATA_DIR, "leaderboard.json");
const cloudSaves = new CloudSaveStore();
const gameStore = new GameStore({ file: join(DATA_DIR, "starfall.db") });
const AUTH_CONFIG = resolveAuthConfig();
const AUTH_SECRET = resolveAuthSecret(process.env, DATA_DIR);
const CLOUD_SECRET = resolveCloudSecret(process.env, DATA_DIR);
const authStore = new AuthStore({ dataDir: DATA_DIR, secret: AUTH_SECRET });
const WEEK_TARGET = 20_000;
const DAILY_LIMIT = 720;
const DAILY_SUBMITS = 6;
const MAX_SCORE = 150;
const RATE_LIMIT = Number(process.env.STARFALL_RATE_LIMIT ?? 30);
const RATE_WINDOW_MS = 60_000;
// 同步码云存档已下线；默认拒绝写接口。仅本地旧接口测试显式开启。
const LEGACY_CLOUD_WRITE = process.env.STARFALL_LEGACY_CLOUD_WRITE === "1";

function defaultData() {
  return { players: {}, weeks: {} };
}

function load() {
  try {
    if (!existsSync(DATA_FILE)) return defaultData();
    return JSON.parse(readFileSync(DATA_FILE, "utf8"));
  } catch {
    return defaultData();
  }
}

function save(data) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, DATA_FILE);
}

function weekKey(date = new Date()) {
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function json(res, status, body, extraHeaders = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Content-Length": Buffer.byteLength(text),
    ...extraHeaders,
  });
  res.end(text);
}

function redirect(res, location, cookies = []) {
  const headers = {
    Location: location,
    "Cache-Control": "no-store",
    "Content-Length": "0",
  };
  if (cookies.length > 0) headers["Set-Cookie"] = cookies;
  res.writeHead(302, headers);
  res.end();
}

function authError(res, status, code, message, extraHeaders = {}) {
  json(res, status, { ok: false, error: { code, message } }, extraHeaders);
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        const error = new Error("body too large");
        error.code = "BODY_TOO_LARGE";
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

function cleanName(value) {
  if (typeof value !== "string") return null;
  const name = value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  return name.length >= 2 ? name : null;
}

function safePlayerId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9-]{8,64}$/.test(value);
}

const rate = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const entry = rate.get(ip) ?? { count: 0, resetAt: now + RATE_WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_WINDOW_MS;
  }
  entry.count += 1;
  rate.set(ip, entry);
  return entry.count > RATE_LIMIT;
}



const registerWindows = new Map();
const cloudWindows = new Map();

function windowLimited(map, key, limit, windowMs) {
  const now = Date.now();
  const entry = map.get(key) ?? { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  map.set(key, entry);
  return entry.count > limit;
}

const authWindows = new Map();

function sessionCookieOptions(maxAgeSeconds = SESSION_TTL_MS / 1000) {
  return {
    maxAge: maxAgeSeconds,
    secure: AUTH_CONFIG.secureCookies,
    path: "/",
  };
}

function oauthCookieOptions(maxAgeSeconds = OAUTH_TTL_MS / 1000) {
  return {
    maxAge: maxAgeSeconds,
    secure: AUTH_CONFIG.secureCookies,
    path: "/api/auth/youju",
  };
}

function currentSession(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  return authStore.getSession(token);
}

function isAllowedOrigin(req) {
  const origin = req.headers.origin;
  // 同源 fetch 通常带 Origin；少数客户端/隐私模式可能不带。
  // Cookie 仍受 SameSite=Lax 保护，跨站 POST 不会携带，因此缺失时放行。
  if (typeof origin !== "string" || !origin) return true;
  return AUTH_CONFIG.allowedOrigins.includes(origin);
}

function sessionSetCookie(token) {
  return serializeCookie(
    SESSION_COOKIE,
    token,
    sessionCookieOptions(),
  );
}

function clearSessionCookie() {
  return serializeCookie(SESSION_COOKIE, "", {
    ...sessionCookieOptions(0),
  });
}

async function handleAuthApi(req, res, url) {
  const ip = getClientIp(req);
  const path = url.pathname;

  if (path === "/api/auth/youju/start" && req.method === "GET") {
    if (!AUTH_CONFIG.clientSecret) {
      authError(res, 503, "AUTH_NOT_CONFIGURED", "账号登录尚未配置");
      return;
    }
    if (windowLimited(authWindows, `start:${ip}`, 20, 60_000)) {
      authError(res, 429, "RATE_LIMITED", "登录请求过于频繁，请稍后重试");
      return;
    }
    const oauth = createOAuthState(AUTH_SECRET, {
      redirectUri: AUTH_CONFIG.redirectUri,
    });
    const authorizeUrl = buildAuthorizeUrl({
      youjuBaseUrl: AUTH_CONFIG.youjuBaseUrl,
      redirectUri: AUTH_CONFIG.redirectUri,
      state: oauth.state,
      codeChallenge: oauth.challenge,
    });
    redirect(res, authorizeUrl, [
      serializeCookie(OAUTH_COOKIE, oauth.cookie, oauthCookieOptions()),
    ]);
    return;
  }

  if (path === "/api/auth/youju/callback" && req.method === "GET") {
    const clearOauth = serializeCookie(OAUTH_COOKIE, "", oauthCookieOptions(0));
    if (windowLimited(authWindows, `callback:${ip}`, 20, 60_000)) {
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=error&reason=rate`, [
        clearOauth,
      ]);
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const oauth = readOAuthState(AUTH_SECRET, cookies[OAUTH_COOKIE]);
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    if (
      !oauth ||
      !code ||
      !state ||
      !safeCompare(state, oauth.state) ||
      oauth.redirectUri !== AUTH_CONFIG.redirectUri
    ) {
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=error&reason=state`, [
        clearOauth,
      ]);
      return;
    }
    if (!AUTH_CONFIG.clientSecret) {
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=error&reason=config`, [
        clearOauth,
      ]);
      return;
    }

    const exchanged = await exchangeAuthorizationCode({
      youjuBaseUrl: AUTH_CONFIG.youjuBaseUrl,
      clientSecret: AUTH_CONFIG.clientSecret,
      code,
      redirectUri: AUTH_CONFIG.redirectUri,
      codeVerifier: oauth.verifier,
    });
    if (!exchanged) {
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=error&reason=exchange`, [
        clearOauth,
      ]);
      return;
    }

    try {
      authStore.upsertAccount({
        userId: exchanged.userId,
        displayName: exchanged.displayName,
      });
      const session = authStore.createSession(exchanged.userId);
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=linked`, [
        clearOauth,
        sessionSetCookie(session.token),
      ]);
      console.log("starfall auth: account linked");
    } catch (error) {
      console.error("starfall auth: link failed", error?.message ?? error);
      redirect(res, `${AUTH_CONFIG.appOrigin}/?account=error&reason=link`, [
        clearOauth,
      ]);
    }
    return;
  }

  if (path === "/api/auth/me" && req.method === "GET") {
    const session = currentSession(req);
    const configured = Boolean(AUTH_CONFIG.clientSecret);
    json(res, 200, {
      ok: true,
      data: session
        ? {
            loggedIn: true,
            configured,
            playerId: session.playerId,
            displayName: session.displayName,
            expiresAt: session.expiresAt,
          }
        : { loggedIn: false, configured },
    });
    return;
  }

  if (path === "/api/auth/logout" && req.method === "POST") {
    if (!isAllowedOrigin(req)) {
      authError(res, 403, "FORBIDDEN", "来源无效");
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE];
    if (token) authStore.deleteSession(token);
    json(
      res,
      200,
      { ok: true, data: { loggedOut: true } },
      { "Set-Cookie": clearSessionCookie() },
    );
    return;
  }

  authError(res, 404, "NOT_FOUND", "not found");
}

function cloudAuth(req) {
  const header = req.headers.authorization;
  if (typeof header !== "string") return null;
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(header);
  if (!match) return null;
  const key = match[1];
  return isSyncKey(key) ? { key, hash: hashSyncKey(key) } : null;
}

function resolveCloudAuth(req) {
  const bearer = cloudAuth(req);
  if (bearer) return bearer;
  const session = currentSession(req);
  if (!session) return null;
  const key = deriveCloudKey(CLOUD_SECRET, session.userId);
  const hash = hashSyncKey(key);
  // 账号云存档首次访问时自动建空存档，复用现有版本/校验/历史逻辑。
  cloudSaves.ensure(hash);
  return { key, hash, account: session };
}

function cloudMutationAllowed(req, auth) {
  if (!auth?.account) return true;
  return isAllowedOrigin(req);
}

function cloudError(res, status, code, message, extra = {}) {
  json(res, status, { ok: false, error: { code, message, ...extra } });
}

function cloudRate(hash, kind, limit, windowMs) {
  return windowLimited(cloudWindows, `${hash}:${kind}`, limit, windowMs);
}

function cloudStoreFailure(res, error) {
  if (error instanceof CloudStoreError) {
    if (error.code === "STORAGE_FULL") {
      cloudError(res, 503, "STORAGE_FULL", "云存档存储已满");
      return;
    }
    if (error.code === "UNINITIALIZED") {
      cloudError(
        res,
        503,
        "STORAGE_UNAVAILABLE",
        "云存档存储尚未初始化，请联系维护者",
      );
      return;
    }
    if (error.code === "CORRUPT" || error.code === "IO") {
      console.error(`starfall cloud save: ${error.code}`);
      cloudError(
        res,
        503,
        "STORAGE_UNAVAILABLE",
        "云存档存储暂时不可用，请稍后重试",
      );
      return;
    }
  }
  console.error("starfall cloud save: unexpected error", error);
  cloudError(res, 500, "INTERNAL_ERROR", "云存档服务暂时不可用");
}

function rankPlayers(players, scoreKey) {
  return Object.entries(players)
    .map(([id, player]) => ({
      id,
      name: player.name,
      score: player[scoreKey] ?? 0,
      total: player.total ?? 0,
    }))
    .filter((player) => player.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

function leaderboard(week, playerId) {
  const data = load();
  const weekly = rankPlayers(data.players, "weekScore");
  const overall = rankPlayers(data.players, "total");
  const me = playerId && data.players[playerId] ? data.players[playerId] : null;
  const weekEntry = data.weeks[week] ?? { progress: 0 };
  return {
    week,
    target: WEEK_TARGET,
    progress: weekEntry.progress ?? 0,
    weekly: weekly.slice(0, 50).map((player, index) => ({
      rank: index + 1,
      name: player.name,
      score: player.score,
    })),
    overall: overall.slice(0, 50).map((player, index) => ({
      rank: index + 1,
      name: player.name,
      score: player.score,
    })),
    me: me
      ? {
          name: me.name,
          weekScore: me.weekScore ?? 0,
          total: me.total ?? 0,
          weeklyRank:
            weekly.findIndex((player) => player.id === playerId) + 1 || null,
          overallRank:
            overall.findIndex((player) => player.id === playerId) + 1 || null,
        }
      : null,
  };
}

function submit(week, body) {
  if (!safePlayerId(body.playerId)) {
    return { error: "playerId 无效" };
  }
  const name = cleanName(body.name);
  if (!name) return { error: "昵称需要 2-16 个字符" };
  const score = Number(body.score);
  if (!Number.isInteger(score) || score < 1 || score > MAX_SCORE) {
    return { error: "探索积分无效" };
  }
  if (week !== weekKey()) {
    return { error: "只能提交本周探索积分" };
  }

  const data = load();
  const player = data.players[body.playerId] ?? {
    name,
    total: 0,
    week,
    weekScore: 0,
    daily: dayKey(),
    dailyScore: 0,
    dailySubmits: 0,
    updatedAt: Date.now(),
  };
  if (player.daily !== dayKey()) {
    player.daily = dayKey();
    player.dailyScore = 0;
    player.dailySubmits = 0;
  }
  if (player.week !== week) {
    player.week = week;
    player.weekScore = 0;
  }
  if (
    player.dailyScore + score > DAILY_LIMIT ||
    player.dailySubmits >= DAILY_SUBMITS
  ) {
    return { error: "今日探索积分已达上限" };
  }
  player.name = name;
  player.week = week;
  player.weekScore = (player.weekScore ?? 0) + score;
  player.total = (player.total ?? 0) + score;
  player.dailyScore += score;
  player.dailySubmits += 1;
  player.updatedAt = Date.now();
  data.players[body.playerId] = player;
  data.weeks[week] = data.weeks[week] ?? { progress: 0 };
  data.weeks[week].progress = (data.weeks[week].progress ?? 0) + score;
  save(data);
  return { ok: true, score, weekScore: player.weekScore, total: player.total };
}

async function handleCloudApi(req, res, url) {
  try {
    if (req.method === "POST" && url.pathname === "/api/cloud/v1/register") {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      if (
        windowLimited(registerWindows, getClientIp(req), 10, 60 * 60 * 1000)
      ) {
        cloudError(res, 429, "RATE_LIMITED", "创建同步码过于频繁");
        return;
      }
      const created = cloudSaves.register();
      json(res, 200, { ok: true, data: created });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/cloud/v1/save") {
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (cloudRate(auth.hash, "download", 60, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "读取云存档过于频繁");
        return;
      }
      const account = cloudSaves.get(auth.hash);
      if (!account) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      json(res, 200, { ok: true, data: account });
      return;
    }

    if (req.method === "PUT" && url.pathname === "/api/cloud/v1/save") {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (cloudRate(auth.hash, "upload", 10, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "上传云存档过于频繁");
        return;
      }
      const body = JSON.parse(
        await readBody(req, MAX_SAVE_BYTES + 16 * 1024),
      );
      const expectedRevision = Number(body.expectedRevision);
      if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
        cloudError(res, 400, "INVALID_REVISION", "版本号无效");
        return;
      }
      const invalid = validateSave(body.save);
      if (invalid) {
        cloudError(res, 400, "INVALID_SAVE", invalid);
        return;
      }
      const result = cloudSaves.put(auth.hash, expectedRevision, body.save);
      if (result.error === "UNAUTHORIZED") {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (result.error === "REVISION_CONFLICT") {
        cloudError(res, 409, "REVISION_CONFLICT", "云存档版本冲突", {
          currentRevision: result.currentRevision,
          current: result.current,
        });
        return;
      }
      if (result.error === "INVALID_SAVE") {
        cloudError(res, 400, "INVALID_SAVE", result.message);
        return;
      }
      json(res, 200, { ok: true, data: result });
      return;
    }

    if (req.method === "DELETE" && url.pathname === "/api/cloud/v1/save") {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (cloudRate(auth.hash, "delete", 3, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "删除云存档过于频繁");
        return;
      }
      const result = cloudSaves.remove(auth.hash);
      json(res, 200, { ok: true, data: result });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/cloud/v1/history") {
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (cloudRate(auth.hash, "history", 30, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "读取历史版本过于频繁");
        return;
      }
      const history = cloudSaves.history(auth.hash);
      if (!history) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      json(res, 200, { ok: true, data: history });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/cloud/v1/restore") {
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (cloudRate(auth.hash, "restore", 20, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "恢复云存档过于频繁");
        return;
      }
      const body = JSON.parse(await readBody(req, 16 * 1024));
      const sourceRevision = Number(body.sourceRevision);
      const expectedRevision = Number(body.expectedRevision);
      if (
        !Number.isInteger(sourceRevision) ||
        sourceRevision < 0 ||
        !Number.isInteger(expectedRevision) ||
        expectedRevision < 0
      ) {
        cloudError(res, 400, "INVALID_REVISION", "版本号无效");
        return;
      }
      const result = cloudSaves.restore(
        auth.hash,
        sourceRevision,
        expectedRevision,
      );
      if (result.error === "UNAUTHORIZED") {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (result.error === "REVISION_CONFLICT") {
        cloudError(res, 409, "REVISION_CONFLICT", "云存档版本冲突", {
          currentRevision: result.currentRevision,
        });
        return;
      }
      if (result.error === "HISTORY_NOT_FOUND") {
        cloudError(res, 404, "HISTORY_NOT_FOUND", "历史版本不存在");
        return;
      }
      json(res, 200, { ok: true, data: result });
      return;
    }

    if (
      req.method === "POST" &&
      url.pathname === "/api/cloud/v1/rotate/prepare"
    ) {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (auth.account) {
        cloudError(res, 400, "ACCOUNT_MODE", "账号云存档不支持更换同步码");
        return;
      }
      if (cloudRate(auth.hash, "rotate", 5, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "更换同步码过于频繁");
        return;
      }
      const result = cloudSaves.prepareRotation(auth.hash);
      if (result.error) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      json(res, 200, { ok: true, data: result });
      return;
    }

    if (
      req.method === "POST" &&
      url.pathname === "/api/cloud/v1/rotate/confirm"
    ) {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (auth.account) {
        cloudError(res, 400, "ACCOUNT_MODE", "账号云存档不支持更换同步码");
        return;
      }
      if (cloudRate(auth.hash, "rotate-confirm", 10, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "确认更换同步码过于频繁");
        return;
      }
      const body = JSON.parse(await readBody(req, 8 * 1024));
      if (!isSyncKey(body.syncKey)) {
        cloudError(res, 400, "INVALID_TOKEN", "新同步码格式无效");
        return;
      }
      const result = cloudSaves.confirmRotation(auth.hash, body.syncKey);
      if (result.error === "UNAUTHORIZED") {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (result.error === "ROTATION_EXPIRED") {
        cloudError(res, 410, "ROTATION_EXPIRED", "新同步码已过期，请重新更换");
        return;
      }
      if (result.error === "ROTATION_MISMATCH") {
        cloudError(res, 409, "ROTATION_MISMATCH", "新同步码与待确认记录不匹配");
        return;
      }
      if (result.error === "INVALID_TOKEN") {
        cloudError(res, 400, "INVALID_TOKEN", "新同步码格式无效");
        return;
      }
      json(res, 200, { ok: true, data: result });
      return;
    }

    // 兼容旧前端：立即换码。新前端使用 prepare + confirm 两阶段流程。
    if (req.method === "POST" && url.pathname === "/api/cloud/v1/rotate") {
      if (!LEGACY_CLOUD_WRITE) {
        cloudError(res, 410, "CLOUD_SAVE_DISABLED", "同步码云存档已停用");
        return;
      }
      const auth = resolveCloudAuth(req);
      if (!auth) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      if (!cloudMutationAllowed(req, auth)) {
        cloudError(res, 403, "FORBIDDEN", "来源无效");
        return;
      }
      if (auth.account) {
        cloudError(res, 400, "ACCOUNT_MODE", "账号云存档不支持更换同步码");
        return;
      }
      if (cloudRate(auth.hash, "rotate", 5, 60 * 60 * 1000)) {
        cloudError(res, 429, "RATE_LIMITED", "更换同步码过于频繁");
        return;
      }
      const prepared = cloudSaves.prepareRotation(auth.hash);
      if (prepared.error) {
        cloudError(res, 401, "UNAUTHORIZED", "同步码无效");
        return;
      }
      const confirmed = cloudSaves.confirmRotation(
        auth.hash,
        prepared.syncKey,
      );
      if (confirmed.error) {
        cloudStoreFailure(res, new CloudStoreError("IO", "legacy rotate"));
        return;
      }
      json(res, 200, { ok: true, data: { syncKey: prepared.syncKey } });
      return;
    }

    cloudError(res, 404, "NOT_FOUND", "云存档接口不存在");
  } catch (error) {
    if (error?.code === "BODY_TOO_LARGE") {
      cloudError(res, 413, "SAVE_TOO_LARGE", "请求内容过大");
      return;
    }
    if (error instanceof SyntaxError) {
      cloudError(res, 400, "INVALID_JSON", "请求格式无效");
      return;
    }
    cloudStoreFailure(res, error);
  }
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }
  if (rateLimited(getClientIp(req))) {
    json(res, 429, { ok: false, error: "请求过于频繁" });
    return;
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  if (req.method === "GET" && url.pathname === "/api/health") {
    json(res, 200, { ok: true, service: "starfall-leaderboard" });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/leaderboard") {
    const week = url.searchParams.get("week") ?? weekKey();
    const session = currentSession(req);
    const playerId =
      session?.playerId ?? url.searchParams.get("playerId") ?? "";
    json(res, 200, { ok: true, data: leaderboard(week, playerId) });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/leaderboard/submit") {
    try {
      const body = JSON.parse(await readBody(req));
      const week = body.week ?? weekKey();
      const session = currentSession(req);
      if (session) {
        if (!isAllowedOrigin(req)) {
          json(res, 403, { ok: false, error: "来源无效" });
          return;
        }
        body.playerId = session.playerId;
      }
      const result = submit(week, body);
      if (result.error) {
        json(res, 400, { ok: false, error: result.error });
        return;
      }
      json(res, 200, { ok: true, data: result });
    } catch {
      json(res, 400, { ok: false, error: "请求格式无效" });
    }
    return;
  }

  if (url.pathname.startsWith("/api/auth/")) {
    await handleAuthApi(req, res, url);
    return;
  }

  if (url.pathname.startsWith("/api/cloud/")) {
    await handleCloudApi(req, res, url);
    return;
  }

  if (url.pathname.startsWith("/api/game/")) {
    await handleGameApi(req, res, url, {
      store: gameStore,
      session: currentSession(req),
      json,
      readBody,
      cloudSaves,
      cloudSecret: CLOUD_SECRET,
      deriveCloudKey,
      hashSyncKey,
      validateSave,
      isAllowedOrigin,
    });
    return;
  }

  json(res, 404, { ok: false, error: "not found" });
});

server.listen(PORT, () => {
  console.log(`starfall leaderboard listening on http://127.0.0.1:${PORT}`);
  console.log(`data: ${DATA_FILE}`);
  console.log(`week: ${weekKey()}, target: ${WEEK_TARGET}`);
});
