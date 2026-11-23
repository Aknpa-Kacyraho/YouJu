import { checkDatabase } from "@/platform/db/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const startedAt = Date.now();

export async function GET() {
  const db = await checkDatabase();
  const body = {
    ok: db.ok,
    data: {
      status: db.ok ? "ok" : "degraded",
      db,
      version: "0.1.0",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    },
  };

  return Response.json(body, {
    status: db.ok ? 200 : 503,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
