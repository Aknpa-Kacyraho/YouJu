import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { forfeitGame } from "@/platform/engine/game-abandon";
import { GAME_LIMITS } from "@/platform/engine/constants";
import { gameIdSchema } from "@/platform/engine/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `game:forfeit:${current.user.id}:${gameId}`,
      GAME_LIMITS.rematchPerMinute,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "操作过于频繁");
    }

    const result = await forfeitGame(gameId, current.user.id);
    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/games/[gameId]/forfeit", handlePost);
