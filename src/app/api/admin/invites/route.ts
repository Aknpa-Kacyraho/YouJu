import { apiError, apiOk, apiRateLimited } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { inviteCreateSchema } from "@/platform/auth/schemas";
import { createInvite, getInvite, listInvites } from "@/platform/invites/service";
import { consumeRateLimit } from "@/platform/rate-limit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:invites:list:${current.user.id}`,
      60,
      60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds);
    }

    return apiOk({ invites: await listInvites() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const limit = consumeRateLimit(
      `admin:invites:create:${current.user.id}`,
      10,
      60 * 60_000,
    );
    if (!limit.allowed) {
      return apiRateLimited(limit.retryAfterSeconds, "创建邀请码过于频繁");
    }

    const body = inviteCreateSchema.parse(await request.json());

    const invite = await createInvite(current.user.id, {
      maxUses: body.maxUses,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      note: body.note ?? null,
    });

    return apiOk({ invite: await getInvite(invite.id) });
  } catch (error) {
    return apiError(error);
  }
}
