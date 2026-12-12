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

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(ROOT, "data");
const DATA_FILE = join(DATA_DIR, "leaderboard.json");
const WEEK_TARGET = 20_000;
const DAILY_LIMIT = 720;
const DAILY_SUBMITS = 6;
const MAX_SCORE = 150;
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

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

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 4096) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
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

function getIp(req) {
  return (
    req.headers["cf-connecting-ip"] ??
    req.headers["x-real-ip"] ??
    req.socket.remoteAddress ??
    "unknown"
  );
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

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }
  if (rateLimited(getIp(req))) {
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
    const playerId = url.searchParams.get("playerId") ?? "";
    json(res, 200, { ok: true, data: leaderboard(week, playerId) });
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/leaderboard/submit") {
    try {
      const body = JSON.parse(await readBody(req));
      const week = body.week ?? weekKey();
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
  json(res, 404, { ok: false, error: "not found" });
});

server.listen(PORT, () => {
  console.log(`starfall leaderboard listening on http://127.0.0.1:${PORT}`);
  console.log(`data: ${DATA_FILE}`);
  console.log(`week: ${weekKey()}, target: ${WEEK_TARGET}`);
});
