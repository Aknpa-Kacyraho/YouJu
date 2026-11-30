import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { normalizeRoomCode } from "@/platform/rooms/codes";
import { roomCodeSchema } from "@/platform/rooms/schemas";
import { GAME_LIMITS } from "@/platform/engine/constants";
import { rematchRoomGame } from "@/platform/engine/rematch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const { code: rawCode } = await context.params;
    roomCodeSchema.parse(rawCode);
    // 与 service 使用同一规范形式，避免大小写/连字符绕过每房间限额。
    const code = normalizeRoomCode(rawCode);

    const limit = consumeRateLimit(
      `game:rematch:${current.user.id}:${code}`,
      GAME_LIMITS.rematchPerMinute,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "再来一局过于频繁");
    }

    const result = await rematchRoomGame({
      roomCode: code,
      hostUserId: current.user.id,
    });

    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/rematch", handlePost);
