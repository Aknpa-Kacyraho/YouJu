import { createHash, randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROLE, USER_STATUS } from "@/platform/auth/constants";
import { logger, safeError } from "@/lib/logger";
import { writeAdminAudit } from "@/platform/audit/log";
import { getPersistentGameDefinition } from "@/games/persistent-registry";
import { assertJsonSerializable } from "@/games/shared/json";
import type { PlayerRef } from "@/games/contract";
import type { CycleOverride } from "./config";
import { resolveCycleConfig } from "./config";

export interface ParticipantInput {
  userId: string;
  seat?: number;
}

export interface CreatePersistentGameInput {
  adminId: string;
  gameType: string;
  participants: ParticipantInput[];
  config?: unknown;
  cycle?: CycleOverride;
  requestId?: string;
  now?: number;
}

export interface CreatePersistentGameResult {
  gameId: string;
  dayNumber: number;
  opensAt: Date;
  closesAt: Date;
  participantCount: number;
}

interface NormalizedParticipant {
  userId: string;
  seat: number;
}

function normalizeParticipants(
  participants: readonly ParticipantInput[],
): NormalizedParticipant[] {
  if (participants.length === 0) {
    throw new AppError("VALIDATION_FAILED", 400, "参与者不能为空");
  }

  const hasSeats = participants.some((participant) => participant.seat !== undefined);
  const hasMissingSeats = participants.some(
    (participant) => participant.seat === undefined,
  );
  if (hasSeats && hasMissingSeats) {
    throw new AppError(
      "VALIDATION_FAILED",
      400,
      "参与者座位必须全部提供或全部省略",
    );
  }

  const seenUsers = new Set<string>();
  const seenSeats = new Set<number>();

  return participants.map((participant, index) => {
    const userId = participant.userId.trim();
    if (!userId) {
      throw new AppError("VALIDATION_FAILED", 400, "参与者 userId 不能为空");
    }
    if (seenUsers.has(userId)) {
      throw new AppError("VALIDATION_FAILED", 400, "参与者 userId 不能重复");
    }
    seenUsers.add(userId);

    const seat = participant.seat ?? index;
    if (!Number.isInteger(seat) || seat < 0) {
      throw new AppError("VALIDATION_FAILED", 400, "参与者 seat 必须是非负整数");
    }
    if (seenSeats.has(seat)) {
      throw new AppError("VALIDATION_FAILED", 400, "参与者 seat 不能重复");
    }
    seenSeats.add(seat);
    return { userId, seat };
  });
}

function parseGameConfig(
  definition: ReturnType<typeof getPersistentGameDefinition>,
  config: unknown,
): unknown {
  const parsed = definition.configSchema.safeParse(config ?? {});
  if (!parsed.success) {
    throw new AppError("VALIDATION_FAILED", 400, "游戏配置不合法", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.map(String),
        message: issue.message,
      })),
    });
  }
  try {
    assertJsonSerializable(parsed.data);
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "游戏配置不可序列化");
  }
  return parsed.data;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}

