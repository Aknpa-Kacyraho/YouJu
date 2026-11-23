import { z } from "zod";
import { ROOM_LIMITS } from "./constants";

export const createRoomSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(ROOM_LIMITS.maxNameLength)
    .regex(/^[\p{L}\p{N}\s_\-·]+$/u, "房间名称包含不支持的字符"),
  maxPlayers: z
    .number()
    .int()
    .min(ROOM_LIMITS.minPlayers)
    .max(ROOM_LIMITS.maxPlayers)
    .default(8),
});

export const roomCodeSchema = z.string().trim().min(4).max(16);

export const messageBodySchema = z.object({
  body: z
    .string()
    .trim()
    .min(1)
    .max(ROOM_LIMITS.maxMessageLength)
    .refine(
      (value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value),
      "消息包含非法控制字符",
    ),
});

export const messageQuerySchema = z.object({
  before: z.string().min(1).max(64).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ROOM_LIMITS.messagePageSize)
    .optional(),
});
