import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireUser } from "@/platform/auth/guards";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";
import { getMessages, postMessage } from "@/platform/rooms/service";
import {
  messageBodySchema,
  messageQuerySchema,
  roomCodeSchema,
} from "@/platform/rooms/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const current = await requireUser(request.headers);
    const { code } = await context.params;
    roomCodeSchema.parse(code);

    const limit = consumeRateLimit(
      `room:messages:read:${current.user.id}:${code}`,
      120,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    const url = new URL(request.url);
    const query = messageQuerySchema.parse({
      before: url.searchParams.get("before") ?? undefined,
      limit: url.searchParams.get("limit") ?? undefined,
    });

    const page = await getMessages(code, current.user.id, query);
    return apiOk(page);
  } catch (error) {
    return apiError(error);
  }
}

async function handlePost(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireUser(request.headers);
    const { code } = await context.params;
    roomCodeSchema.parse(code);

    const limit = consumeRateLimit(
      `room:chat:${current.user.id}:${code}`,
      5,
      10_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "发送消息过于频繁");
    }

    const body = messageBodySchema.parse(await request.json());
    const message = await postMessage(code, current.user.id, body.body);
    return apiOk({ message });
  } catch (error) {
    return apiError(error);
  }
}

export const POST = withApiLogging<{
  params: Promise<{ code: string }>;
}>("/api/rooms/[code]/messages", handlePost);
