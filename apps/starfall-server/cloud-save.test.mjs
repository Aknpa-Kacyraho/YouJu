import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "starfall-cloud-"));
process.env.STARFALL_DATA_DIR = dir;
writeFileSync(join(dir, "cloud-saves.allow-init"), "", "utf8");
const {
  BACKUP_FILE,
  CLOUD_SAVE_FILE,
  CloudSaveStore,
  CloudStoreError,
  hashSyncKey,
  isSyncKey,
  validateSave,
} = await import("./cloud-save.mjs");
const { getClientIp } = await import("./client-ip.mjs");

assert.equal(
  getClientIp({
    headers: {
      "cf-connecting-ip": "1.2.3.4",
      "x-real-ip": "2.3.4.5",
      "x-forwarded-for": "5.6.7.8, 9.10.11.12",
    },
    socket: { remoteAddress: "172.18.0.5" },
  }),
  "9.10.11.12",
);
assert.equal(
  getClientIp({
    headers: { "cf-connecting-ip": "1.2.3.4" },
    socket: { remoteAddress: "172.18.0.5" },
  }),
  "172.18.0.5",
);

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

const store = new CloudSaveStore();
const save1 = makeSave();
const save2 = makeSave({ gold: 1500 });

const created = store.register();
assert.ok(isSyncKey(created.syncKey));
assert.equal(created.revision, 0);
assert.equal(existsSync(join(dir, "cloud-saves.allow-init")), false);
const hash = hashSyncKey(created.syncKey);

const empty = store.get(hash);
assert.equal(empty.revision, 0);
assert.equal(empty.save, null);

const invalid = store.put(hash, 0, { ok: true });
assert.equal(invalid.error, "INVALID_SAVE");

const first = store.put(hash, 0, save1);
assert.equal(first.ok, true);
assert.equal(first.revision, 1);
const fetched = store.get(hash);
assert.equal(fetched.revision, 1);
assert.deepEqual(fetched.save, save1);

const conflict = store.put(hash, 0, save2);
assert.equal(conflict.error, "REVISION_CONFLICT");
assert.equal(conflict.currentRevision, 1);

const second = store.put(hash, 1, save2);
assert.equal(second.ok, true);
assert.equal(second.revision, 2);

const history = store.history(hash);
assert.equal(history.current.revision, 2);
assert.equal(history.history[0].revision, 1);

const restored = store.restore(hash, 1, 2);
assert.equal(restored.ok, true);
assert.equal(restored.revision, 3);
assert.deepEqual(store.get(hash).save, save1);

// 两阶段换码：prepare 后旧码仍有效，confirm 后旧码失效、新码生效。
const prepared = store.prepareRotation(hash);
assert.ok(isSyncKey(prepared.syncKey));
assert.equal(store.get(hash).revision, 3);
const newHash = hashSyncKey(prepared.syncKey);
assert.equal(store.get(newHash), null);

const confirmed = store.confirmRotation(hash, prepared.syncKey);
assert.equal(confirmed.ok, true);
assert.equal(store.get(hash), null);
assert.equal(store.get(newHash).revision, 3);

// 确认响应丢失后的幂等重试。
const retried = store.confirmRotation(hash, prepared.syncKey);
assert.equal(retried.ok, true);
assert.equal(retried.already, true);

const rotated = { syncKey: prepared.syncKey };
const raw = readFileSync(CLOUD_SAVE_FILE, "utf8");
assert.equal(raw.includes(created.syncKey), false);
assert.equal(raw.includes(rotated.syncKey), false);
assert.equal(raw.includes(prepared.syncKey), false);
assert.ok(existsSync(BACKUP_FILE));

// 历史最多保留 5 份。
for (let index = 0; index < 7; index += 1) {
  const current = store.get(newHash);
  const result = store.put(newHash, current.revision, makeSave({ gold: 2000 + index }));
  assert.equal(result.ok, true);
}
assert.equal(store.history(newHash).history.length, 5);

// 账户上限。
assert.throws(
  () => new CloudSaveStore({ maxAccounts: 1 }).register(),
  (error) => error instanceof CloudStoreError && error.code === "STORAGE_FULL",
);

