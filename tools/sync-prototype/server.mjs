// 《同步》独立浏览器原型：不接入 src/**，不注册正式游戏。
// 运行：node tools/sync-prototype/server.mjs（默认 3220）

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PORT = Number(process.env.PORT ?? 3220);
const SIZE = 5;
const ROUNDS = 5;
const START_CELLS = ["A1", "E1", "A5", "E5"];

const rooms = new Map();

function key(row, col) {
  return String.fromCharCode(65 + col) + (row + 1);
}

function parse(cell) {
  return [Number(cell.slice(1)) - 1, cell.charCodeAt(0) - 65];
}

function inBounds(row, col) {
  return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
}

function move(cell, dir) {
  const delta = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[dir];
  if (!delta) return cell;
  const [row, col] = parse(cell);
  const nr = row + delta[0];
  const nc = col + delta[1];
  return inBounds(nr, nc) ? key(nr, nc) : cell;
}

function allCells() {
  const cells = [];
  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) cells.push(key(row, col));
  }
  return cells;
}

function randomResources(count) {
  const pool = allCells().sort(() => Math.random() - 0.5);
  return pool.slice(0, count).map((cell) => ({ cell, value: 1 + Math.floor(Math.random() * 3) }));
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? randomCode() : code;
}

function makeGoal() {
  const pool = [
    { id: "score6", text: "最终资源分 ≥ 6" },
    { id: "interfere2", text: "成功干扰 2 次" },
    { id: "center", text: "在中心格 C3 完成 1 次收集" },
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}

function createRoom() {
  const code = randomCode();
  rooms.set(code, {
    code,
    phase: "lobby",
    round: 1,
    players: [],
    positions: {},
    resources: [],
    pending: {},
    scores: {},
    interferenceHits: {},
    collectCounts: {},
    goals: {},
    log: [],
    outcome: null,
  });
  return rooms.get(code);
}

function publicState(room, seat) {
  const player = room.players.find((item) => item.seat === seat);
  if (!player) return null;
  return {
    code: room.code,
    phase: room.phase,
    round: room.round,
    totalRounds: ROUNDS,
    seat,
    players: room.players.map((item) => ({ seat: item.seat, name: item.name, position: room.positions[item.seat] })),
    you: room.positions[seat],
    resources: room.resources,
    scores: room.players.map((item) => ({ seat: item.seat, score: room.scores[item.seat] ?? 0 })),
    goal: room.goals[seat] ?? null,
    submitted: Boolean(room.pending[seat]),
    waitingFor: room.pending[seat] ? "等待其他玩家提交" : null,
    log: room.log.slice(-14),
    outcome: room.outcome,
  };
}

function finish(room) {
  const ranking = room.players
    .map((item) => {
      const goal = room.goals[item.seat];
      const done =
        goal.id === "score6"
          ? (room.scores[item.seat] ?? 0) >= 6
          : goal.id === "interfere2"
            ? (room.interferenceHits[item.seat] ?? 0) >= 2
            : (room.collectCounts[item.seat]?.center ?? 0) >= 1;
      const total = (room.scores[item.seat] ?? 0) + (done ? 3 : 0);
      return { seat: item.seat, name: item.name, score: room.scores[item.seat] ?? 0, goalDone: done, total };
    })
    .sort((a, b) => b.total - a.total || b.score - a.score);
  const top = ranking[0]?.total ?? 0;
  const winners = ranking.filter((item) => item.total === top).map((item) => item.seat);
  room.phase = "finished";
  room.outcome = { ranking, winners, reason: "5 轮结束，总分最高者获胜" };
  room.log.push("对局结束");
}

function resolve(room) {
  const seats = room.players.map((item) => item.seat);
  if (!seats.every((seat) => room.pending[seat])) return;

  const actions = Object.fromEntries(seats.map((seat) => [seat, room.pending[seat]]));
  const before = Object.fromEntries(seats.map((seat) => [seat, room.positions[seat]]));
  const after = Object.fromEntries(seats.map((seat) => [seat, room.positions[seat]]));

  for (const seat of seats) {
    let moves = 0;
    for (const action of actions[seat]) {
      if (action.type === "move" && moves < 2) {
        after[seat] = move(after[seat], action.dir);
        moves += 1;
      }
    }
  }

  const groups = new Map();
  for (const seat of seats) {
    const list = groups.get(after[seat]) ?? [];
    list.push(seat);
    groups.set(after[seat], list);
  }
  const collided = new Set();
  for (const list of groups.values()) {
    if (list.length > 1) for (const seat of list) collided.add(seat);
  }
  for (const seat of collided) after[seat] = before[seat];

  const shields = new Set(seats.filter((seat) => actions[seat].some((a) => a.type === "shield")));
  const blocked = new Set();
  for (const seat of seats) {
    for (const action of actions[seat]) {
      if (action.type !== "interfere") continue;
      const target = action.target;
      if (!seats.includes(target) || target === seat) continue;
      if (shields.has(target)) continue;
      blocked.add(target);
      room.interferenceHits[seat] = (room.interferenceHits[seat] ?? 0) + 1;
    }
  }

  const collected = new Set();
  for (const seat of seats) {
    const wantsCollect = actions[seat].some((a) => a.type === "collect");
    if (!wantsCollect || collided.has(seat) || blocked.has(seat)) continue;
    const resource = room.resources.find((item) => item.cell === after[seat] && !collected.has(item.cell));
    if (!resource) continue;
    collected.add(resource.cell);
    room.scores[seat] = (room.scores[seat] ?? 0) + resource.value;
    if (resource.cell === "C3") {
      room.collectCounts[seat] = room.collectCounts[seat] ?? {};
      room.collectCounts[seat].center = (room.collectCounts[seat].center ?? 0) + 1;
    }
    room.log.push(`座位 ${seat + 1} 在 ${resource.cell} 收集 ${resource.value} 分`);
  }

  for (const seat of seats) {
    if (collided.has(seat)) room.log.push(`座位 ${seat + 1} 发生碰撞，回到原位`);
    if (blocked.has(seat)) room.log.push(`座位 ${seat + 1} 被干扰，收集失效`);
  }

  room.positions = after;
  room.resources = room.resources.filter((item) => !collected.has(item.cell));
  room.pending = {};
  room.round += 1;
  if (room.round > ROUNDS) {
    finish(room);
    return;
  }
  room.resources = randomResources(6);
  room.log.push(`第 ${room.round} 轮开始，资源刷新`);
}

async function bodyOf(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function json(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(payload));
}

const here = dirname(fileURLToPath(import.meta.url));

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  try {
    if (request.method === "GET" && url.pathname === "/") {
      const html = await readFile(join(here, "index.html"), "utf8");
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/create") {
      const body = await bodyOf(request);
      const room = createRoom();
      const id = crypto.randomUUID();
      room.players.push({ id, seat: 0, name: body.name || "玩家 1" });
      room.positions[0] = START_CELLS[0];
      room.scores[0] = 0;
      room.goals[0] = makeGoal();
      json(response, 200, { ok: true, code: room.code, id, seat: 0 });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/join") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      if (room.players.length >= 4) return json(response, 409, { ok: false, error: "房间已满" });
      const seat = room.players.length;
      const id = crypto.randomUUID();
      room.players.push({ id, seat, name: body.name || `玩家 ${seat + 1}` });
      room.positions[seat] = START_CELLS[seat];
      room.scores[seat] = 0;
      room.goals[seat] = makeGoal();
      json(response, 200, { ok: true, code: room.code, id, seat });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/start") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      if (room.phase !== "lobby") return json(response, 400, { ok: false, error: "已经开始" });
      if (room.players.length < 3) return json(response, 400, { ok: false, error: "至少 3 人" });
      if (room.players[0].id !== body.id) return json(response, 403, { ok: false, error: "只有房主能开始" });
      room.phase = "playing";
      room.resources = randomResources(6);
      room.log.push("对局开始：每轮 3 个行动，5 轮");
      json(response, 200, { ok: true });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/state") {
      const code = url.searchParams.get("code");
      const id = url.searchParams.get("id");
      const room = rooms.get(code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      const player = room.players.find((item) => item.id === id);
      if (!player) return json(response, 403, { ok: false, error: "不是该房间玩家" });
      const state = publicState(room, player.seat);
      return json(response, 200, { ok: true, state });
    }

    if (request.method === "POST" && url.pathname === "/api/action") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      const player = room.players.find((item) => item.id === body.id);
      if (!player) return json(response, 403, { ok: false, error: "不是该房间玩家" });
      if (room.phase !== "playing") return json(response, 400, { ok: false, error: "对局不在进行中" });
      if (room.pending[player.seat]) return json(response, 409, { ok: false, error: "本轮已提交" });
      const actions = Array.isArray(body.actions) ? body.actions.slice(0, 3) : [];
      room.pending[player.seat] = actions;
      resolve(room);
      const state = publicState(room, player.seat);
      return json(response, 200, { ok: true, state });
    }

    json(response, 404, { ok: false, error: "not found" });
  } catch (error) {
    json(response, 500, { ok: false, error: error instanceof Error ? error.message : "server error" });
  }
});

server.listen(PORT, () => {
  console.log(`sync prototype on http://localhost:${PORT}`);
});
