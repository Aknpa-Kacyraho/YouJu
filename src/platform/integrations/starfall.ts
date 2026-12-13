import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { prisma } from "@/platform/db/client";

export const STARFALL_CLIENT_ID = "starfall";
export const STARFALL_CODE_TTL_MS = 60_000;

const DEFAULT_REDIRECT_URI =
  "https://starfall.kacyraho.site/api/auth/youju/callback";

export interface StarfallClientConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getStarfallClientConfig(): StarfallClientConfig | null {
  const clientSecret = process.env.STARFALL_CLIENT_SECRET?.trim();
  if (!clientSecret) return null;
  return {
    clientId: STARFALL_CLIENT_ID,
    clientSecret,
    redirectUri:
      process.env.STARFALL_REDIRECT_URI?.trim() || DEFAULT_REDIRECT_URI,
  };
}

export function isAllowedRedirectUri(value: string): boolean {
  const config = getStarfallClientConfig();
  return Boolean(config && value === config.redirectUri);
}

export function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export function isPkceChallenge(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(value);
}

export function isOpaqueState(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,128}$/.test(value);
}

export function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function createAuthorizationCode(input: {
  userId: string;
  codeChallenge: string;
  redirectUri: string;
}): Promise<{ code: string; expiresAt: Date }> {
  const code = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + STARFALL_CODE_TTL_MS);

  // 顺手清理一天前已过期/已消费的记录，避免表无限增长。
  await prisma.integrationAuthorizationCode.deleteMany({
    where: {
      expiresAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    },
  });

  await prisma.integrationAuthorizationCode.create({
    data: {
      codeHash: hashToken(code),
      clientId: STARFALL_CLIENT_ID,
      userId: input.userId,
      redirectUri: input.redirectUri,
      codeChallenge: input.codeChallenge,
      expiresAt,
    },
  });

  return { code, expiresAt };
}

export interface StarfallExchangeResult {
  userId: string;
  name: string;
}

export async function exchangeAuthorizationCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientSecret: string;
}): Promise<StarfallExchangeResult | null> {
  const config = getStarfallClientConfig();
  if (!config || !safeCompare(input.clientSecret, config.clientSecret)) {
    return null;
  }
  if (input.redirectUri !== config.redirectUri) return null;

  const codeHash = hashToken(input.code);
  const record = await prisma.integrationAuthorizationCode.findUnique({
    where: { codeHash },
    select: {
      id: true,
      clientId: true,
      redirectUri: true,
      codeChallenge: true,
      expiresAt: true,
      consumedAt: true,
      userId: true,
    },
  });
  if (!record || record.consumedAt) return null;
  if (record.clientId !== STARFALL_CLIENT_ID) return null;
  if (record.redirectUri !== config.redirectUri) return null;
  if (record.expiresAt.getTime() <= Date.now()) return null;
  if (!safeCompare(sha256Base64Url(input.codeVerifier), record.codeChallenge)) {
    return null;
  }

  const consumed = await prisma.integrationAuthorizationCode.updateMany({
    where: {
      id: record.id,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { consumedAt: new Date() },
  });
  if (consumed.count !== 1) return null;

  const user = await prisma.user.findUnique({
    where: { id: record.userId },
    select: { id: true, name: true, status: true },
  });
  if (!user || user.status !== "ACTIVE") return null;

  return { userId: user.id, name: user.name };
}
