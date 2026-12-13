import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(ROOT, "data");
const FILE = join(DATA_DIR, "cloud-saves.json");
const BACKUP_FILE = `${FILE}.bak`;
const INIT_MARKER = join(DATA_DIR, "cloud-saves.allow-init");
const MAX_SAVE_BYTES = 256 * 1024;
const MAX_HISTORY = 5;
const MAX_ACCOUNTS = 5000;
const SYNC_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
const ROTATION_TTL_MS = 10 * 60 * 1000;
const STORE_SCHEMA_VERSION = 1;
const SUPPORTED_SAVE_VERSIONS = new Set([2, 3]);

export class CloudStoreError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CloudStoreError";
    this.code = code;
  }
}

function emptyData() {
  return { schemaVersion: STORE_SCHEMA_VERSION, accounts: {} };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function inRange(value, min, max) {
  return isFiniteNumber(value) && value >= min && value <= max;
}

function isShortString(value, max) {
  return typeof value === "string" && value.length <= max;
}

export function isSyncKey(value) {
  return typeof value === "string" && SYNC_KEY_RE.test(value);
}

export function hashSyncKey(key) {
  return createHash("sha256").update(key).digest("hex");
}

function checksum(save) {
  return createHash("sha256").update(JSON.stringify(save)).digest("hex");
}

function hasDangerousKey(value, depth = 0) {
  if (depth > 40) return true;
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) {
    return value.some((entry) => hasDangerousKey(entry, depth + 1));
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === "__proto__" || key === "prototype" || key === "constructor") {
      return true;
    }
    if (hasDangerousKey(child, depth + 1)) return true;
  }
  return false;
}

function validateNumbers(object, keys, min, max) {
  for (const key of keys) {
    if (!inRange(object[key], min, max)) return key;
  }
  return null;
}

function validateOptionalObject(value, label) {
  return value === undefined || isPlainObject(value) ? null : `${label} 格式无效`;
}

function validateOptionalArray(value, label, maxLength) {
  return value === undefined ||
    (Array.isArray(value) && value.length <= maxLength)
    ? null
    : `${label} 格式无效`;
}

function validateDailyTasks(tasks) {
  if (tasks === undefined) return null;
  if (!isPlainObject(tasks)) return "每日任务格式无效";
  if (!isShortString(tasks.date, 20)) return "每日任务日期无效";
  if (!Array.isArray(tasks.tasks) || tasks.tasks.length > 20) {
    return "每日任务列表无效";
  }
  for (const task of tasks.tasks) {
    if (
      !isPlainObject(task) ||
      !isShortString(task.id, 80) ||
      !inRange(task.progress, 0, 1e9) ||
      !inRange(task.target, 0, 1e9) ||
      typeof task.claimed !== "boolean"
    ) {
      return "每日任务条目无效";
    }
  }
  return null;
}

function validateBanners(banners) {
  if (banners === undefined) return null;
  if (!isPlainObject(banners) || Object.keys(banners).length > 20) {
    return "卡池保底格式无效";
  }
  for (const entry of Object.values(banners)) {
    if (
      !isPlainObject(entry) ||
      !inRange(entry.pulls, 0, 1e9) ||
      !inRange(entry.ssrPity, 0, 1e9) ||
      !inRange(entry.srPity, 0, 1e9) ||
      !inRange(entry.urPity, 0, 1e9)
    ) {
      return "卡池保底条目无效";
    }
  }
  return null;
}

