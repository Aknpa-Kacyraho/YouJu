import { apiError, apiOk } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { assertStudioSameOrigin } from "@/lib/request";
import { createMedia } from "@/lib/media";
import { assertStudioUploadRate } from "@/lib/studio-rate-limit";
import { withApiLogging } from "@/lib/with-api-logging";
import { requireStudioAdmin } from "@/platform/auth/studio-guards";
import { appendStudioAudit, readMediaStore } from "@/lib/site-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGet(request: Request) {
  try {
    await requireStudioAdmin(request.headers);
    const store = await readMediaStore();
    if (store.status === "invalid") {
      return apiError(new AppError("CONFLICT", 409, "media.json 已损坏"));
    }
    return apiOk({ items: store.items });
  } catch (error) {
    return apiError(error);
  }
}

async function handlePost(request: Request) {
  try {
    assertStudioSameOrigin(request);
    const current = await requireStudioAdmin(request.headers);
    assertStudioUploadRate(current.user.id);

    const rawLength = request.headers.get("content-length");
    const contentLength = rawLength === null ? null : Number(rawLength);
    if (contentLength !== null && !Number.isFinite(contentLength)) {
      return apiError(
        new AppError("VALIDATION_FAILED", 400, "无效的 Content-Length"),
      );
    }

    const item = await createMedia(
      request.body,
      contentLength,
      request.headers.get("content-type"),
    );
    await appendStudioAudit({
      action: "media.upload",
      actorId: current.user.id,
      entity: "media",
      slug: item.id,
    });
    return apiOk({ item });
  } catch (error) {
    return apiError(error);
  }
}

export const GET = withApiLogging("/studio/api/media", handleGet);
export const POST = withApiLogging("/studio/api/media", handlePost);
