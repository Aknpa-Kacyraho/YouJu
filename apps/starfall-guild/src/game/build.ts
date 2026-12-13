/**
 * 版本建造 API 客户端。
 *
 * 建造进度是全服共享状态，读接口对游客开放；捐献/领取需要登录账号，
 * 由服务端在 SQLite 事务内校验金币与个人上限。
 */

import type { SaveState } from "./types";

export interface BuildPhase {
  id: string;
  label: string;
  description: string;
  target: number;
  progress: number;
  complete: boolean;
  current: boolean;
}

export interface BuildReward {
  id: string;
  label: string;
  description: string;
  eligible: boolean;
  claimed: boolean;
}

export interface BuildState {
  project: {
    id: string;
    title: string;
    subtitle: string;
    status: "ACTIVE" | "SETTLED";
    startedAt: number;
    endsAt: number;
    settledAt: number | null;
  };
  phases: BuildPhase[];
  totalProgress: number;
  totalTarget: number;
  participants: number;
  recent: { name: string; points: number; phase: string; at: number }[];
  me: {
    points: number;
    gold: number;
    maxPoints: number;
    rewards: BuildReward[];
  } | null;
  pointGold: number;
  maxPointsPerContribution: number;
  serverNow: number;
}

export interface BuildContributeData {
  replay: boolean;
  state?: SaveState;
  revision?: number;
  result?: {
    acceptedPoints: number;
    requestedPoints: number;
    goldSpent: number;
    phase: string;
    phaseProgress: number;
    phaseTarget: number;
    projectComplete: boolean;
  };
}

export interface BuildClaimData {
  replay: boolean;
  result?: { tierId: string; claimedAt: number };
}

export class BuildApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "BuildApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: options.method ?? "GET",
    headers:
      options.body === undefined
        ? {}
        : { "Content-Type": "application/json" },
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
    credentials: "include",
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean;
    data?: T;
    error?: { code?: string; message?: string };
  } | null;
  if (!response.ok || !payload?.ok) {
    throw new BuildApiError(
      response.status,
      payload?.error?.code ?? "UNKNOWN",
      payload?.error?.message ?? "建造请求失败",
    );
  }
  return payload.data as T;
}

export function fetchBuildState(): Promise<BuildState> {
  return request<BuildState>("/api/game/v1/build");
}

export function contributeBuild(points: number): Promise<BuildContributeData> {
  return request<BuildContributeData>("/api/game/v1/build/contribute", {
    method: "POST",
    body: { operationId: crypto.randomUUID(), points },
  });
}

export function claimBuildReward(tierId: string): Promise<BuildClaimData> {
  return request<BuildClaimData>("/api/game/v1/build/claim", {
    method: "POST",
    body: { operationId: crypto.randomUUID(), tierId },
  });
}
