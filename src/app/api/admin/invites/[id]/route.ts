import { apiError, apiOk } from "@/lib/api";
import { requireAdmin } from "@/platform/auth/guards";
import { getInvite } from "@/platform/invites/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireAdmin(request.headers);
    const { id } = await context.params;
    return apiOk({ invite: await getInvite(id) });
  } catch (error) {
    return apiError(error);
  }
}
