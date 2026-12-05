// 《猫鼠》独立浏览器原型：不接入 src/**，不注册正式游戏。
// 目的：验证同时行动、痕迹、搜查、秘密出口是否产生有意义的双人博弈。
// 运行：node tools/cat-mouse-prototype/server.mjs（默认 3210）

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PORT = Number(process.env.PORT ?? 3210);
const SIZE = 5;
const OBSTACLES = new Set(["B2", "D4"]);
const EXITS = ["E5", "A5", "E1"];
const ROUNDS = 10;
const SEARCHES = 3;
const FAKES = 2;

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

function passable(row, col) {
  return inBounds(row, col) && !OBSTACLES.has(key(row, col));
}

function move(cell, dir) {
  const delta = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[dir];
  if (!delta) return cell;
  const [row, col] = parse(cell);
  const nr = row + delta[0];
  const nc = col + delta[1];
  return passable(nr, nc) ? key(nr, nc) : cell;
}

function distance(a, b) {
  const [ar, ac] = parse(a);
  const [br, bc] = parse(b);
  return Math.abs(ar - br) + Math.abs(ac - bc);
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? randomCode() : code;
}

function createRoom() {
  const code = randomCode();
  rooms.set(code, {
    code,
    players: [],
    phase: "lobby",
    round: 1,
    mouse: { cell: "A1", exit: null, fakes: FAKES },
    cat: { cell: "C3", searches: SEARCHES },
    pending: {},
    lastTrace: null,
    lastTraceFake: false,
    log: [],
    outcome: null,
  });
  return rooms.get(code);
}

function publicState(room, role) {
  const isMouse = role === "mouse";
  return {
    code: room.code,
    phase: room.phase,
    round: room.round,
    totalRounds: ROUNDS,
    role,
    players: room.players.length,
    you: isMouse ? room.mouse.cell : room.cat.cell,
    catCell: room.cat.cell,
    mouseCell: isMouse ? room.mouse.cell : null,
    exit: isMouse ? room.mouse.exit : null,
    exits: EXITS,
    fakes: isMouse ? room.mouse.fakes : null,
    searches: isMouse ? null : room.cat.searches,
    lastTrace: isMouse ? null : room.lastTrace,
    waitingFor: room.pending[isMouse ? "mouse" : "cat"] ? "等待对方提交" : null,
    submitted: {
      mouse: Boolean(room.pending.mouse),
      cat: Boolean(room.pending.cat),
    },
    log: room.log.slice(-12),
    outcome: room.outcome,
    scores: room.outcome
      ? { mouse: room.outcome.winner === "mouse", cat: room.outcome.winner === "cat" }
      : null,
  };
}

function finish(room, winner, reason) {
  room.phase = "finished";
  room.outcome = { winner, reason };
  room.log.push(reason);
}

