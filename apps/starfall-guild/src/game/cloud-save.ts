import { isSaveState } from "./save";
import type { SaveState } from "./types";

const API_BASE: string =
  import.meta.env.VITE_STARFALL_API ??
  (import.meta.env.DEV ? "http://127.0.0.1:8787" : "");

const SESSION_KEY = "starfall-guild.cloud-sync-key.v1";
const REMEMBER_KEY = "starfall-guild.cloud-sync-key.remember.v1";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface CloudSaveMeta {
  revision: number;
  checksum: string | null;
  updatedAt: number | null;
  saveSize: number;
  createdAt?: number;
}

export interface CloudSaveData extends CloudSaveMeta {
  save: SaveState | null;
}

export interface CloudHistoryEntry {
  revision: number;
  checksum: string;
  savedAt: number;
  saveSize: number;
}

export interface CloudHistory {
  current: CloudSaveMeta;
  history: CloudHistoryEntry[];
}

export interface CloudError {
  code: string;
  message: string;
  currentRevision?: number;
  current?: CloudSaveMeta;
}

export type CloudResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: CloudError };

export function cloudSaveEnabled(): boolean {
  // 生产环境使用同源 /api/cloud；开发环境回退到 127.0.0.1:8787。
  // 只有显式设置 VITE_STARFALL_CLOUD=off 时才隐藏入口。
  return import.meta.env.VITE_STARFALL_CLOUD !== "off";
}

export function isSyncKey(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function isCompatibleSave(value: unknown): value is SaveState {
  return isSaveState(value);
}

export function cloudSaveVersion(value: unknown): number | null {
  if (!value || typeof value !== "object") return null;
  const version = (value as { version?: unknown }).version;
  return typeof version === "number" ? version : null;
}

export function getSessionSyncKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setSessionSyncKey(key: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, key);
  } catch {
    // ignore
  }
}

export function getRememberedSyncKey(): string {
  try {
    return localStorage.getItem(REMEMBER_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberSyncKey(key: string): void {
  try {
    localStorage.setItem(REMEMBER_KEY, key);
  } catch {
    // ignore
  }
}

export function forgetRememberedSyncKey(): void {
  try {
    localStorage.removeItem(REMEMBER_KEY);
  } catch {
    // ignore
  }
}

export function clearCloudSyncKey(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
  forgetRememberedSyncKey();
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    key?: string;
    body?: unknown;
    timeoutMs?: number;
    account?: boolean;
  } = {},
): Promise<CloudResult<T>> {
  const headers: Record<string, string> = {};
  if (options.key) headers.Authorization = `Bearer ${options.key}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const base = options.account ? "" : API_BASE;

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(`${base}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      credentials: options.account ? "include" : "same-origin",
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      const error = payload?.error;
      return {
        ok: false,
        status: response.status,
        error:
          typeof error === "object" && error
            ? {
                code: String(error.code ?? "UNKNOWN"),
                message: String(error.message ?? "云存档请求失败"),
                currentRevision:
                  typeof error.currentRevision === "number"
                    ? error.currentRevision
                    : undefined,
                current:
                  error.current && typeof error.current === "object"
                    ? (error.current as CloudSaveMeta)
                    : undefined,
              }
            : {
                code: "UNKNOWN",
                message:
                  typeof error === "string" ? error : "云存档请求失败",
              },
      };
    }
    return { ok: true, data: payload.data as T };
  } catch {
    if (timedOut) {
      return {
        ok: false,
        status: 0,
        error: { code: "TIMEOUT", message: "请求超时，请检查网络后重试" },
      };
    }
    return {
      ok: false,
      status: 0,
      error: { code: "NETWORK", message: "网络不可用，云存档操作失败" },
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function registerCloudSave(): Promise<
  CloudResult<{ syncKey: string; revision: number; createdAt: number }>
> {
  return request("/api/cloud/v1/register", {
    method: "POST",
    timeoutMs: 15_000,
  });
}

export function fetchCloudSave(
  key: string,
): Promise<CloudResult<CloudSaveData>> {
  return request("/api/cloud/v1/save", { key, timeoutMs: 12_000 });
}

export function uploadCloudSave(
  key: string,
  expectedRevision: number,
  save: SaveState,
): Promise<CloudResult<{ revision: number; updatedAt: number; checksum: string }>> {
  return request("/api/cloud/v1/save", {
    method: "PUT",
    key,
    body: { expectedRevision, save },
    timeoutMs: 25_000,
  });
}

export function fetchCloudHistory(
  key: string,
): Promise<CloudResult<CloudHistory>> {
  return request("/api/cloud/v1/history", { key, timeoutMs: 12_000 });
}

export function restoreCloudSave(
  key: string,
  sourceRevision: number,
  expectedRevision: number,
): Promise<CloudResult<{ revision: number; updatedAt: number; checksum: string }>> {
  return request("/api/cloud/v1/restore", {
    method: "POST",
    key,
    body: { sourceRevision, expectedRevision },
    timeoutMs: 20_000,
  });
}

export function prepareCloudRotation(
  key: string,
): Promise<CloudResult<{ syncKey: string; expiresAt: number }>> {
  return request("/api/cloud/v1/rotate/prepare", {
    method: "POST",
    key,
    timeoutMs: 15_000,
  });
}

export function confirmCloudRotation(
  key: string,
  syncKey: string,
): Promise<CloudResult<{ ok: true; already?: boolean }>> {
  return request("/api/cloud/v1/rotate/confirm", {
    method: "POST",
    key,
    body: { syncKey },
    timeoutMs: 15_000,
  });
}

export function deleteCloudSave(
  key: string,
): Promise<CloudResult<{ ok: true; deleted: boolean }>> {
  return request("/api/cloud/v1/save", {
    method: "DELETE",
    key,
    timeoutMs: 15_000,
  });
}

export async function cloudSaveChecksum(save: SaveState): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(save));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

export async function verifyCloudChecksum(
  save: SaveState,
  checksum: string | null,
): Promise<boolean> {
  if (!checksum) return false;
  const actual = await cloudSaveChecksum(save);
  return actual !== null && actual === checksum;
}

// 账号云存档：用 HttpOnly Session 认证，不需要同步码。
export function fetchAccountCloudSave(): Promise<CloudResult<CloudSaveData>> {
  return request("/api/cloud/v1/save", {
    account: true,
    timeoutMs: 12_000,
  });
}

export function uploadAccountCloudSave(
  expectedRevision: number,
  save: SaveState,
): Promise<CloudResult<{ revision: number; updatedAt: number; checksum: string }>> {
  return request("/api/cloud/v1/save", {
    method: "PUT",
    account: true,
    body: { expectedRevision, save },
    timeoutMs: 25_000,
  });
}

export function fetchAccountCloudHistory(): Promise<CloudResult<CloudHistory>> {
  return request("/api/cloud/v1/history", {
    account: true,
    timeoutMs: 12_000,
  });
}
