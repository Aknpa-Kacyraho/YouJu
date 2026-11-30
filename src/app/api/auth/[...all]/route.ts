import { toNextJsHandler } from "better-auth/next-js";
import { logger } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import { getCurrentSession } from "@/platform/auth/guards";
import { revokeSessionById } from "@/platform/auth/session-revocation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = toNextJsHandler(auth);

/**
 * 邀请码注册只允许通过平台包装端点 /api/auth/register。
 * Better Auth 的通用邮箱注册端点必须对公网不可用；
 * 包装端点内部使用 auth.api.signUpEmail，不经过此 HTTP handler。
 */
function isDirectEmailSignUp(request: Request): boolean {
  const path = new URL(request.url).pathname.replace(/\/+$/u, "");
  return path.endsWith("/sign-up/email");
}

function isSignOutRequest(request: Request): boolean {
  const path = new URL(request.url).pathname.replace(/\/+$/u, "");
  return path.endsWith("/sign-out");
}

function handleGet(request: Request): Promise<Response> {
  return handlers.GET(request);
}

async function handlePost(request: Request): Promise<Response> {
  const requestId = requestIdFromHeaders(request.headers);
  if (isDirectEmailSignUp(request)) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const signOut = isSignOutRequest(request);
  let sessionId: string | null = null;
  if (signOut) {
    try {
      const current = await getCurrentSession(request.headers);
      sessionId = current?.sessionId ?? null;
    } catch {
      // Session 查询失败不能阻止用户 sign-out；只是无法按 sessionId 精确断连。
    }
  }

  const response = await handlers.POST(request);

  // 只有 Better Auth 明确成功后才断连；失败/重复/无效 Session 保持原响应。
  if (signOut && response.ok && sessionId) {
    try {
      await revokeSessionById({ sessionId });
    } catch {
      // 不把清理失败变成 sign-out 失败；下一次心跳/cleanup 兜底。
      logger.error("signout_revocation_failed", {
        requestId,
        route: "/api/auth/[...all]",
        method: "POST",
      });
    }
  }

  return response;
}

export const GET = withApiLogging("/api/auth/[...all]", handleGet);
export const POST = withApiLogging("/api/auth/[...all]", handlePost);
