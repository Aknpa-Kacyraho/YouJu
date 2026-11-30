import { z } from "zod";
import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { listPersistentGameDefinitions } from "@/games/persistent-registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function configSchemaFor(
  definition: ReturnType<typeof listPersistentGameDefinitions>[number],
): unknown {
  try {
    return z.toJSONSchema(definition.configSchema);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:games:types:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const games = listPersistentGameDefinitions().map((definition) => ({
      id: definition.meta.id,
      name: definition.meta.name,
      description: definition.meta.description,
      players: definition.meta.players,
      internal: definition.meta.tags.includes("internal"),
      cycleDefaults: definition.cycleDefaults,
      configSchema: configSchemaFor(definition),
    }));

    return apiOk({ games });
  } catch (error) {
    return apiError(error);
  }
}
