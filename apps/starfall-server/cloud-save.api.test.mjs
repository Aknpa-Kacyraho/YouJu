import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "starfall-cloud-api-"));
writeFileSync(join(dir, "cloud-saves.allow-init"), "", "utf8");
const port = 8799;
const child = spawn(process.execPath, ["server.mjs"], {
  cwd: fileURLToPath(new URL(".", import.meta.url)),
  env: {
    ...process.env,
    PORT: String(port),
    STARFALL_DATA_DIR: dir,
    STARFALL_RATE_LIMIT: "1000",
    STARFALL_LEGACY_CLOUD_WRITE: "1",
  },
  stdio: "ignore",
});

async function request(path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
  const body = await response.json();
  return { status: response.status, body };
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

function jsonHeaders(auth) {
  return { ...auth, "Content-Type": "application/json" };
}

try {
  let ready = false;
  for (let i = 0; i < 50; i += 1) {
    try {
      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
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

  const registered = await request("/api/cloud/v1/register", {
    method: "POST",
  });
  assert.equal(registered.status, 200);
  const syncKey = registered.body.data.syncKey;
  assert.match(syncKey, /^[A-Za-z0-9_-]{43}$/);
  const auth = { Authorization: `Bearer ${syncKey}` };

  const empty = await request("/api/cloud/v1/save", { headers: auth });
  assert.equal(empty.status, 200);
  assert.equal(empty.body.data.revision, 0);

  const invalidSave = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ expectedRevision: 0, save: { version: 2 } }),
  });
  assert.equal(invalidSave.status, 400);
  assert.equal(invalidSave.body.error.code, "INVALID_SAVE");

  const save1 = makeSave();
  const uploaded = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ expectedRevision: 0, save: save1 }),
  });
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.body.data.revision, 1);

  const save2 = makeSave({ gold: 1300 });
  const save3 = makeSave({ gold: 1400 });
  const concurrent = await Promise.all([
    request("/api/cloud/v1/save", {
      method: "PUT",
      headers: jsonHeaders(auth),
      body: JSON.stringify({ expectedRevision: 1, save: save2 }),
    }),
    request("/api/cloud/v1/save", {
      method: "PUT",
      headers: jsonHeaders(auth),
      body: JSON.stringify({ expectedRevision: 1, save: save3 }),
    }),
  ]);
  assert.deepEqual(
    concurrent.map((entry) => entry.status).sort(),
    [200, 409],
  );
  const conflict = concurrent.find((entry) => entry.status === 409);
  assert.equal(conflict.body.error.code, "REVISION_CONFLICT");
  assert.equal(conflict.body.error.currentRevision, 2);

  const current = await request("/api/cloud/v1/save", { headers: auth });
  assert.equal(current.status, 200);
  assert.equal(current.body.data.revision, 2);
  assert.ok(
    current.body.data.save.gold === 1300 || current.body.data.save.gold === 1400,
  );

  const third = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ expectedRevision: 2, save: makeSave({ gold: 1500 }) }),
  });
  assert.equal(third.status, 200);
  assert.equal(third.body.data.revision, 3);

  const history = await request("/api/cloud/v1/history", { headers: auth });
  assert.equal(history.status, 200);
  assert.equal(history.body.data.current.revision, 3);
  assert.deepEqual(
    history.body.data.history.map((entry) => entry.revision),
    [2, 1],
  );

  const restored = await request("/api/cloud/v1/restore", {
    method: "POST",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ sourceRevision: 1, expectedRevision: 3 }),
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.data.revision, 4);
  const afterRestore = await request("/api/cloud/v1/save", { headers: auth });
  assert.equal(afterRestore.body.data.save.gold, 1200);

  const prepared = await request("/api/cloud/v1/rotate/prepare", {
    method: "POST",
    headers: auth,
  });
  assert.equal(prepared.status, 200);
  const preparedKey = prepared.body.data.syncKey;
  assert.match(preparedKey, /^[A-Za-z0-9_-]{43}$/);
  const oldStillWorks = await request("/api/cloud/v1/save", { headers: auth });
  assert.equal(oldStillWorks.status, 200);

  const confirmed = await request("/api/cloud/v1/rotate/confirm", {
    method: "POST",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ syncKey: preparedKey }),
  });
  assert.equal(confirmed.status, 200);
  const oldKey = await request("/api/cloud/v1/save", { headers: auth });
  assert.equal(oldKey.status, 401);
  const newAuth = { Authorization: `Bearer ${preparedKey}` };
  const newKey = await request("/api/cloud/v1/save", { headers: newAuth });
  assert.equal(newKey.status, 200);
  assert.equal(newKey.body.data.revision, 4);

  const retried = await request("/api/cloud/v1/rotate/confirm", {
    method: "POST",
    headers: jsonHeaders(auth),
    body: JSON.stringify({ syncKey: preparedKey }),
  });
  assert.equal(retried.status, 200);
  assert.equal(retried.body.data.already, true);

  const deleted = await request("/api/cloud/v1/save", {
    method: "DELETE",
    headers: newAuth,
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.deleted, true);
  const deletedAgain = await request("/api/cloud/v1/save", {
    method: "DELETE",
    headers: newAuth,
  });
  assert.equal(deletedAgain.status, 200);
  assert.equal(deletedAgain.body.data.deleted, false);
  const afterDelete = await request("/api/cloud/v1/save", {
    headers: newAuth,
  });
  assert.equal(afterDelete.status, 401);

  // 旧前端仍可使用立即换码接口。
  const legacy = await request("/api/cloud/v1/register", { method: "POST" });
  const legacyKey = legacy.body.data.syncKey;
  const legacyAuth = { Authorization: `Bearer ${legacyKey}` };
  await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(legacyAuth),
    body: JSON.stringify({ expectedRevision: 0, save: makeSave() }),
  });
  const legacyRotated = await request("/api/cloud/v1/rotate", {
    method: "POST",
    headers: legacyAuth,
  });
  assert.equal(legacyRotated.status, 200);
  assert.match(legacyRotated.body.data.syncKey, /^[A-Za-z0-9_-]{43}$/);
  const legacyOld = await request("/api/cloud/v1/save", {
    headers: legacyAuth,
  });
  assert.equal(legacyOld.status, 401);
  const legacyNew = await request("/api/cloud/v1/save", {
    headers: { Authorization: `Bearer ${legacyRotated.body.data.syncKey}` },
  });
  assert.equal(legacyNew.status, 200);
  assert.equal(legacyNew.body.data.revision, 1);

  const oversized = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(legacyAuth),
    body: JSON.stringify({
      expectedRevision: 1,
      save: makeSave({ text: "x".repeat(300 * 1024) }),
    }),
  });
  assert.equal(oversized.status, 413);
  assert.equal(oversized.body.error.code, "SAVE_TOO_LARGE");

  const invalidJson = await request("/api/cloud/v1/save", {
    method: "PUT",
    headers: jsonHeaders(legacyAuth),
    body: "{broken",
  });
  assert.equal(invalidJson.status, 400);
  assert.equal(invalidJson.body.error.code, "INVALID_JSON");

  const unauthorized = await request("/api/cloud/v1/save", {
    headers: { Authorization: "Bearer invalid" },
  });
  assert.equal(unauthorized.status, 401);

  const missing = await request("/api/cloud/v1/nope", { headers: auth });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "NOT_FOUND");

  console.log("cloud-save API tests passed");
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
