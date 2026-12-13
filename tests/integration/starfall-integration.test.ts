import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/platform/db/client";
import {
  createAuthorizationCode,
  exchangeAuthorizationCode,
  hashToken,
  isAllowedRedirectUri,
  isPkceChallenge,
  sha256Base64Url,
} from "@/platform/integrations/starfall";

const REDIRECT_URI =
  "https://starfall.kacyraho.site/api/auth/youju/callback";
const CLIENT_SECRET = "test-starfall-client-secret-0123456789";
const VERIFIER = "test-verifier-0123456789-abcdefghijklmnopqrstuvwxyz";

let userId = "";

beforeAll(async () => {
  process.env.STARFALL_CLIENT_SECRET = CLIENT_SECRET;
  process.env.STARFALL_REDIRECT_URI = REDIRECT_URI;
  const user = await prisma.user.create({
    data: {
      id: `test-starfall-${Date.now()}`,
      name: "星渡接入测试",
      email: `starfall-${Date.now()}@example.test`,
      role: "PLAYER",
      status: "ACTIVE",
    },
  });
  userId = user.id;
});

afterAll(async () => {
  await prisma.integrationAuthorizationCode.deleteMany({
    where: { userId },
  });
  await prisma.user.deleteMany({ where: { id: userId } });
});

describe("星渡授权码", () => {
  it("PKCE 和回调地址校验", () => {
    expect(isPkceChallenge(sha256Base64Url(VERIFIER))).toBe(true);
    expect(isPkceChallenge("short")).toBe(false);
    expect(isAllowedRedirectUri(REDIRECT_URI)).toBe(true);
    expect(isAllowedRedirectUri("https://evil.example/callback")).toBe(false);
    expect(hashToken("abc")).toHaveLength(64);
  });

  it("创建并兑换一次授权码", async () => {
    const { code } = await createAuthorizationCode({
      userId,
      codeChallenge: sha256Base64Url(VERIFIER),
      redirectUri: REDIRECT_URI,
    });
    const result = await exchangeAuthorizationCode({
      code,
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT_URI,
      clientSecret: CLIENT_SECRET,
    });
    expect(result?.userId).toBe(userId);
    expect(result?.name).toBe("星渡接入测试");
  });

  it("授权码只能消费一次", async () => {
    const { code } = await createAuthorizationCode({
      userId,
      codeChallenge: sha256Base64Url(VERIFIER),
      redirectUri: REDIRECT_URI,
    });
    const first = await exchangeAuthorizationCode({
      code,
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT_URI,
      clientSecret: CLIENT_SECRET,
    });
    expect(first?.userId).toBe(userId);
    const second = await exchangeAuthorizationCode({
      code,
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT_URI,
      clientSecret: CLIENT_SECRET,
    });
    expect(second).toBeNull();
  });

  it("错误的 secret、verifier 或回调地址都拒绝", async () => {
    const { code } = await createAuthorizationCode({
      userId,
      codeChallenge: sha256Base64Url(VERIFIER),
      redirectUri: REDIRECT_URI,
    });
    expect(
      await exchangeAuthorizationCode({
        code,
        codeVerifier: VERIFIER,
        redirectUri: REDIRECT_URI,
        clientSecret: "wrong-secret-0123456789",
      }),
    ).toBeNull();
    expect(
      await exchangeAuthorizationCode({
        code,
        codeVerifier: "wrong-verifier-0123456789-abcdefghijklmnop",
        redirectUri: REDIRECT_URI,
        clientSecret: CLIENT_SECRET,
      }),
    ).toBeNull();
    expect(
      await exchangeAuthorizationCode({
        code,
        codeVerifier: VERIFIER,
        redirectUri: "https://evil.example/callback",
        clientSecret: CLIENT_SECRET,
      }),
    ).toBeNull();
  });

  it("过期授权码拒绝兑换", async () => {
    const { code } = await createAuthorizationCode({
      userId,
      codeChallenge: sha256Base64Url(VERIFIER),
      redirectUri: REDIRECT_URI,
    });
    await prisma.integrationAuthorizationCode.update({
      where: { codeHash: hashToken(code) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(
      await exchangeAuthorizationCode({
        code,
        codeVerifier: VERIFIER,
        redirectUri: REDIRECT_URI,
        clientSecret: CLIENT_SECRET,
      }),
    ).toBeNull();
  });
});
