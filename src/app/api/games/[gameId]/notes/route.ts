import { z } from "zod";
import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { gameIdSchema } from "@/platform/engine/schemas";
import {
  listReverseNotes,
  saveReverseNote,
} from "@/games/reverse-tavern/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  body: z.string().trim().min(1).max(100),
});

async function handleGet(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);
    const limit = consumeRateLimit(
      `game:notes:read:${current.user.id}:${gameId}`,
      120,
      60_000,
    );
    if (!limit.allowed) return apiRateLimited(limit.retryAfterSeconds);

    return apiOk(await listReverseNotes(gameId, current.user.id));
  } catch (error) {
    return apiError(error);
  }
}

async function handlePost(
  request: Request,
  context: { params: Promise<{ gameId: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const { gameId } = await context.params;
    gameIdSchema.parse(gameId);
    const limit = consumeRateLimit(
      `game:notes:write:${current.user.id}:${gameId}`,
      30,
      60_000,
    );
    if (!limit.allowed) return apiRateLimited(limit.retryAfterSeconds);
    const body = bodySchema.parse(await request.json());

    return apiOk(
      await saveReverseNote({
        gameId,
        userId: current.user.id,
        body: body.body,
      }),
    );
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/games/[gameId]/notes", handleGet);

export const POST = withApiLogging<{
  params: Promise<{ gameId: string }>;
}>("/api/games/[gameId]/notes", handlePost);
