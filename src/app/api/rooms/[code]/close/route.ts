import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { closeRoom } from "@/platform/rooms/service";
import { roomCodeSchema } from "@/platform/rooms/schemas";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `room:close:${current.user.id}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { code } = await context.params;
    roomCodeSchema.parse(code);
    const room = await closeRoom(code, current.user.id);
    return apiOk({ room });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/close", handlePost);
