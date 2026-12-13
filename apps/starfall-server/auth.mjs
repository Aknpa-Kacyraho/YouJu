/**
 * 《星渡公会》游局账号接入：一次性授权码兑换 + 独立 Session。
 *
 * 边界：
 * - 星渡不共享游局 Cookie / Session / 数据库，只接收稳定用户 ID 和公开昵称。
 * - 授权码由游局服务端签发，星渡服务端用 client_secret + PKCE 兑换。
 * - Session 只保存在星渡自己的 data/auth.json，Cookie 为 HttpOnly。
 * - 账号云存档复用现有 CloudSaveStore，用账号派生密钥，不新增第二套存储。
 */

import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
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
import { basename, join } from "node:path";

export const SESSION_COOKIE = "sg_session";
export const OAUTH_COOKIE = "sg_oauth";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const OAUTH_TTL_MS = 10 * 60 * 1000;

const MAX_ACCOUNTS = 10_000;
const MAX_SESSIONS = 20_000;
const SESSION_TOUCH_MS = 5 * 60 * 1000;
const USER_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const PLAYER_ID_RE = /^[A-Za-z0-9-]{8,64}$/;
const SESSION_HASH_RE = /^[a-f0-9]{64}$/;

function emptyData() {
  return { schemaVersion: 1, accounts: {}, sessions: {} };
}

function writeDurable(file, text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  let fd = null;
  try {
    fd = openSync(tmp, "w");
    writeFileSync(fd, text, "utf8");
    fsyncSync(fd);
  } catch (error) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // ignore
      }
    }
    try {
      if (existsSync(tmp)) unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw error;
  }
  try {
    closeSync(fd);
  } catch {
    // ignore
  }
  return tmp;
}

