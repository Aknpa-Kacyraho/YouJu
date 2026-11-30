import { AppError } from "@/lib/errors";
import { apiError, apiOk } from "@/lib/api";
import { assertStudioSameOrigin } from "@/lib/request";
import { deleteMedia } from "@/lib/media";
import { findMediaReferences } from "@/lib/media-references";
import { assertStudioWriteRate } from "@/lib/studio-rate-limit";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireStudioAdmin } from "@/platform/auth/studio-guards";
import {
  appendStudioAudit,
  readGames,
  readMusic,
} from "@/lib/site-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleDelete(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertStudioSameOrigin(request);
    const current = await requireStudioAdmin(request.headers);
    assertStudioWriteRate(current.user.id);
    const { id } = await context.params;

    const [games, music] = await Promise.all([readGames(), readMusic()]);
    const references = findMediaReferences(id, games, music);
    if (references.length > 0) {
      throw new AppError(
        "CONFLICT",
        409,
        "此图片正在被内容使用，请先修改对应内容",
        { references },
      );
    }

    const item = await deleteMedia(id);
    await appendStudioAudit({
      action: "media.delete",
      actorId: current.user.id,
      entity: "media",
      slug: item.id,
    });
    return apiOk({ item });
  } catch (error) {
    return apiError(error);
  }
}

export const DELETE = withApiLogging(
  "/studio/api/media/[id]",
  handleDelete,
);
