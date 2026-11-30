import "dotenv/config";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { prisma } from "../db/client";

const siteOrigin = (
  process.env["SITE_ORIGIN"] ?? "https://kacyraho.site"
).replace(/\/+$/, "");
const secret = process.env["BETTER_AUTH_SECRET"];

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET is not set");
}

const trustedOrigins = [siteOrigin];
if (process.env.NODE_ENV !== "production") {
  trustedOrigins.push(
    "http://site.localhost:3000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  );
}

/**
 * Root-domain Studio auth.
 *
 * Shares the user/session/TOTP tables and secret with the play-domain auth,
 * but uses its own host-only cookie (path `/studio`) and endpoint base path.
 * This is deliberately a second Better Auth instance: the existing auth is
 * bound to APP_URL (play), and production cookies must not cross subdomains.
 */
export const studioAuth = betterAuth({
  appName: "Kacyraho Studio",
  baseURL: siteOrigin,
  basePath: "/studio/api/auth",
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
    expiresIn: 60 * 60 * 24 * 7,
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
    max: 10,
    customRules: {
      "/sign-in/email": { window: 900, max: 5 },
    },
  },
  trustedOrigins,
  disabledPaths: ["/sign-up/email", "/two-factor/disable"],
  advanced: {
    cookiePrefix: "kacyraho-studio",
    useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/studio",
    },
  },
  plugins: [
    twoFactor({
      issuer: "Kacyraho Studio",
      skipVerificationOnEnable: false,
      backupCodeOptions: { storeBackupCodes: "encrypted" },
      accountLockout: {
        enabled: true,
        maxFailedAttempts: 10,
        durationSeconds: 900,
      },
    }),
    nextCookies(),
  ],
});
