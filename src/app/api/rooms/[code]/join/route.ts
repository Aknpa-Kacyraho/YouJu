import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { joinRoom } from "@/platform/rooms/service";
import { roomCodeSchema } from "@/platform/rooms/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const ip = getClientIp(request);

    const perIp = consumeRateLimit(`room:join:ip:${ip}`, 30, 60_000);
    if (!perIp.allowed) {
      return apiRateLimited(perIp.retryAfterSeconds);
    }
    const perUser = consumeRateLimit(
      `room:join:user:${current.user.id}`,
      20,
      60_000,
    );
    if (!perUser.allowed) {
      return apiRateLimited(perUser.retryAfterSeconds);
    }

    const { code } = await context.params;
    roomCodeSchema.parse(code);
    const result = await joinRoom(code, current.user.id);
    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/join", handlePost);