function createRequestHash(input: {
  gameType: string;
  participants: readonly NormalizedParticipant[];
  config: unknown;
  cycle: CycleOverride | undefined;
}): string {
  // 只固化管理员输入，不包含 now/opensAt 等由服务端解析的时间。
  const canonical = canonicalJson({
    gameType: input.gameType,
    participants: [...input.participants].sort(
      (left, right) =>
        left.seat - right.seat || left.userId.localeCompare(right.userId),
    ),
    config: input.config,
    cycle: input.cycle ?? null,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

async function findIdempotentCreate(input: {
  requestId: string;
  adminId: string;
  gameType: string;
  requestHash: string;
}): Promise<CreatePersistentGameResult | null> {
  const game = await prisma.game.findUnique({
    where: { id: input.requestId },
    select: {
      id: true,
      createdById: true,
      mode: true,
      gameType: true,
      config: true,
      players: { select: { userId: true, seat: true } },
      days: {
        orderBy: { dayNumber: "asc" },
        take: 1,
        select: { dayNumber: true, opensAt: true, closesAt: true },
      },
      _count: { select: { players: true } },
    },
  });
  if (!game) return null;

  const stored = game.config as
    | { request?: { id?: unknown; hash?: unknown } }
    | null;
  if (
    game.createdById !== input.adminId ||
    game.mode !== "PERSISTENT" ||
    game.gameType !== input.gameType ||
    stored?.request?.id !== input.requestId ||
    stored?.request?.hash !== input.requestHash
  ) {
    throw new AppError(
      "IDEMPOTENCY_CONFLICT",
      409,
      "requestId 已用于不同的创建请求",
    );
  }

  const day = game.days[0];
  if (!day) {
    throw new AppError("CONFLICT", 409, "已有游戏缺少首个 GameDay");
  }

  return {
    gameId: game.id,
    dayNumber: day.dayNumber,
    opensAt: day.opensAt ?? new Date(0),
    closesAt: day.closesAt ?? new Date(0),
    participantCount: game._count.players,
  };
}

export async function createPersistentGame(
  input: CreatePersistentGameInput,
): Promise<CreatePersistentGameResult> {
  const now = input.now ?? Date.now();
  const definition = (() => {
    try {
      return getPersistentGameDefinition(input.gameType);
    } catch {
      throw new AppError("NOT_FOUND", 404, "长期游戏类型不存在");
    }
  })();
  if (!definition.meta.modes.includes("persistent")) {
    throw new AppError("VALIDATION_FAILED", 400, "该游戏不是长期游戏");
  }

  const participants = normalizeParticipants(input.participants);
  if (
    participants.length < definition.meta.players.min ||
    participants.length > definition.meta.players.max
  ) {
    throw new AppError(
      "VALIDATION_FAILED",
      422,
      `该游戏需要 ${definition.meta.players.min}～${definition.meta.players.max} 名参与者`,
    );
  }

  if (
    input.requestId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
      input.requestId,
    )
  ) {
    throw new AppError("VALIDATION_FAILED", 400, "requestId 必须是 UUID");
  }

  const gameConfig = parseGameConfig(definition, input.config);
  const cycle = resolveCycleConfig(definition, input.cycle, now);
  const seed = randomUUID();
  const requestHash = input.requestId
    ? createRequestHash({
        gameType: input.gameType,
        participants,
        config: gameConfig,
        cycle: input.cycle,
      })
    : null;

  if (input.requestId && requestHash) {
    const replay = await findIdempotentCreate({
      requestId: input.requestId,
      adminId: input.adminId,
      gameType: input.gameType,
      requestHash,
    });
    if (replay) return replay;
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const admin = await tx.user.findUnique({
        where: { id: input.adminId },
        select: { id: true, role: true, status: true },
      });
      if (
        !admin ||
        admin.role !== ROLE.ADMIN ||
        admin.status !== USER_STATUS.ACTIVE
      ) {
        throw new AppError("FORBIDDEN", 403, "只有管理员可以创建长期游戏");
      }

      const users = await tx.user.findMany({
        where: { id: { in: participants.map((participant) => participant.userId) } },
        select: {
          id: true,
          name: true,
          status: true,
          isAnonymous: true,
        },
      });
      const userById = new Map(users.map((user) => [user.id, user]));
      for (const participant of participants) {
        const user = userById.get(participant.userId);
        if (!user) {
          throw new AppError("VALIDATION_FAILED", 400, "参与者不存在");
        }
        if (user.status !== USER_STATUS.ACTIVE) {
          throw new AppError("VALIDATION_FAILED", 400, "参与者状态不可用");
        }
        if (user.isAnonymous) {
          throw new AppError("VALIDATION_FAILED", 400, "长期游戏参与者必须注册");
        }
      }

      const playerRefs: PlayerRef[] = participants
        .map((participant) => {
          const user = userById.get(participant.userId)!;
          return {
            userId: participant.userId,
            seat: participant.seat,
            displayName: user.name,
          };
        })
        .sort((left, right) => left.seat - right.seat);

      let state: unknown;
      try {
        state = definition.create({
          mode: "persistent",
          players: playerRefs,
          config: gameConfig,
          seed,
          now,
        });
        assertJsonSerializable(state);
      } catch (error) {
        if (error instanceof AppError) throw error;
        logger.error("persistent_game_create_failed", {
          gameType: definition.meta.id,
          ...safeError(error),
        });
        throw new AppError("INTERNAL", 500, "长期游戏初始化失败");
      }

      const runtime = definition.runtimeStatus(state);
      if (runtime.finished) {
        throw new AppError("INTERNAL", 500, "长期游戏初始状态已结束");
      }

      const storedConfig = {
        cycle: cycle.cycle,
        game: gameConfig,
        rulesVersion: definition.rulesVersion,
        ...(input.requestId && requestHash
          ? { request: { id: input.requestId, hash: requestHash } }
          : {}),
      };
      assertJsonSerializable(storedConfig);

      const game = await tx.game.create({
        data: {
          ...(input.requestId ? { id: input.requestId } : {}),
          gameType: input.gameType,
          mode: "PERSISTENT",
          status: "ACTIVE",
          state: state as Prisma.InputJsonValue,
          schemaVersion: definition.stateVersion,
          revision: 0,
          seed,
          config: storedConfig as Prisma.InputJsonValue,
          phase: runtime.phase,
          deadlineAt: cycle.closesAt,
          createdById: input.adminId,
          players: {
            create: playerRefs.map((player) => ({
              userId: player.userId,
              seat: player.seat,
              displayName: player.displayName,
              isAnonymous: false,
            })),
          },
        },
      });

      const day = await tx.gameDay.create({
        data: {
          gameId: game.id,
          dayNumber: 1,
          status: "OPEN",
          opensAt: cycle.opensAt,
          closesAt: cycle.closesAt,
        },
      });

      await writeAdminAudit(
        {
          actorId: input.adminId,
          action: "PERSISTENT_GAME_CREATED",
          targetType: "Game",
          targetId: game.id,
          detail: {
            gameType: input.gameType,
            participantCount: participants.length,
            dayNumber: day.dayNumber,
            opensAt: cycle.opensAt.toISOString(),
            closesAt: cycle.closesAt.toISOString(),
            totalDays: cycle.cycle.totalDays,
            timezone: cycle.cycle.timezone,
            requestId: input.requestId ?? null,
          },
        },
        tx,
      );

      return {
        gameId: game.id,
        dayNumber: day.dayNumber,
        opensAt: cycle.opensAt,
        closesAt: cycle.closesAt,
        participantCount: participants.length,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if ((error as { code?: string }).code === "P2002") {
      if (input.requestId && requestHash) {
        const replay = await findIdempotentCreate({
          requestId: input.requestId,
          adminId: input.adminId,
          gameType: input.gameType,
          requestHash,
        });
        if (replay) return replay;
      }
      throw new AppError("CONFLICT", 409, "参与者或游戏数据冲突");
    }
    throw error;
  }
}
