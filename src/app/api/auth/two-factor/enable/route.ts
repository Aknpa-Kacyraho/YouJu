import { apiError } from "@/lib/api";
import { withApiLogging } from "@/lib/with-api-logging";
import { auth } from "@/platform/auth/auth";
import { requireAdminIdentity } from "@/platform/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 只允许 ACTIVE 管理员开始绑定 TOTP；普通用户不能进入管理员绑定流程。
 * 未绑定 TOTP 的管理员也可以访问，这是唯一允许的例外。
 */
async function handlePost(request: Request): Promise<Response> {
  try {
    await requireAdminIdentity(request.headers);
    const response = await auth.handler(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/auth/two-factor/enable", handlePost);
