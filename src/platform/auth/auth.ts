import "dotenv/config";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { anonymous, twoFactor } from "better-auth/plugins";
import { prisma } from "../db/client";
import { runGuestLinkMigration } from "./guest-migration";
import { getTrustedOrigins } from "@/lib/request";

const appUrl = process.env["APP_URL"];
const secret = process.env["BETTER_AUTH_SECRET"];

if (!appUrl) {
  throw new Error("APP_URL is not set");
}

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET is not set");
}

export const auth = betterAuth({
  appName: "游局",
  baseURL: appUrl,
  secret,
  database: prismaAdapter(prisma, { provider: "sqlite" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    requireEmailVerification: false,
    autoSignIn: true,
  },
  session: {
    // 登录后保持 30 天；活跃用户每天刷新一次，避免每次打开都要重新登录。
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "PLAYER",
        input: false,
      },
      status: {
        type: "string",
        required: false,
        defaultValue: "ACTIVE",
        input: false,
      },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 3 },
      "/sign-in/anonymous": { window: 60, max: 3 },
    },
  },
  trustedOrigins: getTrustedOrigins(),
  // TOTP 重置只走本地/VPS CLI；不提供网页端禁用入口。
  disabledPaths: ["/two-factor/disable"],
  plugins: [
    anonymous({
      onLinkAccount: async ({ anonymousUser, newUser }) => {
        await runGuestLinkMigration({
          anonymousUserId: anonymousUser.user.id,
          newUserId: newUser.user.id,
        });
      },
    }),
    twoFactor({
      issuer: "游局 YouJu",
      skipVerificationOnEnable: false,
      // 恢复码使用插件加密存储；每个恢复码只显示一次、成功后立即消费。
      backupCodeOptions: { storeBackupCodes: "encrypted" },
      // 管理员连续输错 10 次后锁定 15 分钟。
      accountLockout: {
        enabled: true,
        maxFailedAttempts: 10,
        durationSeconds: 900,
      },
    }),
    nextCookies(),
  ],
});