function validateExpedition(expedition) {
  if (expedition === undefined) return null;
  if (!isPlainObject(expedition)) return "远征存档格式无效";
  if (expedition.active !== null) {
    if (!isPlainObject(expedition.active)) return "远征任务格式无效";
    const active = expedition.active;
    if (
      !isShortString(active.locationId, 80) ||
      !isShortString(active.characterId, 80) ||
      !Array.isArray(active.monsterIds) ||
      active.monsterIds.length !== 2 ||
      !active.monsterIds.every((id) => isShortString(id, 80)) ||
      !inRange(active.startedAt, 0, 1e15) ||
      !inRange(active.endsAt, 0, 1e15)
    ) {
      return "远征任务条目无效";
    }
  }
  if (!inRange(expedition.medals, 0, 1e12)) return "远征勋章无效";
  if (!isPlainObject(expedition.materials)) return "远征材料格式无效";
  if (Object.keys(expedition.materials).length > 100) return "远征材料过多";
  for (const amount of Object.values(expedition.materials)) {
    if (!inRange(amount, 0, 1e12)) return "远征材料数量无效";
  }
  for (const key of [
    "goldToday",
    "starlightThisWeek",
    "exchangeContractThisWeek",
    "exchangeStarlightThisWeek",
    "shopGoldToday",
    "shopContractThisWeek",
    "shopStarlightThisWeek",
  ]) {
    if (!inRange(expedition[key], 0, 1e12)) return `远征字段 ${key} 无效`;
  }
  for (const key of [
    "goldDay",
    "week",
    "exchangeWeek",
    "shopDay",
    "shopWeek",
  ]) {
    if (!isShortString(expedition[key], 20)) return `远征字段 ${key} 无效`;
  }
  return null;
}

function validatePaidExpedition(paid) {
  if (paid === undefined) return null;
  if (!isPlainObject(paid)) return "星海委托存档格式无效";
  if (paid.active !== null) {
    if (!isPlainObject(paid.active)) return "星海委托任务格式无效";
    if (
      !inRange(paid.active.startedAt, 0, 1e15) ||
      !inRange(paid.active.endsAt, 0, 1e15) ||
      paid.active.endsAt <= paid.active.startedAt
    ) {
      return "星海委托时间无效";
    }
  }
  if (!inRange(paid.tokens, 0, 1e9)) return "星海徽记无效";
  if (!Array.isArray(paid.collectibles) || paid.collectibles.length > 100) {
    return "星海收藏格式无效";
  }
  if (!paid.collectibles.every((id) => isShortString(id, 80))) {
    return "星海收藏条目无效";
  }
  if (!inRange(paid.totalRuns, 0, 1e9)) return "星海委托次数无效";
  return null;
}

