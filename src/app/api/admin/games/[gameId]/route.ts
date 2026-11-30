import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { getAdminGameView } from "@/platform/persistent/day-service";
import { adminGameIdSchema } from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    const current = await requireAdmin(request.headers);
    const { gameId } = await context.params;
    adminGameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `admin:games:view:${current.user.id}:${gameId}`,
      120,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    return apiOk({ game: await getAdminGameView(gameId) });
  } catch (error) {
    return apiError(error);
  }
}
