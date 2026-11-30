import { randomUUID } from "node:crypto";

const BASE_URL = process.env.P2B_UI_BASE_URL ?? "http://localhost:3100";
const roomCode = process.argv[2];
if (!roomCode) {
  console.error("usage: node scripts/p2b-ui-bot.mjs <room-code>");
  process.exit(1);
}

function applySetCookies(jar, setCookies) {
  for (const raw of setCookies) {
    const [pair, ...attributes] = raw.split(";").map((part) => part.trim());
    const separator = pair.indexOf("=");
    if (separator < 0) continue;
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    const maxAge = attributes.find((attribute) =>
      attribute.toLowerCase().startsWith("max-age="),
    );
    if (!value || (maxAge && Number(maxAge.split("=")[1]) <= 0)) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function request(path, options = {}) {
  const { method = "GET", body, jar } = options;
  const headers = { Origin: BASE_URL };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (jar.size > 0) headers.Cookie = cookieHeader(jar);
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  applySetCookies(jar, setCookies);
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, text, json };
}

async function guest(name) {
  const jar = new Map();
  const response = await request("/api/auth/guest", {
    method: "POST",
    body: { name },
    jar,
  });
  if (response.status !== 200) {
    throw new Error(`guest ${name} failed: ${response.status} ${response.text}`);
  }
  return { jar, name };
}

async function view(jar, gameId) {
  const response = await request(`/api/games/${gameId}`, { jar });
  if (response.status !== 200) {
    throw new Error(`game view failed: ${response.status} ${response.text}`);
  }
  return response.json?.data?.game;
}

async function action(jar, gameId, card) {
  return request(`/api/games/${gameId}/actions`, {
    method: "POST",
    body: {
      actionId: randomUUID(),
      type: "play",
      payload: { card },
    },
    jar,
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const bots = [
    await guest("UI二号"),
    await guest("UI三号"),
    await guest("UI四号"),
  ];

  for (const bot of bots) {
    const joined = await request(`/api/rooms/${roomCode}/join`, {
      method: "POST",
      jar: bot.jar,
    });
    if (joined.status !== 200) {
      throw new Error(
        `${bot.name} join failed: ${joined.status} ${joined.text}`,
      );
    }
  }
  console.log("[ui-bot] three players joined");

  let gameId;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const room = await request(`/api/rooms/${roomCode}`, { jar: bots[0].jar });
    const body = room.json?.data?.room;
    if (body?.status === "IN_GAME" && body.gameId) {
      gameId = body.gameId;
      break;
    }
    if (body?.status === "CLOSED") throw new Error("room closed before start");
    await sleep(500);
  }
  if (!gameId) throw new Error("room did not start in time");
  console.log(`[ui-bot] game started: ${gameId}`);

  for (let step = 0; step < 200; step += 1) {
    const views = await Promise.all(bots.map((bot) => view(bot.jar, gameId)));
    if (views.some((item) => item.finished)) {
      console.log("[ui-bot] game finished");
      return;
    }

    const turnSeat = views[0].view.turnSeat;
    const bot = bots[turnSeat - 1];
    if (turnSeat !== 0 && bot) {
      const botView = views[turnSeat - 1];
      if (botView.view.yourPendingCard === null) {
        const card = botView.view.yourHand[0];
        if (typeof card === "number") {
          const response = await action(bot.jar, gameId, card);
          if (response.status !== 200) {
            console.error(
              `[ui-bot] action failed: ${response.status} ${response.text}`,
            );
            return;
          }
          console.log(`[ui-bot] seat ${turnSeat + 1} played ${card}`);
        }
      }
    }
    await sleep(400);
  }
  throw new Error("bot loop did not finish");
}

main().catch((error) => {
  console.error(`[ui-bot] fatal: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