function validateSaveShape(save) {
  if (!isPlainObject(save)) return "存档格式无效";
  if (!SUPPORTED_SAVE_VERSIONS.has(save.version)) return "存档版本不兼容";

  const timeKey = save.version === 3 ? "lastSettledAt" : "lastTickAt";
  for (const key of [
    "gold",
    "contracts",
    "memoryShards",
    timeKey,
    "lastClickAt",
    "lastDailyAt",
    "createdAt",
  ]) {
    if (!inRange(save[key], 0, 1e15)) return `存档字段 ${key} 无效`;
  }

  if (save.version === 3) {
    if (
      save.rulesVersion !== undefined &&
      !isShortString(save.rulesVersion, 40)
    ) {
      return "规则版本无效";
    }
    if (
      save.importedFrom !== undefined &&
      !["local", "sync-code", "account-cloud"].includes(save.importedFrom)
    ) {
      return "导入来源无效";
    }
    if (
      save.importedAt !== undefined &&
      !inRange(save.importedAt, 0, 1e15)
    ) {
      return "导入时间无效";
    }
    if (
      save.leaderboardResetAt !== undefined &&
      !inRange(save.leaderboardResetAt, 0, 1e15)
    ) {
      return "排行榜重置时间无效";
    }
  }

  if (!isPlainObject(save.items) || Object.keys(save.items).length > 500) {
    return "存档道具格式无效";
  }
  for (const amount of Object.values(save.items)) {
    if (!inRange(amount, 0, 1000)) return "存档道具数量无效";
  }

  if (
    !isPlainObject(save.characters) ||
    Object.keys(save.characters).length > 200
  ) {
    return "存档角色格式无效";
  }
  for (const [id, character] of Object.entries(save.characters)) {
    if (!isShortString(id, 80)) return "存档角色 ID 无效";
    if (
      !isPlainObject(character) ||
      typeof character.owned !== "boolean" ||
      !inRange(character.stars, 0, 20) ||
      !inRange(character.shards, 0, 1e9) ||
      (character.affection !== undefined &&
        !inRange(character.affection, 0, 100))
    ) {
      return "存档角色条目无效";
    }
  }

  if (!isPlainObject(save.gacha)) return "存档卡池格式无效";
  if (
    validateNumbers(
      save.gacha,
      ["totalPulls", "ssrPity", "srPity", "urPity"],
      0,
      1e9,
    )
  ) {
    return "存档卡池字段无效";
  }

  if (!isPlainObject(save.stats)) return "存档统计格式无效";
  if (
    validateNumbers(
      save.stats,
      ["totalEarned", "totalClicks", "offlineClaims", "playSeconds"],
      0,
      1e15,
    )
  ) {
    return "存档统计字段无效";
  }

  if (save.profileId !== undefined && !isShortString(save.profileId, 80)) {
    return "存档档案 ID 无效";
  }
  if (
    save.activeCharacter !== undefined &&
    save.activeCharacter !== null &&
    !isShortString(save.activeCharacter, 80)
  ) {
    return "存档岗位角色无效";
  }
  if (save.playerName !== undefined && !isShortString(save.playerName, 32)) {
    return "存档玩家名无效";
  }
  if (
    save.onboardingRewarded !== undefined &&
    typeof save.onboardingRewarded !== "boolean"
  ) {
    return "存档新手奖励字段无效";
  }
  if (save.firstTenDone !== undefined && typeof save.firstTenDone !== "boolean") {
    return "存档抽卡字段无效";
  }
  if (
    save.starlightContracts !== undefined &&
    !inRange(save.starlightContracts, 0, 1e12)
  ) {
    return "存档星缘契约无效";
  }
  if (
    save.explorePoints !== undefined &&
    !inRange(save.explorePoints, 0, 1e15)
  ) {
    return "存档探索积分无效";
  }

  for (const [value, label, max] of [
    [save.banners, "卡池保底", 20],
    [save.monsterEvolution, "魔兽进化", 200],
    [save.affectionRewards, "好感奖励", 200],
  ]) {
    const error = validateOptionalObject(value, label);
    if (error) return error;
    if (isPlainObject(value) && Object.keys(value).length > max) {
      return `${label}条目过多`;
    }
  }
  for (const entry of Object.values(save.monsterEvolution ?? {})) {
    if (!inRange(entry, 0, 10)) return "魔兽进化阶数无效";
  }
  for (const [id, rewards] of Object.entries(save.affectionRewards ?? {})) {
    if (!isShortString(id, 80)) return "好感奖励角色 ID 无效";
    if (
      !Array.isArray(rewards) ||
      rewards.length > 10 ||
      !rewards.every((value) => inRange(value, 0, 100))
    ) {
      return "好感奖励条目无效";
    }
  }
  for (const [key, value] of [
    ["banners", save.banners],
    ["dailyTasks", save.dailyTasks],
  ]) {
    if (key === "banners") {
      const error = validateBanners(value);
      if (error) return error;
    } else {
      const error = validateDailyTasks(value);
      if (error) return error;
    }
  }

  if (save.expedition !== undefined) {
    const error = validateExpedition(save.expedition);
    if (error) return error;
  }
  if (save.paidExpedition !== undefined) {
    const error = validatePaidExpedition(save.paidExpedition);
    if (error) return error;
  }

  if (
    save.exploreWeek !== undefined &&
    (!isPlainObject(save.exploreWeek) ||
      !isShortString(save.exploreWeek.week, 20) ||
      !inRange(save.exploreWeek.score, 0, 1e15))
  ) {
    return "存档探索周数据无效";
  }
  if (
    save.weeklyGoal !== undefined &&
    (!isPlainObject(save.weeklyGoal) ||
      !isShortString(save.weeklyGoal.week, 20) ||
      !Array.isArray(save.weeklyGoal.claimed) ||
      save.weeklyGoal.claimed.length > 20 ||
      !save.weeklyGoal.claimed.every((id) => isShortString(id, 80)))
  ) {
    return "存档周目标数据无效";
  }

  const arrayError =
    validateOptionalArray(save.viewedStories, "已读剧情", 500) ??
    validateOptionalArray(
      save.claimedMonsterMilestones,
      "魔兽里程碑",
      200,
    );
  if (arrayError) return arrayError;
  if (
    save.eventStoriesViewed !== undefined &&
    (!Array.isArray(save.eventStoriesViewed) ||
      save.eventStoriesViewed.length > 500 ||
      !save.eventStoriesViewed.every((id) => isShortString(id, 120)))
  ) {
    return "活动剧情条目无效";
  }
  if (save.characterStories !== undefined) {
    if (
      !isPlainObject(save.characterStories) ||
      Object.keys(save.characterStories).length > 200
    ) {
      return "角色剧情格式无效";
    }
    for (const [id, progress] of Object.entries(save.characterStories)) {
      if (!isShortString(id, 80)) return "角色剧情 ID 无效";
      if (!isPlainObject(progress)) return "角色剧情条目无效";
      for (const key of ["completedActs", "viewedActs", "claimedActs"]) {
        const acts = progress[key];
        if (
          !Array.isArray(acts) ||
          acts.length > 50 ||
          !acts.every((actId) => isShortString(actId, 80))
        ) {
          return "角色剧情进度无效";
        }
      }
    }
  }
  if (
    save.viewedStories !== undefined &&
    !save.viewedStories.every((id) => isShortString(id, 120))
  ) {
    return "已读剧情条目无效";
  }
  if (
    save.claimedMonsterMilestones !== undefined &&
    !save.claimedMonsterMilestones.every((value) => inRange(value, 0, 1e9))
  ) {
    return "魔兽里程碑条目无效";
  }

  return null;
}

