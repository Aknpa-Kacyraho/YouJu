import { apiError } from "@/lib/api";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import { requireAdmin } from "@/platform/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 恢复码重新生成属于敏感操作；仅允许已绑定 TOTP 的管理员，
 * 并强制 no-store。恢复码本身由 Better Auth 加密存储。
 */
async function handlePost(request: Request): Promise<Response> {
  try {
    await requireAdmin(request.headers);
    const response = await auth.handler(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging(
  "/api/auth/two-factor/generate-backup-codes",
  handlePost,
);
