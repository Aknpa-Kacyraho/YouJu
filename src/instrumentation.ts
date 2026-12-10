import type { Instrumentation } from "next";
import { logger, safeError } from "@/lib/logger";
import { normalizeRequestId } from "@/lib/request-id";

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | null {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return normalizeRequestId(value ?? null);
}

export async function register(): Promise<void> {
  if (process.env["NEXT_RUNTIME"] !== "nodejs") return;

  const { ensureDatabaseConfigured } = await import("@/platform/db/client");
  await ensureDatabaseConfigured();

  const { recoverSettlingDays } = await import(
    "@/platform/persistent/settlement/recovery"
  );
  await recoverSettlingDays();

  const { startGameCleanup } = await import("@/platform/engine/game-cleanup");
  startGameCleanup();

  const { startRoomRetention } = await import("@/platform/rooms/retention");
  startRoomRetention();

  const { startGuestRetention } = await import(
    "@/platform/auth/guest-retention"
  );
  startGuestRetention();
}

/**
 * Next 捕获到的未处理服务端错误。只记录安全字段，不读取 Cookie/body。
 * request.path 可能带 query，先截断，避免记录 query 中的敏感值。
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const routePath = context.routePath || request.path.split("?")[0] || "/";
  logger.error("unhandled_request_error", {
    requestId: headerValue(request.headers, "x-request-id"),
    route: routePath,
    method: request.method,
    ...safeError(error),
  });
};
