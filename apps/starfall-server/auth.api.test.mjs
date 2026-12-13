import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CLIENT_SECRET = "api-test-client-secret-0123456789";
const AUTH_SECRET = "api-test-auth-secret-0123456789-abcdefghijklmnop";
const APP_ORIGIN = "http://localhost:5173";
const PUBLIC_ORIGIN = "http://127.0.0.1:8797";
const REDIRECT_URI = `${PUBLIC_ORIGIN}/api/auth/youju/callback`;
const YOUJU_USER_ID = "youju-api-user-1";

const dir = mkdtempSync(join(tmpdir(), "starfall-auth-api-"));
writeFileSync(join(dir, "cloud-saves.allow-init"), "", "utf8");
const exchangeCalls = [];

const mockYouju = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/api/integrations/starfall/exchange") {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false }));
    return;
  }
  let body = "";
  for await (const chunk of req) body += chunk;
  const parsed = JSON.parse(body);
  exchangeCalls.push(parsed);
  const valid =
    parsed.grant_type === "authorization_code" &&
    parsed.client_id === "starfall" &&
    parsed.client_secret === CLIENT_SECRET &&
    parsed.code === "test-code" &&
    parsed.redirect_uri === REDIRECT_URI &&
    typeof parsed.code_verifier === "string" &&
    parsed.code_verifier.length >= 43;
  if (!valid) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false }));
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      ok: true,
      data: {
        user_id: YOUJU_USER_ID,
        display_name: "测试团长",
        provider: "youju",
      },
    }),
  );
});

await new Promise((resolve) => mockYouju.listen(8798, "127.0.0.1", resolve));

const port = 8797;
const child = spawn(process.execPath, ["server.mjs"], {
  cwd: fileURLToPath(new URL(".", import.meta.url)),
  env: {
    ...process.env,
    PORT: String(port),
    STARFALL_DATA_DIR: dir,
    STARFALL_RATE_LIMIT: "10000",
    STARFALL_LEGACY_CLOUD_WRITE: "1",
    STARFALL_PUBLIC_ORIGIN: PUBLIC_ORIGIN,
    STARFALL_APP_ORIGIN: APP_ORIGIN,
    STARFALL_REDIRECT_URI: REDIRECT_URI,
    STARFALL_ALLOWED_ORIGINS: `${APP_ORIGIN},${PUBLIC_ORIGIN}`,
    STARFALL_AUTH_SECRET: AUTH_SECRET,
    STARFALL_CLIENT_SECRET: CLIENT_SECRET,
    YOUJU_BASE_URL: "http://127.0.0.1:8798",
  },
  stdio: "ignore",
});

