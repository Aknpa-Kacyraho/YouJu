import { z } from "zod";
import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { adminEndGame } from "@/platform/engine/admin-end-game";
import { adminGameIdSchema } from "@/platform/persistent/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  reason: z.string().trim().min(2).max(200),
});

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const { gameId } = await context.params;
    adminGameIdSchema.parse(gameId);
    const body = bodySchema.parse(await request.json());

    const limit = consumeRateLimit(
      `admin:games:end:${current.user.id}:${gameId}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const result = await adminEndGame({
      adminId: current.user.id,
      gameId,
      reason: body.reason,
    });
    return apiOk({ result });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/admin/games/[gameId]/end", handlePost);
