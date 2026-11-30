import { apiError } from "@/lib/api";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import { requireAdmin } from "@/platform/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * TOTP secret 属于敏感数据；仅允许已绑定 TOTP 的管理员读取，
 * 并强制 no-store，避免被缓存。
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
  "/api/auth/two-factor/get-totp-uri",
  handlePost,
);
