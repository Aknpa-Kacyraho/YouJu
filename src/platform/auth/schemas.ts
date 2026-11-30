import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z.string().min(10).max(128);
export const displayNameSchema = z
  .string()
  .trim()
  .min(2)
  .max(16)
  .regex(/^[\p{L}\p{N}_\-\s]+$/u, "昵称包含不支持的字符");
export const inviteCodeSchema = z.string().trim().min(4).max(32);

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: displayNameSchema,
  inviteCode: inviteCodeSchema,
});

export const guestSchema = z.object({
  name: displayNameSchema,
});

export const inviteCreateSchema = z.object({
  maxUses: z.number().int().min(1).max(100),
  expiresAt: z.string().datetime().optional().nullable(),
  note: z.string().trim().max(200).optional().nullable(),
});

export const userStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export const userRoleSchema = z.object({
  role: z.enum(["PLAYER", "ADMIN"]),
});

export const adminUserListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().min(1).max(512).optional(),
  q: z.string().trim().max(100).optional(),
  role: z.enum(["PLAYER", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export const revokeAllSessionsSchema = z.object({
  confirm: z.literal(true),
});
