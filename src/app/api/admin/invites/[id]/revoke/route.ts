import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { revokeInvite } from "@/platform/invites/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const current = await requireAdmin(request.headers);
    const { id } = await context.params;
    await revokeInvite(current.user.id, id);
    return apiOk({ revoked: true });
  } catch (error) {
    return apiError(error);
  }
}
