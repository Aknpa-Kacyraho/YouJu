import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  AuthStore,
  OAUTH_TTL_MS,
  buildAuthorizeUrl,
  createOAuthState,
  deriveCloudKey,
  hashToken,
  parseCookies,
  readOAuthState,
  resolveAuthConfig,
  resolveAuthSecret,
  resolveCloudSecret,
  serializeCookie,
} from "./auth.mjs";

const dir = mkdtempSync(join(tmpdir(), "starfall-auth-unit-"));
const secret = "unit-test-secret-0123456789-abcdefghijklmnopqrstuvwxyz";

try {
  assert.equal(deriveCloudKey(secret, "user-a").length, 43);
  assert.match(deriveCloudKey(secret, "user-a"), /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(deriveCloudKey(secret, "user-a"), deriveCloudKey(secret, "user-b"));

  const oauth = createOAuthState(secret, {
    redirectUri: "http://localhost:8787/api/auth/youju/callback",
  });
  const parsed = readOAuthState(secret, oauth.cookie);
  assert.equal(parsed.state, oauth.state);
  assert.equal(parsed.verifier, oauth.verifier);
  assert.equal(
    parsed.redirectUri,
    "http://localhost:8787/api/auth/youju/callback",
  );
  assert.equal(readOAuthState(secret, `${oauth.cookie}x`), null);
  assert.equal(readOAuthState(`${secret}x`, oauth.cookie), null);
  assert.equal(
    readOAuthState(secret, oauth.cookie, { now: Date.now() + OAUTH_TTL_MS + 1 }),
    null,
  );

  const authorize = new URL(
    buildAuthorizeUrl({
      youjuBaseUrl: "https://play.kacyraho.site",
      redirectUri: "https://starfall.kacyraho.site/api/auth/youju/callback",
      state: oauth.state,
      codeChallenge: oauth.challenge,
    }),
  );
  assert.equal(authorize.origin, "https://play.kacyraho.site");
  assert.equal(authorize.pathname, "/integrations/starfall");
  assert.equal(authorize.searchParams.get("client_id"), "starfall");
  assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
  assert.equal(authorize.searchParams.get("state"), oauth.state);

  assert.deepEqual(parseCookies("a=1; b=hello%20world; broken"), {
    a: "1",
    b: "hello world",
  });
  const cookie = serializeCookie("sg_session", "token", {
    maxAge: 60,
    secure: true,
  });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Max-Age=60/);

  let now = 1_000_000;
  const store = new AuthStore({ dataDir: dir, secret, now: () => now });
  const account = store.upsertAccount({
    userId: "youju-user-1",
    displayName: "团长甲",
  });
  assert.match(account.playerId, /^[a-f0-9-]{36}$/);
  assert.equal(account.displayName, "团长甲");

  now += 1000;
  const again = store.upsertAccount({
    userId: "youju-user-1",
    displayName: "团长乙",
  });
  assert.equal(again.playerId, account.playerId);
  assert.equal(again.displayName, "团长乙");

  const session = store.createSession("youju-user-1");
  assert.match(session.token, /^[A-Za-z0-9_-]{43}$/);
  const resolved = store.getSession(session.token);
  assert.equal(resolved.userId, "youju-user-1");
  assert.equal(resolved.playerId, account.playerId);
  assert.equal(store.getSession(`${session.token}x`), null);

  // 重新实例化后仍可读取账号与 Session。
  const reloaded = new AuthStore({ dataDir: dir, secret, now: () => now });
  assert.equal(reloaded.getAccount("youju-user-1").playerId, account.playerId);
  assert.equal(reloaded.getSession(session.token).userId, "youju-user-1");

  assert.equal(reloaded.deleteSession(session.token), true);
  assert.equal(reloaded.getSession(session.token), null);

  const expiring = reloaded.createSession("youju-user-1");
  now += 31 * 24 * 60 * 60 * 1000;
  assert.equal(reloaded.getSession(expiring.token), null);

  // 主文件损坏时回退 .bak。
  const fallbackDir = mkdtempSync(join(tmpdir(), "starfall-auth-bak-"));
  const fallback = new AuthStore({
    dataDir: fallbackDir,
    secret,
    now: () => now,
  });
  const fallbackAccount = fallback.upsertAccount({
    userId: "youju-user-2",
    displayName: "备份团长",
  });
  writeFileSync(join(fallbackDir, "auth.json"), "{broken", "utf8");
  const recovered = new AuthStore({
    dataDir: fallbackDir,
    secret,
    now: () => now,
  });
  assert.equal(
    recovered.getAccount("youju-user-2").playerId,
    fallbackAccount.playerId,
  );
  rmSync(fallbackDir, { recursive: true, force: true });

  // 主文件与 .bak 同时损坏：不静默覆盖，隔离坏档并标记 degraded。
  const brokenDir = mkdtempSync(join(tmpdir(), "starfall-auth-broken-"));
  const brokenStore = new AuthStore({
    dataDir: brokenDir,
    secret,
    now: () => now,
  });
  brokenStore.upsertAccount({
    userId: "youju-user-3",
    displayName: "双坏团长",
  });
  writeFileSync(join(brokenDir, "auth.json"), "{broken", "utf8");
  writeFileSync(join(brokenDir, "auth.json.bak"), "{broken", "utf8");
  const brokenReloaded = new AuthStore({
    dataDir: brokenDir,
    secret,
    now: () => now,
  });
  assert.equal(brokenReloaded.getAccount("youju-user-3"), null);
  assert.equal(brokenReloaded.health().degraded, true);
  assert.equal(
    readdirSync(brokenDir).filter((name) => name.includes(".corrupt-")).length,
    2,
  );
  assert.equal(existsSync(join(brokenDir, "auth.json")), false);

  // 降级后仍可写入新数据，坏档保留供恢复。
  brokenReloaded.upsertAccount({
    userId: "youju-user-4",
    displayName: "新团长",
  });
  assert.equal(
    brokenReloaded.getAccount("youju-user-4").displayName,
    "新团长",
  );
  assert.equal(
    readdirSync(brokenDir).filter((name) => name.includes(".corrupt-")).length,
    2,
  );
  rmSync(brokenDir, { recursive: true, force: true });

  const devConfig = resolveAuthConfig({
    PORT: "8787",
    NODE_ENV: "development",
    STARFALL_CLIENT_SECRET: "x".repeat(32),
  });
  assert.equal(devConfig.publicOrigin, "http://localhost:8787");
  assert.equal(devConfig.appOrigin, "http://localhost:5173");
  assert.equal(devConfig.secureCookies, false);
  assert.equal(
    devConfig.redirectUri,
    "http://localhost:8787/api/auth/youju/callback",
  );

  const prodConfig = resolveAuthConfig({
    NODE_ENV: "production",
    STARFALL_CLIENT_SECRET: "x".repeat(32),
  });
  assert.equal(prodConfig.publicOrigin, "https://starfall.kacyraho.site");
  assert.equal(prodConfig.secureCookies, true);
  assert.equal(
    prodConfig.redirectUri,
    "https://starfall.kacyraho.site/api/auth/youju/callback",
  );

  // 密钥文件首次生成后保持稳定；auth 与 cloud 密钥互相独立。
  const secretDir = mkdtempSync(join(tmpdir(), "starfall-secrets-"));
  const authSecret1 = resolveAuthSecret({}, secretDir);
  const authSecret2 = resolveAuthSecret({}, secretDir);
  assert.equal(authSecret1, authSecret2);
  const cloudSecret1 = resolveCloudSecret({}, secretDir);
  const cloudSecret2 = resolveCloudSecret({}, secretDir);
  assert.equal(cloudSecret1, cloudSecret2);
  assert.notEqual(authSecret1, cloudSecret1);
  assert.throws(
    () => resolveAuthSecret({ STARFALL_AUTH_SECRET: "short" }, secretDir),
    /at least 32/,
  );
  rmSync(secretDir, { recursive: true, force: true });

  console.log("auth unit tests passed");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
