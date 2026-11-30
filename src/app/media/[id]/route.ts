import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { mediaPath, readMediaStoreOrThrow } from "@/lib/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEDIA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!MEDIA_ID.test(id)) {
    return new Response("Not found", { status: 404 });
  }

  let item;
  try {
    const items = await readMediaStoreOrThrow();
    item = items.find((candidate) => candidate.id === id);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!item) return new Response("Not found", { status: 404 });

  const file = mediaPath(item);
  let info;
  try {
    info = await stat(file);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!info.isFile()) return new Response("Not found", { status: 404 });

  const stream = Readable.toWeb(createReadStream(file));
  return new Response(stream as ReadableStream, {
    headers: {
      "Content-Type": item.mime,
      "Content-Length": String(info.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-site",
    },
  });
}
