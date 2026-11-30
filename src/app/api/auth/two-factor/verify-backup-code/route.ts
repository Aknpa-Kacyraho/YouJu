import { apiError } from "@/lib/api";
import { requestIdFromHeaders } from "@/lib/request-id";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import { finalizeTwoFactorResponse } from "@/platform/auth/totp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 包装 Better Auth 的恢复码端点：
 * - 丢弃 trustDevice，强制每次登录都重新验证；
 * - 恢复码由插件一次性消费；
 * - 管理员验证成功后只保留新 Session 并写审计。
 */
async function handlePost(request: Request): Promise<Response> {
  const requestId = requestIdFromHeaders(request.headers);
  try {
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
      action: "ADMIN_TOTP_VERIFIED",
      method: "backup_code",
      requestId,
    });
    return response;
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/auth/two-factor/verify-backup-code",
  handlePost,
);
