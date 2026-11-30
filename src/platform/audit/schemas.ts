import { z } from "zod";

export const adminAuditListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().min(1).max(512).optional(),
  action: z
    .string()
    .trim()
    .regex(/^[A-Z_]{1,64}$/, "审计动作格式不合法")
    .optional(),
});
