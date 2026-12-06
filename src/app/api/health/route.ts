import { logger } from "@/lib/logger";
import { requestIdFromHeaders } from "@/lib/request-id";
import {
  checkDatabase,
  SETTLING_STALE_MS,
} from "@/platform/db/health";
import { maybeRunGameCleanup } from "@/platform/engine/game-cleanup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const startedAt = Date.now();

export async function GET(request?: Request) {
  maybeRunGameCleanup();
  const requestStartedAt = performance.now();
  const requestId = requestIdFromHeaders(request?.headers ?? new Headers());
  const db = await checkDatabase();
  const migrations = db.migrations ?? {
    ok: false,
    applied: 0,
    latest: null as string | null,
    unfinished: 0,
  };
  const settling = db.settling ?? {
    ok: false,
    active: 0,
    stale: 0,
    staleThresholdMs: SETTLING_STALE_MS,
  };

  const warnings: string[] = [];
  if (!db.ok) {
    warnings.push("DB_UNAVAILABLE");
  } else {
    if (!migrations.ok) {
      warnings.push("MIGRATION_UNAVAILABLE");
    } else if (migrations.unfinished > 0) {
      warnings.push("MIGRATION_UNFINISHED");
    }

    if (!settling.ok) {
      warnings.push("SETTLING_UNAVAILABLE");
    } else if (settling.stale > 0) {
      warnings.push("SETTLING_STALE");
    }
  }

  const ok =
    db.ok &&
    migrations.ok &&
    migrations.unfinished === 0 &&
    settling.ok;
  const status = ok ? (settling.stale > 0 ? "degraded" : "ok") : "degraded";

  if (settling.ok && settling.stale > 0) {
    logger.warn("health_degraded", {
      requestId,
      route: "/api/health",
      method: "GET",
      count: settling.stale,
    });
  }

  const body = {
    ok,
    data: {
      status,
      db: {
        ok: db.ok,
        latencyMs: db.latencyMs,
      },
      migrations,
      settling,
      warnings,
      version: "0.1.0",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      latencyMs: Math.round(performance.now() - requestStartedAt),
    },
  };

  return Response.json(body, {
    status: ok ? 200 : 503,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
