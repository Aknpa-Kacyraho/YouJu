import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { getGameView } from "@/platform/engine/game-view";
import { GAME_LIMITS } from "@/platform/engine/constants";
import { gameHub } from "@/platform/realtime/game-hub";
import { gameIdSchema } from "@/platform/engine/schemas";
import {
  getPersistentGameMode,
  getPersistentPlayerView,
} from "@/platform/persistent/player-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);
    const mode = await getPersistentGameMode(gameId);

    if (mode === "PERSISTENT") {
      if (current.user.isAnonymous) {
        throw new AppError("REGISTERED_ONLY", 403, "长期游戏需要注册账号");
      }
      const limit = consumeRateLimit(
        `persistent:view:${current.user.id}:${gameId}`,
        GAME_LIMITS.viewPerMinute,
        60_000,
      );
      if (!limit.allowed) {
        return apiRateLimited(limit.retryAfterSeconds);
      }
      const game = await getPersistentPlayerView(gameId, current.user.id);
      return apiOk({ game });
    }

    // QUICK：保持 P2-B 原有响应、权限与刷新行为。
    const limit = consumeRateLimit(
      `game:view:${current.user.id}:${gameId}`,
      GAME_LIMITS.viewPerMinute,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const game = await getGameView(gameId, current.user.id);
    // 轮询式对局没有 SSE；读取成功即视为在线，供生命周期清理判断。
    gameHub.touchPresence(gameId, current.user.id);
    return apiOk({ game });
  } catch (error) {
    return apiError(error);
  }
}
