import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { roomCodeSchema } from "@/platform/rooms/schemas";
import { startRoomGame } from "@/platform/engine/start-game";
import { GAME_LIMITS } from "@/platform/engine/constants";
import {
  assertPayloadSize,
  startGameSchema,
} from "@/platform/engine/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    assertPayloadSize(request);
    const current = await requireUser(request.headers);
    const { code } = await context.params;
    roomCodeSchema.parse(code);

    const limit = consumeRateLimit(
      `game:start:${current.user.id}:${code}`,
      GAME_LIMITS.startPerMinute,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "开始游戏过于频繁");
    }

    const body = startGameSchema.parse(await request.json());
    const result = await startRoomGame({
      roomCode: code,
      hostUserId: current.user.id,
      gameType: body.gameType,
      config: body.config,
    });

    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/start", handlePost);
