/**
 * 游局账号登录（星渡侧）。
 *
 * 只调用星渡自己的 /api/auth/*：生产同源，开发由 Vite 代理到 8787。
 * 不读取游局 Cookie，也不把游局 Session 存进前端。
 */

export interface AccountInfo {
  loggedIn: boolean;
  configured?: boolean;
  userId?: string;
  playerId?: string;
  displayName?: string;
  expiresAt?: number;
}

export type AccountNotice =
  | { kind: "linked" }
  | { kind: "error"; reason: string }
  | null;

const DEFAULT_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      cache: "no-store",
      credentials: "include",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchAccount(): Promise<AccountInfo> {
  try {
    const response = await fetchWithTimeout("/api/auth/me");
    if (!response.ok) return { loggedIn: false };
    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      data?: AccountInfo;
    } | null;
    if (!payload?.ok || !payload.data) return { loggedIn: false };
    return payload.data;
  } catch {
    return { loggedIn: false };
  }
}

export function loginWithYouju(): void {
  window.location.assign("/api/auth/youju/start");
}

export async function logoutAccount(): Promise<boolean> {
  try {
    const response = await fetchWithTimeout("/api/auth/logout", {
      method: "POST",
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function readAccountNotice(): AccountNotice {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  const value = url.searchParams.get("account");
  if (!value) return null;
  const reason = url.searchParams.get("reason") ?? "";
  url.searchParams.delete("account");
  url.searchParams.delete("reason");
  window.history.replaceState(
    null,
    "",
    `${url.pathname}${url.search}${url.hash}`,
  );
  if (value === "linked") return { kind: "linked" };
  return { kind: "error", reason };
}