export function validateSave(save) {
  if (!isPlainObject(save)) return "存档格式无效";
  let text;
  try {
    text = JSON.stringify(save);
  } catch {
    return "存档无法序列化";
  }
  if (Buffer.byteLength(text) > MAX_SAVE_BYTES) return "存档过大";
  if (hasDangerousKey(save)) return "存档包含非法字段";
  return validateSaveShape(save);
}

function validateStoreShape(data) {
  if (
    !isPlainObject(data) ||
    data.schemaVersion !== STORE_SCHEMA_VERSION ||
    !isPlainObject(data.accounts)
  ) {
    throw new CloudStoreError("CORRUPT", "云存档索引结构损坏");
  }
  for (const [hash, account] of Object.entries(data.accounts)) {
    if (!/^[a-f0-9]{64}$/.test(hash) || !isPlainObject(account)) {
      throw new CloudStoreError("CORRUPT", "云存档账户索引损坏");
    }
    if (account.id === undefined) account.id = randomUUID();
    if (typeof account.id !== "string" || account.id.length > 80) {
      throw new CloudStoreError("CORRUPT", "云存档账户 ID 损坏");
    }
    if (!Number.isInteger(account.revision) || account.revision < 0) {
      throw new CloudStoreError("CORRUPT", "云存档版本号损坏");
    }
    if (!Array.isArray(account.history)) {
      throw new CloudStoreError("CORRUPT", "云存档历史记录损坏");
    }
    if (account.revision > 0 && !isPlainObject(account.save)) {
      throw new CloudStoreError("CORRUPT", "云存档版本与正文不一致");
    }
    if (account.save !== null) {
      const error = validateSave(account.save);
      if (error) throw new CloudStoreError("CORRUPT", `云存档正文损坏：${error}`);
      if (account.checksum !== checksum(account.save)) {
        throw new CloudStoreError("CORRUPT", "云存档校验和不匹配");
      }
    }
    for (const entry of account.history) {
      if (
        !isPlainObject(entry) ||
        !Number.isInteger(entry.revision) ||
        entry.revision < 0 ||
        !isPlainObject(entry.save) ||
        typeof entry.checksum !== "string"
      ) {
        throw new CloudStoreError("CORRUPT", "云存档历史条目损坏");
      }
      // 历史正文在 restore 时再做完整 schema 与校验和验证，避免每次读取
      // 都遍历所有历史存档。
    }
  }
  return data;
}

