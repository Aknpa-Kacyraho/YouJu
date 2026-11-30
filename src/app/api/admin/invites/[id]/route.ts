import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { getInvite } from "@/platform/invites/service";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:invites:view:${current.user.id}`,
      120,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { id } = await context.params;
    return apiOk({ invite: await getInvite(id) });
  } catch (error) {
    return apiError(error);
  }
}