function resolveRound(room) {
  const mouseAction = room.pending.mouse;
  const catAction = room.pending.cat;
  if (!mouseAction || !catAction) return;

  const mouseBefore = room.mouse.cell;
  const catBefore = room.cat.cell;
  const nextMouse = move(mouseBefore, mouseAction.dir);
  const nextCat = catAction.type === "move" ? move(catBefore, catAction.dir) : catBefore;

  // 搜查判定移动前位置
  let searchResult = null;
  if (catAction.type === "search") {
    room.cat.searches -= 1;
    searchResult = distance(catAction.target, mouseBefore) <= 1 ? "hot" : "cold";
    room.log.push(`追捕者搜查 ${catAction.target}：${searchResult === "hot" ? "热" : "冷"}`);
  }

  room.lastTrace = mouseAction.trace;
  room.lastTraceFake = Boolean(mouseAction.fake);

  room.mouse.cell = nextMouse;
  room.cat.cell = nextCat;

  // 同格/交换优先
  if (nextCat === nextMouse || (nextCat === mouseBefore && nextMouse === catBefore)) {
    finish(room, "cat", "追捕者抓住了逃跑者");
    return;
  }

  if (nextMouse === room.mouse.exit) {
    finish(room, "mouse", "逃跑者抵达出口");
    return;
  }

  room.pending = {};
  room.round += 1;
  if (room.round > ROUNDS) {
    finish(room, "cat", "回合耗尽，追捕者获胜");
  }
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
      const room = createRoom();
      const id = crypto.randomUUID();
      room.players.push({ id, role: "mouse" });
      json(response, 200, { ok: true, code: room.code, id, role: "mouse" });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/join") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      if (room.players.length >= 2) return json(response, 409, { ok: false, error: "房间已满" });
      const id = crypto.randomUUID();
      room.players.push({ id, role: "cat" });
      room.phase = "playing";
      room.log.push("对局开始：逃跑者先选出口");
      json(response, 200, { ok: true, code: room.code, id, role: "cat" });
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/state") {
      const code = url.searchParams.get("code");
      const id = url.searchParams.get("id");
      const room = rooms.get(code);
      if (!room) return json(response, 404, { ok: false, error: "房间不存在" });
      const player = room.players.find((item) => item.id === id);
      if (!player) return json(response, 403, { ok: false, error: "不是该房间玩家" });
      return json(response, 200, { ok: true, state: publicState(room, player.role) });
    }

    if (request.method === "POST" && url.pathname === "/api/exit") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      const player = room?.players.find((item) => item.id === body.id);
      if (!room || !player || player.role !== "mouse") return json(response, 403, { ok: false, error: "只有逃跑者选择出口" });
      if (!EXITS.includes(body.exit)) return json(response, 400, { ok: false, error: "出口不合法" });
      room.mouse.exit = body.exit;
      room.log.push("逃跑者已秘密选择出口");
      return json(response, 200, { ok: true });
    }

    if (request.method === "POST" && url.pathname === "/api/action") {
      const body = await bodyOf(request);
      const room = rooms.get(body.code);
      const player = room?.players.find((item) => item.id === body.id);
      if (!room || !player) return json(response, 403, { ok: false, error: "不是该房间玩家" });
      if (room.phase !== "playing") return json(response, 400, { ok: false, error: "对局不在进行中" });
      if (player.role === "mouse") {
        if (!room.mouse.exit) return json(response, 400, { ok: false, error: "先选择出口" });
        if (room.pending.mouse) return json(response, 409, { ok: false, error: "本轮已提交" });
        const dir = ["up", "down", "left", "right", "stay"].includes(body.dir) ? body.dir : "stay";
        const fake = Boolean(body.fake) && room.mouse.fakes > 0;
        if (fake) room.mouse.fakes -= 1;
        const trace = fake && ["up", "down", "left", "right"].includes(body.trace) ? body.trace : dir === "stay" ? "stay" : dir;
        room.pending.mouse = { dir, trace, fake };
      } else {
        if (room.pending.cat) return json(response, 409, { ok: false, error: "本轮已提交" });
        if (body.type === "search") {
          if (room.cat.searches <= 0) return json(response, 400, { ok: false, error: "没有搜查次数" });
          if (!EXITS.concat([...OBSTACLES]).includes(body.target) && !/^[A-E][1-5]$/.test(body.target)) {
            return json(response, 400, { ok: false, error: "搜查目标不合法" });
          }
          room.pending.cat = { type: "search", target: body.target };
        } else {
          const dir = ["up", "down", "left", "right", "stay"].includes(body.dir) ? body.dir : "stay";
          room.pending.cat = { type: "move", dir };
        }
      }
      resolveRound(room);
      return json(response, 200, { ok: true, state: publicState(room, player.role) });
    }

    json(response, 404, { ok: false, error: "not found" });
  } catch (error) {
    json(response, 500, { ok: false, error: error instanceof Error ? error.message : "server error" });
  }
});

server.listen(PORT, () => {
  console.log(`cat-mouse prototype on http://localhost:${PORT}`);
});