async function request(path, options = {}) {
  const response = await fetch(`${PUBLIC_ORIGIN}${path}`, {
    redirect: "manual",
    ...options,
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return {
    status: response.status,
    headers: response.headers,
    body,
    cookies: response.headers.getSetCookie?.() ?? [],
  };
}

function cookieValue(cookies, name) {
  const found = cookies.find((entry) => entry.startsWith(`${name}=`));
  if (!found) return "";
  return found.slice(name.length + 1).split(";")[0];
}

function jsonHeaders(extra = {}) {
  return { "Content-Type": "application/json", ...extra };
}

function makeSave(overrides = {}) {
  return {
    version: 2,
    profileId: "player-12345678",
    gold: 1200,
    contracts: 10,
    memoryShards: 0,
    items: { desk: 1 },
    characters: {
      lysia: { owned: true, stars: 1, shards: 0, affection: 10 },
    },
    activeCharacter: "lysia",
    gacha: { totalPulls: 0, ssrPity: 0, srPity: 0, urPity: 0 },
    lastTickAt: 1000,
    lastClickAt: 1000,
    lastDailyAt: 1000,
    createdAt: 1000,
    stats: {
      totalEarned: 0,
      totalClicks: 0,
      offlineClaims: 0,
      playSeconds: 0,
    },
    ...overrides,
  };
}

async function login() {
  const start = await request("/api/auth/youju/start");
  assert.equal(start.status, 302);
  const location = new URL(start.headers.get("location"));
  assert.equal(location.origin, "http://127.0.0.1:8798");
  assert.equal(location.pathname, "/integrations/starfall");
  assert.equal(location.searchParams.get("client_id"), "starfall");
  assert.equal(location.searchParams.get("redirect_uri"), REDIRECT_URI);
  assert.equal(location.searchParams.get("response_type"), "code");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  const oauthCookie = cookieValue(start.cookies, "sg_oauth");
  assert.ok(oauthCookie);

  const state = location.searchParams.get("state");
  const callback = await request(
    `/api/auth/youju/callback?code=test-code&state=${encodeURIComponent(state)}`,
    { headers: { Cookie: `sg_oauth=${oauthCookie}` } },
  );
  assert.equal(callback.status, 302);
  assert.equal(
    callback.headers.get("location"),
    `${APP_ORIGIN}/?account=linked`,
  );
  const session = cookieValue(callback.cookies, "sg_session");
  assert.ok(session);
  return { session, state, oauthCookie };
}

try {
  let ready = false;
  for (let i = 0; i < 50; i += 1) {
    try {
      const health = await fetch(`${PUBLIC_ORIGIN}/api/health`);
      if (health.ok) {
        ready = true;
        break;
      }
    } catch {
      // server starting
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true);

  const { session } = await login();
  assert.equal(exchangeCalls.length, 1);
  assert.equal(exchangeCalls[0].code_verifier.length >= 43, true);

  const me = await request("/api/auth/me", {
    headers: { Cookie: `sg_session=${session}` },
  });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.loggedIn, true);
  assert.equal(me.body.data.displayName, "测试团长");
  assert.match(me.body.data.playerId, /^[a-f0-9-]{36}$/);
  const accountPlayerId = me.body.data.playerId;

  const anonymousMe = await request("/api/auth/me");
  assert.equal(anonymousMe.body.data.loggedIn, false);

  // 登录后可直接使用账号云存档，不需要同步码。
  const emptyCloud = await request("/api/cloud/v1/save", {
    headers: { Cookie: `sg_session=${session}` },
  });
  assert.equal(emptyCloud.status, 200);
  assert.equal(emptyCloud.body.data.revision, 0);

  const uploaded = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders({
      Cookie: `sg_session=${session}`,
      Origin: APP_ORIGIN,
    }),
    body: JSON.stringify({ expectedRevision: 0, save: makeSave() }),
  });
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.body.data.revision, 1);

  // 少数客户端不带 Origin；Cookie 仍受 SameSite=Lax 保护，允许写入。
  const noOrigin = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders({ Cookie: `sg_session=${session}` }),
    body: JSON.stringify({
      expectedRevision: 1,
      save: makeSave({ gold: 1250 }),
    }),
  });
  assert.equal(noOrigin.status, 200);
  assert.equal(noOrigin.body.data.revision, 2);

  const blocked = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders({
      Cookie: `sg_session=${session}`,
      Origin: "https://evil.example",
    }),
    body: JSON.stringify({ expectedRevision: 2, save: makeSave({ gold: 1 }) }),
  });
  assert.equal(blocked.status, 403);

  const downloaded = await request("/api/cloud/v1/save", {
    headers: { Cookie: `sg_session=${session}` },
  });
  assert.equal(downloaded.status, 200);
  assert.equal(downloaded.body.data.revision, 2);
  assert.equal(downloaded.body.data.save.gold, 1250);

  const rotate = await request("/api/cloud/v1/rotate/prepare", {
    method: "POST",
    headers: { Cookie: `sg_session=${session}`, Origin: APP_ORIGIN },
  });
  assert.equal(rotate.status, 400);
  assert.equal(rotate.body.error.code, "ACCOUNT_MODE");

  // 排行榜使用账号身份，忽略客户端提交的 playerId。
  const evilSubmit = await request("/api/leaderboard/submit", {
    method: "POST",
    headers: jsonHeaders({
      Cookie: `sg_session=${session}`,
      Origin: "https://evil.example",
    }),
    body: JSON.stringify({
      playerId: "attacker-12345678",
      name: "测试团长",
      score: 12,
    }),
  });
  assert.equal(evilSubmit.status, 403);

  const submitted = await request("/api/leaderboard/submit", {
    method: "POST",
    headers: jsonHeaders({
      Cookie: `sg_session=${session}`,
      Origin: APP_ORIGIN,
    }),
    body: JSON.stringify({
      playerId: "attacker-12345678",
      name: "测试团长",
      score: 12,
    }),
  });
  assert.equal(submitted.status, 200);
  const board = await request("/api/leaderboard", {
    headers: { Cookie: `sg_session=${session}` },
  });
  assert.equal(board.status, 200);
  assert.equal(board.body.data.me.weekScore, 12);
  const attackerBoard = await request(
    "/api/leaderboard?playerId=attacker-12345678",
  );
  assert.equal(attackerBoard.body.data.me, null);

  // 第二次登录复用同一 playerId。
  const second = await login();
  const secondMe = await request("/api/auth/me", {
    headers: { Cookie: `sg_session=${second.session}` },
  });
  assert.equal(secondMe.body.data.playerId, accountPlayerId);

  // 伪造 state 被拒绝，且不下发 Session。
  const badCallback = await request(
    `/api/auth/youju/callback?code=test-code&state=wrong-state-value`,
    { headers: { Cookie: `sg_oauth=${second.oauthCookie}` } },
  );
  assert.equal(badCallback.status, 302);
  assert.match(badCallback.headers.get("location"), /account=error/);
  assert.equal(cookieValue(badCallback.cookies, "sg_session"), "");

  // 退出后 Session 立即失效。
  const logout = await request("/api/auth/logout", {
    method: "POST",
    headers: {
      Cookie: `sg_session=${session}`,
      Origin: APP_ORIGIN,
    },
  });
  assert.equal(logout.status, 200);
  const afterLogout = await request("/api/auth/me", {
    headers: { Cookie: `sg_session=${session}` },
  });
  assert.equal(afterLogout.body.data.loggedIn, false);

  const stored = JSON.parse(readFileSync(join(dir, "auth.json"), "utf8"));
  assert.equal(stored.accounts[YOUJU_USER_ID].playerId, accountPlayerId);

  console.log("auth api tests passed");
} finally {
  child.kill();
  mockYouju.close();
  rmSync(dir, { recursive: true, force: true });
}