function readStoreFile(file) {
  let raw;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw new CloudStoreError("IO", "读取云存档失败");
  }
  try {
    return validateStoreShape(JSON.parse(raw));
  } catch (error) {
    if (error instanceof CloudStoreError) throw error;
    throw new CloudStoreError("CORRUPT", "云存档 JSON 损坏");
  }
}

function readBackup() {
  if (!existsSync(BACKUP_FILE)) return null;
  try {
    return readStoreFile(BACKUP_FILE);
  } catch (error) {
    if (error instanceof CloudStoreError) throw error;
    throw new CloudStoreError("CORRUPT", "云存档备份损坏");
  }
}

function load() {
  if (!existsSync(FILE)) {
    const backup = readBackup();
    if (backup) return backup;
    if (!existsSync(INIT_MARKER)) {
      throw new CloudStoreError(
        "UNINITIALIZED",
        "云存档存储尚未初始化，已拒绝自动创建空索引",
      );
    }
    return emptyData();
  }
  try {
    return readStoreFile(FILE);
  } catch (error) {
    if (!(error instanceof CloudStoreError) || error.code !== "CORRUPT") {
      throw error;
    }
    let backup;
    try {
      backup = readBackup();
    } catch {
      backup = null;
    }
    if (!backup) {
      throw new CloudStoreError(
        "CORRUPT",
        "云存档文件损坏且没有可用备份，已停止写入",
      );
    }
    try {
      renameSync(FILE, `${FILE}.corrupt-${Date.now()}`);
    } catch {
      // 保留现场失败时不继续写入，避免覆盖损坏文件
      throw new CloudStoreError("CORRUPT", "云存档损坏且无法隔离");
    }
    console.error("starfall cloud save: main store corrupt, restored from backup");
    return backup;
  }
}

function syncDirectory(strict = false) {
  try {
    const dirFd = openSync(DATA_DIR, "r");
    try {
      fsyncSync(dirFd);
    } finally {
      closeSync(dirFd);
    }
  } catch (error) {
    const code = error?.code;
    const unsupportedOnPosix = code === "EINVAL" || code === "ENOTSUP";
    const unsupportedOnWindows =
      process.platform === "win32" &&
      (code === "EPERM" || code === "EISDIR" || code === "EBADF");
    if (unsupportedOnPosix || unsupportedOnWindows) {
      // 普通写入允许不支持目录 fsync 的文件系统；首次初始化标记消费必须严格。
      if (strict && process.platform !== "win32") {
        throw new CloudStoreError(
          "IO",
          "文件系统不支持初始化所需的目录同步",
        );
      }
      return;
    }
    throw new CloudStoreError("IO", "云存档目录同步失败");
  }
}

function consumeInitMarker() {
  if (!existsSync(INIT_MARKER)) return;
  try {
    unlinkSync(INIT_MARKER);
    // 先让“标记已删除”持久化，再提交数据文件；避免断电后标记复活而数据已写入。
    // 首次初始化必须严格同步：文件系统不支持目录 fsync 时直接失败，不降级。
    syncDirectory(true);
  } catch {
    throw new CloudStoreError("IO", "无法清除初始化标记");
  }
}

function atomicWriteText(target, text) {
  mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  let fd = null;
  try {
    fd = openSync(tmp, "w");
    writeFileSync(fd, text);
    fsyncSync(fd);
  } catch {
    try {
      if (fd !== null) closeSync(fd);
    } catch {
      // ignore
    }
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw new CloudStoreError("IO", "写入云存档失败");
  }
  try {
    closeSync(fd);
  } catch {
    // ignore
  }
  try {
    consumeInitMarker();
    renameSync(tmp, target);
    syncDirectory();
  } catch {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw new CloudStoreError("IO", "保存云存档失败");
  }
}

