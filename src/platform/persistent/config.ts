import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertJsonSerializable } from "@/games/shared/json";
import type {
  AnyPersistentGameDefinition,
  PersistentCycleDefaults,
} from "@/games/persistent-contract";

export interface CycleOverride {
  totalDays?: number;
  submissionDurationMs?: number;
  timezone?: string;
  firstDayOpensAt?: string;
}

export interface ResolvedCycle {
  cycle: PersistentCycleDefaults & { firstDayOpensAt: string };
  opensAt: Date;
  closesAt: Date;
}

const MIN_SUBMISSION_DURATION_MS = 60_000;
const MAX_SUBMISSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TOTAL_DAYS = 365;

const storedCycleSchema = z.object({
  totalDays: z.number().int().min(1).max(MAX_TOTAL_DAYS),
  submissionDurationMs: z
    .number()
    .int()
    .min(MIN_SUBMISSION_DURATION_MS)
    .max(MAX_SUBMISSION_DURATION_MS),
  timezone: z.string().trim().min(1).max(64),
  firstDayOpensAt: z.string().trim().min(1).max(64),
});

export type StoredCycleConfig = z.infer<typeof storedCycleSchema>;

/**
 * 结算读取创建时固化的周期配置；下一天只使用 submissionDurationMs，
 * 不按 dayNumber 推算真实时间。
 */
export function readStoredCycleConfig(config: unknown): StoredCycleConfig {
  const parsed = z
    .object({ cycle: storedCycleSchema })
    .passthrough()
    .safeParse(config);
  if (!parsed.success) {
    throw new AppError(
      "DAY_STATE_CONFLICT",
      409,
      "游戏周期配置不可用，无法结算",
    );
  }
  return parsed.data.cycle;
}

function requireInteger(
  name: string,
  value: number,
  min: number,
  max: number,
): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new AppError(
      "VALIDATION_FAILED",
      400,
      `${name} 必须是 ${min}～${max} 的整数`,
    );
  }
  return value;
}

function validateTimezone(timezone: string): string {
  const trimmed = timezone.trim();
  if (!trimmed) {
    throw new AppError("VALIDATION_FAILED", 400, "timezone 不能为空");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed }).format();
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "timezone 不是合法 IANA 时区");
  }
  return trimmed;
}

function parseFirstDayOpensAt(
  value: string | undefined,
  now: number,
): Date {
  if (value === undefined) return new Date(now);
  // 要求显式偏移，避免本地时间/DST 歧义。
  if (!/(?:Z|[+-]\d{2}:\d{2})$/u.test(value.trim())) {
    throw new AppError(
      "VALIDATION_FAILED",
      400,
      "firstDayOpensAt 必须带明确时区偏移",
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(
      "VALIDATION_FAILED",
      400,
      "firstDayOpensAt 不是合法 ISO-8601 时间",
    );
  }
  return parsed;
}

export function resolveCycleConfig(
  definition: AnyPersistentGameDefinition,
  override: CycleOverride | undefined,
  now: number,
): ResolvedCycle {
  const defaults = definition.cycleDefaults;
  const totalDays = requireInteger(
    "totalDays",
    override?.totalDays ?? defaults.totalDays,
    1,
    MAX_TOTAL_DAYS,
  );
  const submissionDurationMs = requireInteger(
    "submissionDurationMs",
    override?.submissionDurationMs ?? defaults.submissionDurationMs,
    MIN_SUBMISSION_DURATION_MS,
    MAX_SUBMISSION_DURATION_MS,
  );
  const timezone = validateTimezone(
    override?.timezone ?? defaults.timezone,
  );
  const opensAt = parseFirstDayOpensAt(
    override?.firstDayOpensAt ?? defaults.firstDayOpensAt,
    now,
  );
  const closesAt = new Date(opensAt.getTime() + submissionDurationMs);

  if (!Number.isFinite(closesAt.getTime())) {
    throw new AppError("VALIDATION_FAILED", 400, "周期时间不合法");
  }

  const cycle = {
    totalDays,
    submissionDurationMs,
    timezone,
    firstDayOpensAt: opensAt.toISOString(),
  } satisfies PersistentCycleDefaults & { firstDayOpensAt: string };

  try {
    assertJsonSerializable(cycle);
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "周期配置不可序列化");
  }

  return { cycle, opensAt, closesAt };
}
