import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { revokeInvite } from "@/platform/invites/service";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:invites:revoke:${current.user.id}`,
      20,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { id } = await context.params;
    await revokeInvite(current.user.id, id);
    return apiOk({ revoked: true });
  } catch (error) {
    return apiError(error);
  }
}
