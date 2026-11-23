import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit, getClientIp } from "@/platform/rate-limit/limiter";
import { getRoomView } from "@/platform/rooms/service";
import { roomCodeSchema } from "@/platform/rooms/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const current = await requireUser(request.headers);
    const ip = getClientIp(request);
    const limit = consumeRateLimit(`room:view:ip:${ip}`, 60, 60_000);
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { code } = await context.params;
    roomCodeSchema.parse(code);
    const room = await getRoomView(code, current.user.id);
    return apiOk({ room });
  } catch (error) {
    return apiError(error);
  }
}