// 非法存档结构。
assert.equal(validateSave([]), "存档格式无效");
assert.equal(validateSave({ ok: true }), "存档版本不兼容");
assert.equal(
  validateSave(makeSave({ characters: {} })),
  null,
);
assert.equal(
  validateSave(makeSave({ characters: { lysia: { owned: 1 } } })),
  "存档角色条目无效",
);
assert.equal(
  validateSave(makeSave({ version: 4 })),
  "存档版本不兼容",
);
assert.equal(
  validateSave({
    ...makeSave(),
    version: 3,
    lastSettledAt: 1_000,
    rulesVersion: "3.0.0",
  }),
  null,
);
assert.equal(
  validateSave(makeSave({ items: { desk: -1 } })),
  "存档道具数量无效",
);
assert.equal(
  validateSave(makeSave({ expedition: { active: null, medals: "x" } })),
  "远征勋章无效",
);
assert.equal(
  validateSave(JSON.parse('{"safe":1,"__proto__":{"polluted":true}}')),
  "存档包含非法字段",
);
assert.equal(
  validateSave(makeSave({ text: "x".repeat(300 * 1024) })),
  "存档过大",
);

// 删除账户。
const deleteStore = new CloudSaveStore();
const toDelete = deleteStore.register();
const deleteHash = hashSyncKey(toDelete.syncKey);
assert.equal(deleteStore.remove(deleteHash).deleted, true);
assert.equal(deleteStore.get(deleteHash), null);
assert.equal(deleteStore.remove(deleteHash).deleted, false);
assert.ok(existsSync(BACKUP_FILE));
const backupRaw = readFileSync(BACKUP_FILE, "utf8");
assert.equal(backupRaw.includes(deleteHash), false);
assert.equal(backupRaw.includes(newHash), true);

// 未初始化目录不能自动变成空索引；必须有显式 marker。
const uninitDir = mkdtempSync(join(tmpdir(), "starfall-cloud-uninit-"));
process.env.STARFALL_DATA_DIR = uninitDir;
const uninit = await import("./cloud-save.mjs?uninit=1");
const uninitStore = new uninit.CloudSaveStore();
assert.throws(
  () => uninitStore.register(),
  (error) =>
    error instanceof uninit.CloudStoreError && error.code === "UNINITIALIZED",
);
writeFileSync(join(uninitDir, "cloud-saves.allow-init"), "", "utf8");
assert.ok(isSyncKey(uninitStore.register().syncKey));
assert.equal(existsSync(join(uninitDir, "cloud-saves.allow-init")), false);
rmSync(join(uninitDir, "cloud-saves.json"), { force: true });
rmSync(join(uninitDir, "cloud-saves.json.bak"), { force: true });
assert.throws(
  () => uninitStore.register(),
  (error) =>
    error instanceof uninit.CloudStoreError && error.code === "UNINITIALIZED",
);
rmSync(uninitDir, { recursive: true, force: true });
process.env.STARFALL_DATA_DIR = dir;

// 初始化标记无法删除时必须失败关闭，不能带着残留标记写入成功。
const markerFailDir = mkdtempSync(join(tmpdir(), "starfall-cloud-marker-"));
mkdirSync(join(markerFailDir, "cloud-saves.allow-init"));
process.env.STARFALL_DATA_DIR = markerFailDir;
const markerFail = await import("./cloud-save.mjs?markerfail=1");
assert.throws(
  () => new markerFail.CloudSaveStore().register(),
  (error) =>
    error instanceof markerFail.CloudStoreError && error.code === "IO",
);
assert.equal(existsSync(join(markerFailDir, "cloud-saves.json")), false);
rmSync(join(markerFailDir, "cloud-saves.allow-init"), {
  recursive: true,
  force: true,
});
writeFileSync(join(markerFailDir, "cloud-saves.allow-init"), "", "utf8");
assert.ok(new markerFail.CloudSaveStore().register().syncKey);
rmSync(markerFailDir, { recursive: true, force: true });
process.env.STARFALL_DATA_DIR = dir;

// 主文件损坏时从 .bak 恢复，并保留损坏文件。
const beforeCorrupt = store.get(newHash).save;
writeFileSync(CLOUD_SAVE_FILE, "{broken", "utf8");
const recovered = store.get(newHash);
assert.deepEqual(recovered.save, beforeCorrupt);
assert.ok(
  readdirSync(dir).some((entry) => entry.startsWith("cloud-saves.json.corrupt-")),
);

// 主文件和备份都损坏时停止写入，不能返回空数据。
writeFileSync(CLOUD_SAVE_FILE, "{broken", "utf8");
writeFileSync(BACKUP_FILE, "{broken", "utf8");
assert.throws(
  () => store.get(newHash),
  (error) => error instanceof CloudStoreError && error.code === "CORRUPT",
);

rmSync(dir, { recursive: true, force: true });
console.log("cloud-save tests passed");
