import { z } from "zod";
import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { kickMember } from "@/platform/rooms/service";
import { roomCodeSchema } from "@/platform/rooms/schemas";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const kickBodySchema = z.object({
  userId: z.string().min(1).max(64),
});

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const limit = consumeRateLimit(
      `room:kick:${current.user.id}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const { code } = await context.params;
    roomCodeSchema.parse(code);
    const body = kickBodySchema.parse(await request.json());
    const result = await kickMember(code, current.user.id, body.userId);
    return apiOk(result);
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/kick", handlePost);
