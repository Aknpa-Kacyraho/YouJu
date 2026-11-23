import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { inviteCreateSchema } from "@/platform/auth/schemas";
import { createInvite, listInvites } from "@/platform/invites/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireAdmin(request.headers);
    return apiOk({ invites: await listInvites() });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const body = inviteCreateSchema.parse(await request.json());

    const invite = await createInvite(current.user.id, {
      maxUses: body.maxUses,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      note: body.note ?? null,
    });

    return apiOk({ invite });
  } catch (error) {
    return apiError(error);
  }
}
