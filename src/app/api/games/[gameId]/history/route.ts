import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireRegistered } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { getPersistentPublicHistory } from "@/platform/persistent/player-view";
import {
  adminGameIdSchema,
  persistentHistoryQuerySchema,
} from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    const current = await requireRegistered(request.headers);
    const { gameId } = await context.params;
    adminGameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `persistent:history:${current.user.id}:${gameId}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = persistentHistoryQuerySchema.parse({
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    const history = await getPersistentPublicHistory({
      gameId,
      userId: current.user.id,
      cursor: query.cursor,
      limit: query.limit,
    });
    return apiOk({ history });
  } catch (error) {
    return apiError(error);
  }
}
