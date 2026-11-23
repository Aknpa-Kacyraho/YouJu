import { apiError, apiOk } from "@/lib/api";
import { assertSameOrigin } from "@/lib/request";
import { requireAdmin } from "@/platform/auth/guards";
import { deleteMessageAsAdmin } from "@/platform/rooms/service";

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
    await deleteMessageAsAdmin(current.user.id, id);
    return apiOk({ deleted: true, messageId: id });
  } catch (error) {
    return apiError(error);
  }
}