function atomicPersist(data) {
  mkdirSync(DATA_DIR, { recursive: true });
  const text = JSON.stringify(data, null, 2);
  const tmp = `${FILE}.${process.pid}.${Date.now()}.tmp`;
  let fd = null;
  try {
    fd = openSync(tmp, "w");
    writeFileSync(fd, text);
    fsyncSync(fd);
  } catch {
    try {
      if (fd !== null) closeSync(fd);
    } catch {
      // ignore
    }
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw new CloudStoreError("IO", "写入云存档失败");
  }
  try {
    closeSync(fd);
  } catch {
    // ignore
  }

  try {
    consumeInitMarker();
    if (existsSync(FILE)) {
      try {
        if (existsSync(BACKUP_FILE)) unlinkSync(BACKUP_FILE);
      } catch {
        // ignore
      }
      renameSync(FILE, BACKUP_FILE);
    }
    try {
      renameSync(tmp, FILE);
    } catch (error) {
      try {
        if (!existsSync(FILE) && existsSync(BACKUP_FILE)) {
          renameSync(BACKUP_FILE, FILE);
        }
      } catch {
        // ignore
      }
      throw error;
    }
    syncDirectory();
  } catch {
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw new CloudStoreError("IO", "保存云存档失败");
  }
}

function meta(account) {
  return {
    revision: account.revision ?? 0,
    checksum: account.checksum ?? null,
    updatedAt: account.updatedAt ?? null,
    saveSize: account.saveSize ?? 0,
  };
}

function accountCount(data) {
  return Object.keys(data.accounts).length;
}

export class CloudSaveStore {
  constructor(options = {}) {
    this.maxAccounts = options.maxAccounts ?? MAX_ACCOUNTS;
  }