function syncDirectory(dir) {
  try {
    const fd = openSync(dir, "r");
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {
    // Windows 不支持目录 fsync；忽略，不影响文件内容。
  }
}

function cleanDisplayName(value) {
  if (typeof value !== "string") return "团长";
  const name = value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  return name.length >= 2 ? name : "团长";
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export { safeEqual as safeCompare };

function normalizeOrigin(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function parseCookies(header) {
  const result = {};
  if (typeof header !== "string") return result;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(value);
    } catch {
      result[name] = value;
    }
  }
  return result;
}

export function serializeCookie(
  name,
  value,
  {
    maxAge,
    secure = false,
    path = "/",
    sameSite = "Lax",
    httpOnly = true,
  } = {},
) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `SameSite=${sameSite}`,
  ];
  if (httpOnly) parts.push("HttpOnly");
  if (typeof maxAge === "number") {
    parts.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function isSessionToken(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function deriveCloudKey(secret, userId) {
  return createHmac("sha256", secret)
    .update(`starfall-cloud:${userId}`)
    .digest("base64url")
    .slice(0, 43);
}

function signPayload(secret, payload) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createOAuthState(
  secret,
  { redirectUri, now = Date.now() } = {},
) {
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const payload = Buffer.from(
    JSON.stringify({ state, verifier, redirectUri, iat: now }),
    "utf8",
  ).toString("base64url");
  return {
    state,
    verifier,
    challenge,
    cookie: `${payload}.${signPayload(secret, payload)}`,
  };
}

export function readOAuthState(secret, value, { now = Date.now() } = {}) {
  if (typeof value !== "string") return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = value.slice(0, dot);
  const signature = value.slice(dot + 1);
  if (!safeEqual(signature, signPayload(secret, payload))) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (!parsed || typeof parsed !== "object") return null;
    if (
      typeof parsed.state !== "string" ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(parsed.state)
    ) {
      return null;
    }
    if (
      typeof parsed.verifier !== "string" ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(parsed.verifier)
    ) {
      return null;
    }
    if (typeof parsed.redirectUri !== "string") return null;
    if (!Number.isFinite(parsed.iat)) return null;
    if (now - parsed.iat > OAUTH_TTL_MS || parsed.iat > now + 60_000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl({
  youjuBaseUrl,
  redirectUri,
  state,
  codeChallenge,
}) {
  const url = new URL("/integrations/starfall", youjuBaseUrl);
  url.searchParams.set("client_id", "starfall");
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function exchangeAuthorizationCode({
  youjuBaseUrl,
  clientSecret,
  code,
  redirectUri,
  codeVerifier,
  fetchImpl = fetch,
  timeoutMs = 8_000,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    const response = await fetchImpl(
      `${youjuBaseUrl}/api/integrations/starfall/exchange`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: "starfall",
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
          code_verifier: codeVerifier,
        }),
        signal: controller.signal,
      },
    );
    if (!response.ok) return null;
    const payload = await response.json().catch(() => null);
    const data = payload?.data;
    if (!payload?.ok || typeof data?.user_id !== "string") return null;
    if (!USER_ID_RE.test(data.user_id)) return null;
    return {
      userId: data.user_id,
      displayName: cleanDisplayName(data.display_name),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class AuthStore {
  constructor({ dataDir, secret, now = () => Date.now() } = {}) {
    if (typeof dataDir !== "string" || !dataDir) {
      throw new Error("dataDir is required");
    }
    if (typeof secret !== "string" || secret.length < 32) {
      throw new Error("secret must be at least 32 characters");
    }
    this.dataDir = dataDir;
    this.file = join(dataDir, "auth.json");
    this.backupFile = `${this.file}.bak`;
    this.secret = secret;
    this.now = now;
    this.data = null;
    this.corruptFiles = [];
    this.degraded = null;
  }

  load() {
    const now = this.now();
    const files = [this.file, this.backupFile];
    const failures = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      if (!existsSync(file)) continue;
      try {
        const raw = JSON.parse(readFileSync(file, "utf8"));
        const normalized = this.normalize(raw, now);
        if (failures.length > 0) {
          // 主文件损坏但 .bak 可用：先保留坏档，再写回主文件。
          this.quarantine(failures, now);
        }
        if (index === 1) {
          try {
            writeFileSync(
              this.file,
              JSON.stringify(normalized, null, 2),
              "utf8",
            );
          } catch {
            // 恢复失败仍返回内存数据，后续写入会重试。
          }
        }
        return normalized;
      } catch {
        failures.push(file);
      }
    }
    if (failures.length > 0) {
      // 两档都不可读时不再静默从空数据开始：隔离坏档、留下明确可观测信号。
      this.quarantine(failures, now);
      this.degraded = {
        reason: "AUTH_STORE_CORRUPT",
        at: now,
        files: [...this.corruptFiles],
      };
      console.error(
        `starfall auth: auth store corrupt (${failures
          .map((file) => basename(file))
          .join(", ")}); kept corrupt copies and started with empty data`,
      );
    }
    return emptyData();
  }

  quarantine(files, now) {
    for (const file of files) {
      const target = `${file}.corrupt-${now}`;
      try {
        renameSync(file, target);
        if (!this.corruptFiles.includes(basename(target))) {
          this.corruptFiles.push(basename(target));
        }
      } catch (error) {
        if (!this.degraded) {
          this.degraded = {
            reason: "AUTH_STORE_QUARANTINE_FAILED",
            at: now,
            files: [],
          };
        }
        this.corruptFiles.push(basename(file));
        console.error(
          `starfall auth: failed to quarantine ${basename(file)}`,
          error,
        );
      }
    }
  }

  health() {
    const health = { degraded: Boolean(this.degraded) };
    if (this.corruptFiles.length > 0) {
      health.files = [...this.corruptFiles];
    }
    if (this.degraded) {
      health.reason = this.degraded.reason;
      health.at = this.degraded.at;
    }
    return health;
  }

  normalize(raw, now) {
    const data = emptyData();
    if (!raw || typeof raw !== "object") return data;

    if (raw.accounts && typeof raw.accounts === "object") {
      for (const [userId, value] of Object.entries(raw.accounts)) {
        if (!USER_ID_RE.test(userId)) continue;
        if (!value || typeof value !== "object") continue;
        if (!PLAYER_ID_RE.test(value.playerId)) continue;
        data.accounts[userId] = {
          playerId: value.playerId,
          displayName: cleanDisplayName(value.displayName),
          linkedAt: Number.isFinite(value.linkedAt) ? value.linkedAt : now,
          lastLoginAt: Number.isFinite(value.lastLoginAt) ? value.lastLoginAt : now,
        };
      }
    }

    if (raw.sessions && typeof raw.sessions === "object") {
      for (const [hash, value] of Object.entries(raw.sessions)) {
        if (!SESSION_HASH_RE.test(hash)) continue;
        if (!value || typeof value !== "object") continue;
        if (!USER_ID_RE.test(value.userId)) continue;
        if (!data.accounts[value.userId]) continue;
        if (!Number.isFinite(value.expiresAt) || value.expiresAt <= now) {
          continue;
        }
        data.sessions[hash] = {
          userId: value.userId,
          createdAt: Number.isFinite(value.createdAt) ? value.createdAt : now,
          expiresAt: value.expiresAt,
          lastSeenAt: Number.isFinite(value.lastSeenAt) ? value.lastSeenAt : now,
        };
      }
    }

    return data;
  }

  getData() {
    if (!this.data) this.data = this.load();
    return this.data;
  }

  save() {
    const data = this.getData();
    const now = this.now();
    for (const [hash, session] of Object.entries(data.sessions)) {
      if (session.expiresAt <= now) delete data.sessions[hash];
    }
    const sessionEntries = Object.entries(data.sessions).sort(
      (a, b) => b[1].lastSeenAt - a[1].lastSeenAt,
    );
    if (sessionEntries.length > MAX_SESSIONS) {
      data.sessions = Object.fromEntries(sessionEntries.slice(0, MAX_SESSIONS));
    }

    mkdirSync(this.dataDir, { recursive: true });
    const serialized = JSON.stringify(data, null, 2);
    const tmp = writeDurable(this.file, serialized);
    if (existsSync(this.file)) {
      try {
        const existing = readFileSync(this.file, "utf8");
        JSON.parse(existing);
        writeFileSync(this.backupFile, existing, "utf8");
      } catch {
        // 现有文件已损坏时不覆盖 .bak 中可能可用的副本。
      }
    } else {
      writeFileSync(this.backupFile, serialized, "utf8");
    }
    try {
      renameSync(tmp, this.file);
    } catch (error) {
      try {
        if (existsSync(tmp)) unlinkSync(tmp);
      } catch {
        // ignore
      }
      throw error;
    }
    syncDirectory(this.dataDir);
  }

  getAccount(userId) {
    const account = this.getData().accounts[userId];
    return account ? { ...account } : null;
  }

  upsertAccount({ userId, displayName }) {
    if (!USER_ID_RE.test(userId)) throw new Error("INVALID_USER_ID");
    const data = this.getData();
    const now = this.now();
    const existing = data.accounts[userId];
    if (existing) {
      existing.displayName = cleanDisplayName(displayName);
      existing.lastLoginAt = now;
      this.save();
      return { ...existing };
    }
    if (Object.keys(data.accounts).length >= MAX_ACCOUNTS) {
      throw new Error("ACCOUNT_LIMIT");
    }
    const account = {
      playerId: randomUUID(),
      displayName: cleanDisplayName(displayName),
      linkedAt: now,
      lastLoginAt: now,
    };
    data.accounts[userId] = account;
    this.save();
    return { ...account };
  }

  createSession(userId) {
    const data = this.getData();
    const now = this.now();
    const token = randomBytes(32).toString("base64url");
    const expiresAt = now + SESSION_TTL_MS;
    data.sessions[hashToken(token)] = {
      userId,
      createdAt: now,
      expiresAt,
      lastSeenAt: now,
    };
    this.save();
    return { token, expiresAt };
  }

  getSession(token) {
    if (!isSessionToken(token)) return null;
    const data = this.getData();
    const hash = hashToken(token);
    const session = data.sessions[hash];
    if (!session) return null;
    const now = this.now();
    if (session.expiresAt <= now) {
      delete data.sessions[hash];
      this.save();
      return null;
    }
    const account = data.accounts[session.userId];
    if (!account) {
      delete data.sessions[hash];
      this.save();
      return null;
    }
    if (now - session.lastSeenAt >= SESSION_TOUCH_MS) {
      session.lastSeenAt = now;
      this.save();
    }
    return {
      userId: session.userId,
      playerId: account.playerId,
      displayName: account.displayName,
      expiresAt: session.expiresAt,
    };
  }

  deleteSession(token) {
    if (!isSessionToken(token)) return false;
    const data = this.getData();
    const hash = hashToken(token);
    if (!data.sessions[hash]) return false;
    delete data.sessions[hash];
    this.save();
    return true;
  }
}

export function resolveAuthConfig(env = process.env) {
  const port = Number(env.PORT ?? 8787);
  const isProduction = env.NODE_ENV === "production";
  const publicOrigin =
    normalizeOrigin(env.STARFALL_PUBLIC_ORIGIN) ||
    (isProduction ? "https://starfall.kacyraho.site" : `http://localhost:${port}`);
  const appOrigin =
    normalizeOrigin(env.STARFALL_APP_ORIGIN) ||
    (isProduction ? publicOrigin : "http://localhost:5173");
  const youjuBaseUrl =
    normalizeOrigin(env.YOUJU_BASE_URL) || "https://play.kacyraho.site";
  const redirectUri =
    env.STARFALL_REDIRECT_URI?.trim() ||
    `${publicOrigin}/api/auth/youju/callback`;
  const clientSecret = env.STARFALL_CLIENT_SECRET?.trim() || "";
  const configuredOrigins = (
    env.STARFALL_ALLOWED_ORIGINS?.split(",") ?? [appOrigin]
  )
    .map(normalizeOrigin)
    .filter(Boolean);
  const allowedOrigins =
    configuredOrigins.length > 0 ? configuredOrigins : [appOrigin];
  const secureCookies = publicOrigin.startsWith("https://");

  return {
    publicOrigin,
    appOrigin,
    youjuBaseUrl,
    redirectUri,
    clientSecret,
    allowedOrigins: [...new Set(allowedOrigins)],
    secureCookies,
  };
}

export function resolveAuthSecret(env = process.env, dataDir) {
  const fromEnv = env.STARFALL_AUTH_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (fromEnv) {
    throw new Error("STARFALL_AUTH_SECRET must be at least 32 characters");
  }
  return loadOrCreateSecret(dataDir, "auth.secret");
}

export function resolveCloudSecret(env = process.env, dataDir) {
  const fromEnv = env.STARFALL_CLOUD_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 32) return fromEnv;
  if (fromEnv) {
    throw new Error("STARFALL_CLOUD_SECRET must be at least 32 characters");
  }
  return loadOrCreateSecret(dataDir, "cloud.secret");
}

function loadOrCreateSecret(dataDir, fileName) {
  const file = join(dataDir, fileName);
  try {
    const existing = readFileSync(file, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch {
    // 首次运行，生成新 secret。
  }
  const secret = randomBytes(48).toString("base64url");
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(file, `${secret}\n`, { encoding: "utf8", mode: 0o600 });
  return secret;
}
