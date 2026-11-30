import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { applyGameAction } from "@/platform/engine/game-action";
import { GAME_LIMITS } from "@/platform/engine/constants";
import {
  assertPayloadSize,
  gameActionSchema,
  gameIdSchema,
} from "@/platform/engine/schemas";
import { isJsonValue } from "@/games/shared/json";
import type { JsonObject } from "@/games/shared/json";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    assertSameOrigin(request);
    assertPayloadSize(request);
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);

    const limit = consumeRateLimit(
      `game:action:${current.user.id}:${gameId}`,
      GAME_LIMITS.actionsPer10Seconds,
      10_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "操作过于频繁");
    }

    const body = gameActionSchema.parse(await request.json());
    if (!isJsonValue(body.payload)) {
      throw new AppError("VALIDATION_FAILED", 400, "行动参数不可序列化");
    }

    const result = await applyGameAction(gameId, {
      actionId: body.actionId,
      type: body.type,
      payload: body.payload as JsonObject,
      actorId: current.user.id,
    });

    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/games/[gameId]/actions", handlePost);