  register() {
    const data = load();
    if (accountCount(data) >= this.maxAccounts) {
      throw new CloudStoreError("STORAGE_FULL", "云存档账户数量已达上限");
    }
    let syncKey;
    let hash;
    do {
      syncKey = randomBytes(32).toString("base64url");
      hash = hashSyncKey(syncKey);
    } while (data.accounts[hash]);
    const now = Date.now();
    data.accounts[hash] = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      revision: 0,
      checksum: null,
      saveSize: 0,
      save: null,
      history: [],
      pendingRotation: null,
    };
    atomicPersist(data);
    return { syncKey, revision: 0, createdAt: now };
  }

  ensure(keyHash) {
    const data = load();
    if (data.accounts[keyHash]) return;
    if (accountCount(data) >= this.maxAccounts) {
      throw new CloudStoreError("STORAGE_FULL", "云存档账户数量已达上限");
    }
    const now = Date.now();
    data.accounts[keyHash] = {
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      revision: 0,
      checksum: null,
      saveSize: 0,
      save: null,
      history: [],
      pendingRotation: null,
    };
    atomicPersist(data);
  }

  get(keyHash) {
    const account = load().accounts[keyHash];
    if (!account) return null;
    return {
      ...meta(account),
      createdAt: account.createdAt,
      save: account.save ?? null,
    };
  }

  put(keyHash, expectedRevision, save) {
    const invalid = validateSave(save);
    if (invalid) return { error: "INVALID_SAVE", message: invalid };
    const data = load();
    const account = data.accounts[keyHash];
    if (!account) return { error: "UNAUTHORIZED" };
    if (account.revision !== expectedRevision) {
      return {
        error: "REVISION_CONFLICT",
        currentRevision: account.revision,
        current: meta(account),
      };
    }
    if (account.revision > 0) {
      account.history = [
        {
          revision: account.revision,
          checksum: account.checksum,
          savedAt: account.updatedAt,
          saveSize: account.saveSize,
          save: account.save,
        },
        ...(account.history ?? []),
      ].slice(0, MAX_HISTORY);
    }
    account.save = save;
    account.revision = (account.revision ?? 0) + 1;
    account.checksum = checksum(save);
    account.saveSize = Buffer.byteLength(JSON.stringify(save));
    account.updatedAt = Date.now();
    atomicPersist(data);
    return { ok: true, ...meta(account) };
  }

  history(keyHash) {
    const account = load().accounts[keyHash];
    if (!account) return null;
    return {
      current: meta(account),
      history: (account.history ?? []).map((entry) => ({
        revision: entry.revision,
        checksum: entry.checksum,
        savedAt: entry.savedAt,
        saveSize: entry.saveSize,
      })),
    };
  }

  restore(keyHash, sourceRevision, expectedRevision) {
    const data = load();
    const account = data.accounts[keyHash];
    if (!account) return { error: "UNAUTHORIZED" };
    if (account.revision !== expectedRevision) {
      return { error: "REVISION_CONFLICT", currentRevision: account.revision };
    }
    const source = (account.history ?? []).find(
      (entry) => entry.revision === sourceRevision,
    );
    if (!source) return { error: "HISTORY_NOT_FOUND" };
    const invalid = validateSave(source.save);
    if (invalid) {
      throw new CloudStoreError("CORRUPT", `云存档历史损坏：${invalid}`);
    }
    if (source.checksum !== checksum(source.save)) {
      throw new CloudStoreError("CORRUPT", "云存档历史校验和不匹配");
    }
    account.history = [
      {
        revision: account.revision,
        checksum: account.checksum,
        savedAt: account.updatedAt,
        saveSize: account.saveSize,
        save: account.save,
      },
      ...(account.history ?? []).filter(
        (entry) => entry.revision !== sourceRevision,
      ),
    ].slice(0, MAX_HISTORY);
    account.save = source.save;
    account.revision = (account.revision ?? 0) + 1;
    account.checksum = source.checksum;
    account.saveSize = source.saveSize;
    account.updatedAt = Date.now();
    atomicPersist(data);
    return { ok: true, ...meta(account) };
  }

  prepareRotation(keyHash) {
    const data = load();
    const account = data.accounts[keyHash];
    if (!account) return { error: "UNAUTHORIZED" };
    let syncKey;
    let nextHash;
    do {
      syncKey = randomBytes(32).toString("base64url");
      nextHash = hashSyncKey(syncKey);
    } while (data.accounts[nextHash]);
    const now = Date.now();
    account.pendingRotation = {
      hash: nextHash,
      createdAt: now,
      expiresAt: now + ROTATION_TTL_MS,
    };
    atomicPersist(data);
    return { syncKey, expiresAt: now + ROTATION_TTL_MS };
  }

  confirmRotation(oldHash, newKey) {
    if (!isSyncKey(newKey)) return { error: "INVALID_TOKEN" };
    const newHash = hashSyncKey(newKey);
    const data = load();
    const account = data.accounts[oldHash];
    if (!account) {
      // 确认请求的响应丢失后，客户端会用旧码重试；此时新码已经是正式凭证。
      if (data.accounts[newHash]) return { ok: true, already: true };
      return { error: "UNAUTHORIZED" };
    }
    if (data.accounts[newHash]) {
      return { error: "ROTATION_MISMATCH" };
    }
    const pending = account.pendingRotation;
    if (
      !isPlainObject(pending) ||
      pending.hash !== newHash ||
      !Number.isFinite(pending.expiresAt)
    ) {
      return { error: "ROTATION_MISMATCH" };
    }
    if (Date.now() > pending.expiresAt) {
      account.pendingRotation = null;
      atomicPersist(data);
      return { error: "ROTATION_EXPIRED" };
    }
    delete data.accounts[oldHash];
    account.pendingRotation = null;
    data.accounts[newHash] = account;
    atomicPersist(data);
    return { ok: true };
  }

  remove(keyHash) {
    const data = load();
    if (!data.accounts[keyHash]) return { ok: true, deleted: false };
    delete data.accounts[keyHash];
    const text = JSON.stringify(data, null, 2);
    // 先重写全局备份，再重写正式文件：两者都不含被删账户；
    // 任一失败都不会向客户端报告删除成功，也不会让被删账户从 .bak 复活。
    atomicWriteText(BACKUP_FILE, text);
    atomicWriteText(FILE, text);
    return { ok: true, deleted: true };
  }
}

export {
  BACKUP_FILE,
  FILE as CLOUD_SAVE_FILE,
  MAX_ACCOUNTS,
  MAX_HISTORY,
  MAX_SAVE_BYTES,
  ROTATION_TTL_MS,
  STORE_SCHEMA_VERSION,
};
