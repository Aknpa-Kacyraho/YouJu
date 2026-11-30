import { z } from "zod";
import { AppError } from "@/lib/errors";
import { GAME_LIMITS } from "./constants";

const identifier = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._:-]+$/, "标识包含不支持的字符");

export const gameIdSchema = identifier;

export const startGameSchema = z.object({
  gameType: identifier,
  config: z.unknown().optional(),
});

export const gameActionSchema = z.object({
  actionId: identifier,
  type: identifier,
  payload: z.record(z.string(), z.unknown()).default({}),
});

export function assertPayloadSize(request: Request): void {
  const length = request.headers.get("content-length");
  if (length === null) return;
  const bytes = Number(length);
  if (!Number.isFinite(bytes) || bytes < 0) return;
  if (bytes > GAME_LIMITS.maxPayloadBytes) {
    throw new AppError("PAYLOAD_TOO_LARGE", 413, "请求体过大");
  }
}
