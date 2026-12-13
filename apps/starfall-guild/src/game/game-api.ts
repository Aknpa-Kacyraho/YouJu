/**
 * 服务器权威存档客户端。
 *
 * 登录游局账号后，前端只提交动作意图；服务端返回权威 state。
 * 未登录时继续使用本地游客存档，不调用这些接口。
 */

import type { OfflineReport, SaveState } from "./types";

export interface GameStateData {
  state: SaveState;
  revision: number;
  settledAt: number;
  ratePerSecond: number;
  rulesVersion: string;
  serverNow: number;
}

export interface GameActionData extends GameStateData {
  result: unknown;
  report: OfflineReport;
  replay?: boolean;
}

export interface GameImportData extends Partial<GameStateData> {
  migrationStatus: string;
  cleanupRequired: boolean;
  importedRevision?: number;
}

export class GameApiError extends Error {
  status: number;
  code: string;
  currentRevision?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    currentRevision?: number,
  ) {
    super(message);
    this.name = "GameApiError";
    this.status = status;
    this.code = code;
    this.currentRevision = currentRevision;
  }
}

const TIMEOUT_MS = 15_000;

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(path, {
      method: options.method ?? "GET",
      headers: {
        "X-Starfall-Client": "web/1.0.0",
        ...(options.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });
    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      data?: T;
      error?: {
        code?: string;
        message?: string;
        currentRevision?: number;
      };
    } | null;
    if (!response.ok || !payload?.ok) {
      throw new GameApiError(
        response.status,
        payload?.error?.code ?? "UNKNOWN",
        payload?.error?.message ?? "存档请求失败",
        payload?.error?.currentRevision,
      );
    }
    return payload.data as T;
  } catch (error) {
    if (error instanceof GameApiError) throw error;
    if (controller.signal.aborted) {
      throw new GameApiError(0, "TIMEOUT", "请求超时，请检查网络后重试");
    }
    throw new GameApiError(0, "NETWORK", "网络不可用，存档请求失败");
  } finally {
    clearTimeout(timeout);
  }
}

export function fetchGameState(): Promise<GameStateData> {
  return request("/api/game/v1/state");
}

export function enterGameSession(): Promise<GameActionData> {
  return request("/api/game/v1/session.enter", {
    method: "POST",
    body: { operationId: crypto.randomUUID() },
  });
}

export function gameAction(
  type: string,
  payload: Record<string, unknown> = {},
  expectedRevision?: number,
): Promise<GameActionData> {
  return request("/api/game/v1/action", {
    method: "POST",
    body: {
      operationId: crypto.randomUUID(),
      type,
      payload,
      ...(expectedRevision === undefined ? {} : { expectedRevision }),
    },
  });
}

export function importGameSave(
  localSave?: SaveState,
): Promise<GameImportData> {
  return request("/api/game/v1/import", {
    method: "POST",
    body: localSave ? { localSave } : {},
  });
}

export function ackGameCleanup(): Promise<{
  migrationStatus: string;
  cleanupRequired: boolean;
}> {
  return request("/api/game/v1/import/cleanup-ack", {
    method: "POST",
    body: {},
  });
}
