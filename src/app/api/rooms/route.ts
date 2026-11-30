import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { createRoom } from "@/platform/rooms/service";
import { createRoomSchema } from "@/platform/rooms/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const ip = getClientIp(request);

    const perIp = consumeRateLimit(`room:create:ip:${ip}`, 5, 60 * 60_000);
    if (!perIp.allowed) {
      return apiRateLimited(perIp.retryAfterSeconds, "创建房间过于频繁");
    }

    const perUser = consumeRateLimit(
      `room:create:user:${current.user.id}`,
      5,
      60 * 60_000,
    );
    if (!perUser.allowed) {
      return apiRateLimited(perUser.retryAfterSeconds, "创建房间过于频繁");
    }

    const body = createRoomSchema.parse(await request.json());
    const room = await createRoom(current.user.id, body);
    return apiOk({ room });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging("/api/rooms", handlePost);
