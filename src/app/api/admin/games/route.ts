import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { listAdminGames } from "@/platform/persistent/admin-games";
import {
  adminGameListQuerySchema,
  assertAdminGamePayloadSize,
  createPersistentGameSchema,
} from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:games:list:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = adminGameListQuerySchema.parse({
      cursor: url.searchParams.get("cursor") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });
    return apiOk(await listAdminGames(query));
  } catch (error) {
    return apiError(error);
  }
}

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    assertAdminGamePayloadSize(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:games:create:${current.user.id}`,
      5,
      60 * 60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "创建长期游戏过于频繁");
    }

    const body = createPersistentGameSchema.parse(await request.json());
    const game = await createPersistentGame({
      adminId: current.user.id,
      gameType: body.gameType,
      participants: body.participants,
      config: body.config,
      cycle: body.cycle,
      requestId: body.requestId,
    });

    return apiOk({ game });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/admin/games", handlePost);
