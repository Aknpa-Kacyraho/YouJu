import { z } from "zod";

export const FEEDBACK_TYPES = ["BUG", "IDEA", "OTHER", "FUN"] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export const FUN_RATINGS = ["GOOD", "OK", "BAD"] as const;
export type FunRating = (typeof FUN_RATINGS)[number];

const identifier = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._:-]+$/, "标识包含不支持的字符");

export const feedbackCreateSchema = z
  .object({
    // 客户端为一次提交生成的幂等键；重试时复用，避免响应丢失后重复写入。
    requestId: z
      .string()
      .trim()
      .min(8)
      .max(64)
      .regex(/^[A-Za-z0-9._:-]+$/, "请求标识包含不支持的字符")
      .optional(),
    type: z.enum(FEEDBACK_TYPES),
    body: z
      .string()
      .trim()
      .min(1, "反馈不能为空")
      .max(1000, "反馈不能超过 1000 个字符")
      .refine(
        (value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value),
        "反馈包含非法控制字符",
      ),
    gameType: identifier.optional(),
    gameId: identifier.optional(),
    roomCode: z.string().trim().min(4).max(16).optional(),
    pagePath: z.string().trim().max(200).regex(/^\//).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === "FUN") {
      if (!FUN_RATINGS.includes(value.body as FunRating)) {
        ctx.addIssue({
          code: "custom",
          path: ["body"],
          message: "赛后评价取值不合法",
        });
      }
      return;
    }
    if (value.body.length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["body"],
        message: "反馈至少 10 个字符",
      });
    }
  });

export const feedbackListSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().trim().min(1).max(64).optional(),
});

export type FeedbackCreateInput = z.infer<typeof feedbackCreateSchema>;
export type FeedbackListInput = z.infer<typeof feedbackListSchema>;
