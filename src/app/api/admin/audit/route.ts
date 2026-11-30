import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { listAdminAudit } from "@/platform/audit/list";
import { adminAuditListQuerySchema } from "@/platform/audit/schemas";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:audit:list:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = adminAuditListQuerySchema.parse({
      limit: url.searchParams.get("limit") ?? undefined,
      cursor: url.searchParams.get("cursor") ?? undefined,
      action: url.searchParams.get("action") ?? undefined,
    });

    return apiOk(await listAdminAudit(query));
  } catch (error) {
    return apiError(error);
  }
}
