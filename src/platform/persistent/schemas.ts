import { z } from "zod";
import { AppError } from "@/lib/errors";
import { GAME_LIMITS } from "@/platform/engine/constants";

const participantSchema = z.object({
  userId: z.string().trim().min(1).max(64),
  seat: z.number().int().min(0).max(1000).optional(),
});

const cycleSchema = z
  .object({
    totalDays: z.number().int().min(1).max(365).optional(),
    submissionDurationMs: z
      .number()
      .int()
      .min(60_000)
      .max(30 * 24 * 60 * 60 * 1000)
      .optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    firstDayOpensAt: z.string().trim().min(1).max(64).optional(),
  })
  .strict();

export const createPersistentGameSchema = z.object({
  gameType: z.string().trim().min(1).max(64),
  participants: z.array(participantSchema).min(1).max(20),
  config: z.unknown().optional(),
  cycle: cycleSchema.optional(),
  requestId: z.uuid().optional(),
});

export const adminGameListQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminGameIdSchema = z.string().trim().min(1).max(64);

export const adminDayNumberSchema = z.coerce.number().int().min(1).max(10_000);

export const settleDaySchema = z
  .object({
    settleAttemptId: z
      .string()
      .trim()
      .regex(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu,
        "settleAttemptId 必须是 UUID",
      ),
    previewHash: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{64}$/u, "previewHash 必须是 SHA-256 十六进制"),
  })
  .strict();

export const rollbackDaySchema = z
  .object({
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const submitPersistentSchema = z.object({
  dayNumber: z.number().int().min(1).max(10_000),
  requestId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9._:-]+$/, "requestId 包含不支持的字符"),
  expectedRevision: z.number().int().min(0).max(100_000),
  payload: z.unknown(),
});

export const submissionHistoryQuerySchema = z.object({
  dayNumber: z.coerce.number().int().min(1).max(10_000).optional(),
  cursor: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const persistentHistoryQuerySchema = z.object({
  cursor: z.coerce.number().int().min(1).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function assertAdminGamePayloadSize(request: Request): void {
  const length = request.headers.get("content-length");
  if (length === null) return;
  const bytes = Number(length);
  if (!Number.isFinite(bytes) || bytes < 0) return;
  if (bytes > GAME_LIMITS.maxPayloadBytes) {
    throw new AppError("PAYLOAD_TOO_LARGE", 413, "请求体过大");
  }
}
