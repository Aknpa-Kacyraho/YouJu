import { apiError } from "@/lib/api";
import { requestIdFromHeaders } from "@/lib/request-id";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import {
  getCurrentSession,
} from "@/platform/auth/guards";
import { finalizeTwoFactorResponse } from "@/platform/auth/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 包装 Better Auth 的 TOTP 验证端点：
 * - 丢弃 trustDevice，强制每次登录都重新验证；
 * - 管理员验证成功后只保留新 Session；
 * - 为管理员写审计，不记录验证码。
 */
async function handlePost(request: Request): Promise<Response> {
  const requestId = requestIdFromHeaders(request.headers);
  try {
    const before = await getCurrentSession(request.headers);
    const raw = (await request.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    const code = typeof raw?.code === "string" ? raw.code : "";

    const headers = new Headers(request.headers);
    headers.delete("content-length");
    const forwarded = new Request(request.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ code }),
    });

    const response = await auth.handler(forwarded);
    response.headers.set("Cache-Control", "no-store");
    await finalizeTwoFactorResponse({
      response,
      action:
        before && !before.user.twoFactorEnabled
          ? "ADMIN_TOTP_ENABLED"
          : "ADMIN_TOTP_VERIFIED",
      method: "totp",
      requestId,
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/auth/two-factor/verify-totp",
  handlePost,
);
