import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { auth } from "@/platform/auth/auth";
import {
  requireAdmin,
  requireAdminIdentity,
} from "@/platform/auth/guards";
import {
  getAdminTotpState,
  resetAdminTotp,
} from "@/platform/auth/totp";
import { revokeUserSessions } from "@/platform/auth/session-revocation";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as enableRoute } from "@/app/api/auth/two-factor/enable/route";
import { POST as verifyTotpRoute } from "@/app/api/auth/two-factor/verify-totp/route";
import { POST as verifyBackupRoute } from "@/app/api/auth/two-factor/verify-backup-code/route";
import { POST as getTotpUriRoute } from "@/app/api/auth/two-factor/get-totp-uri/route";
import { POST as generateBackupCodesRoute } from "@/app/api/auth/two-factor/generate-backup-codes/route";
import { GET as adminGamesRoute } from "@/app/api/admin/games/route";
import { GET as adminFeedbackRoute } from "@/app/api/admin/feedback/route";

const PASSWORD = "CorrectHorseBattery9!";
let ipCounter = 0;

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

function nextIp(): string {
  ipCounter += 1;
  return `203.0.113.${(ipCounter % 240) + 1}`;
}

function withJson(base: Headers): Headers {
  const headers = new Headers(base);
  headers.set("content-type", "application/json");
  headers.set("origin", "http://localhost:3000");
  headers.set("x-forwarded-for", nextIp());
  return headers;
}

async function signUp(email: string) {
  const response = await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: "TOTP 测试" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  expect(session?.user?.id).toBeTruthy();
  return { email, userId: session?.user?.id as string, headers };
}

async function signIn(email: string) {
  const response = await auth.api.signInEmail({
    body: { email, password: PASSWORD },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const payload = (await response.clone().json().catch(() => null)) as {
    twoFactorRedirect?: boolean;
    twoFactorMethods?: string[];
  } | null;
  return { response, headers, payload };
}

async function enableTotp(headers: Headers, password = PASSWORD) {
  const response = await enableRoute(
    new Request("http://localhost:3000/api/auth/two-factor/enable", {
      method: "POST",
      headers: withJson(headers),
      body: JSON.stringify({ password }),
    }),
  );
  const payload = (await response.json().catch(() => null)) as {
    totpURI?: string;
    backupCodes?: string[];
    error?: { code?: string; message?: string };
    message?: string;
  } | null;
  return { response, payload };
}

async function verifyTotp(
  headers: Headers,
  code: string,
  extra: Record<string, unknown> = {},
) {
  const response = await verifyTotpRoute(
    new Request("http://localhost:3000/api/auth/two-factor/verify-totp", {
      method: "POST",
      headers: withJson(headers),
      body: JSON.stringify({ code, ...extra }),
    }),
  );
  return response;
}

async function verifyBackupCode(
  headers: Headers,
  code: string,
  extra: Record<string, unknown> = {},
) {
  const response = await verifyBackupRoute(
    new Request(
      "http://localhost:3000/api/auth/two-factor/verify-backup-code",
      {
        method: "POST",
        headers: withJson(headers),
        body: JSON.stringify({ code, ...extra }),
      },
    ),
  );
  return response;
}

async function callAdminGames(headers: Headers) {
  const response = await adminGamesRoute(
    new Request("http://localhost:3000/api/admin/games", { headers }),
  );
  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: string };
  } | null;
  return { response, payload };
}

async function callAdminFeedback(headers: Headers) {
  const response = await adminFeedbackRoute(
    new Request("http://localhost:3000/api/admin/feedback", { headers }),
  );
  const payload = (await response.json().catch(() => null)) as {
    ok?: boolean;
    error?: { code?: string };
  } | null;
  return { response, payload };
}

function totpSecret(uri: string): string {
  const secret = new URL(uri).searchParams.get("secret");
  if (!secret) throw new Error("totpURI is missing secret");
  return secret;
}

async function totpCode(uri: string): Promise<string> {
  // otpauth URI 中的 secret 是 Base32；createOTP 需要原始字节。
  return createOTP(base32.decode(totpSecret(uri)), {
    period: 30,
    digits: 6,
  }).totp();
}

async function makeUnboundAdmin() {
  const admin = await signUp(`p4-2-3-admin-${crypto.randomUUID()}@example.test`);
  await prisma.user.update({
    where: { id: admin.userId },
    data: { role: "ADMIN" },
  });
  return admin;
}

async function bindAdminTotp() {
  const admin = await makeUnboundAdmin();
  const enabled = await enableTotp(admin.headers);
  expect(enabled.response.status).toBe(200);
  const totpURI = enabled.payload?.totpURI;
  const backupCodes = enabled.payload?.backupCodes;
  expect(totpURI).toBeTruthy();
  expect(Array.isArray(backupCodes)).toBe(true);
  expect(backupCodes).toHaveLength(10);

  const verified = await verifyTotp(admin.headers, await totpCode(totpURI!));
  expect(verified.status).toBe(200);
  const headers = cookieHeaders(verified);

  return {
    admin,
    headers,
    totpURI: totpURI!,
    backupCodes: backupCodes!,
  };
}

describe("P4-2.3 管理员 TOTP", () => {
  it("lets an unbound admin reach only the security identity, not admin APIs", async () => {
    const admin = await makeUnboundAdmin();

    await expect(requireAdminIdentity(admin.headers)).resolves.toMatchObject({
      user: { role: "ADMIN", twoFactorEnabled: false },
    });
    await expect(requireAdmin(admin.headers)).rejects.toMatchObject({
      code: "TOTP_SETUP_REQUIRED",
    });

    const denied = await callAdminGames(admin.headers);
    expect(denied.response.status).toBe(403);
    expect(denied.payload?.error?.code).toBe("TOTP_SETUP_REQUIRED");
    const feedbackDenied = await callAdminFeedback(admin.headers);
    expect(feedbackDenied.response.status).toBe(403);
    expect(feedbackDenied.payload?.error?.code).toBe("TOTP_SETUP_REQUIRED");
    expect(await getAdminTotpState(admin.userId)).toEqual({
      enabled: false,
      verified: false,
    });

    const anonymousFeedback = await callAdminFeedback(new Headers());
    expect(anonymousFeedback.response.status).toBe(401);

    const player = await signUp(
      `p4-2-3-player-${crypto.randomUUID()}@example.test`,
    );
    const forbidden = await enableTotp(player.headers);
    expect(forbidden.response.status).toBe(403);
    expect(forbidden.payload?.error?.code).toBe("FORBIDDEN");
    const playerFeedback = await callAdminFeedback(player.headers);
    expect(playerFeedback.response.status).toBe(403);
    expect(playerFeedback.payload?.error?.code).toBe("FORBIDDEN");

    const anonymous = await enableRoute(
      new Request("http://localhost:3000/api/auth/two-factor/enable", {
        method: "POST",
        headers: withJson(new Headers()),
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(anonymous.status).toBe(401);
  });

  it("binds TOTP, encrypts recovery codes, and revokes old admin sessions", async () => {
    const admin = await makeUnboundAdmin();
    const second = await signIn(admin.email);
    expect(
      await auth.api.getSession({ headers: second.headers }),
    ).not.toBeNull();

    const wrongPassword = await enableTotp(
      admin.headers,
      "WrongPassword123!",
    );
    expect(wrongPassword.response.status).toBe(400);

    const enabled = await enableTotp(admin.headers);
    expect(enabled.response.status).toBe(200);
    expect(enabled.payload?.totpURI).toContain("otpauth://totp/");
    const backupCodes = enabled.payload?.backupCodes ?? [];
    expect(backupCodes).toHaveLength(10);

    const factor = await prisma.twoFactor.findFirstOrThrow({
      where: { userId: admin.userId },
    });
    const secret = totpSecret(enabled.payload!.totpURI!);
    expect(factor.verified).toBe(false);
    expect(factor.secret).not.toContain(secret);
    expect(factor.backupCodes).not.toContain(backupCodes[0]);
    expect(factor.backupCodes.startsWith("[")).toBe(false);

    const wrong = await verifyTotp(admin.headers, "000000");
    expect(wrong.status).toBe(401);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } }))
        .twoFactorEnabled,
    ).toBe(false);

    const verified = await verifyTotp(
      admin.headers,
      await totpCode(enabled.payload!.totpURI!),
    );
    expect(verified.status).toBe(200);
    const newHeaders = cookieHeaders(verified);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: admin.userId },
    });
    expect(user.twoFactorEnabled).toBe(true);
    expect(
      (await prisma.twoFactor.findFirstOrThrow({
        where: { userId: admin.userId },
      })).verified,
    ).toBe(true);

    expect(
      await prisma.session.count({ where: { userId: admin.userId } }),
    ).toBe(1);
    expect((await callAdminGames(admin.headers)).response.status).toBe(401);
    expect((await callAdminGames(second.headers)).response.status).toBe(401);
    expect((await callAdminGames(newHeaders)).response.status).toBe(200);

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { actorId: admin.userId, action: "ADMIN_TOTP_ENABLED" },
    });
    const auditText = JSON.stringify(audit.detail);
    expect(auditText).not.toContain(secret);
    expect(auditText).not.toContain(backupCodes[0]);
  });

  it("protects TOTP helper endpoints and forbids caching their responses", async () => {
    const admin = await bindAdminTotp();

    const uriResponse = await getTotpUriRoute(
      new Request("http://localhost:3000/api/auth/two-factor/get-totp-uri", {
        method: "POST",
        headers: withJson(admin.headers),
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(uriResponse.status).toBe(200);
    expect(uriResponse.headers.get("Cache-Control")).toBe("no-store");
    expect(await uriResponse.json()).toMatchObject({
      totpURI: expect.stringContaining("otpauth://totp/"),
    });

    const codesResponse = await generateBackupCodesRoute(
      new Request(
        "http://localhost:3000/api/auth/two-factor/generate-backup-codes",
        {
          method: "POST",
          headers: withJson(admin.headers),
          body: JSON.stringify({ password: PASSWORD }),
        },
      ),
    );
    expect(codesResponse.status).toBe(200);
    expect(codesResponse.headers.get("Cache-Control")).toBe("no-store");
    expect(await codesResponse.json()).toMatchObject({
      backupCodes: expect.arrayContaining([expect.any(String)]),
    });

    const unauthenticated = await getTotpUriRoute(
      new Request("http://localhost:3000/api/auth/two-factor/get-totp-uri", {
        method: "POST",
        headers: withJson(new Headers()),
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(unauthenticated.status).toBe(401);

    const wrongPassword = await getTotpUriRoute(
      new Request("http://localhost:3000/api/auth/two-factor/get-totp-uri", {
        method: "POST",
        headers: withJson(admin.headers),
        body: JSON.stringify({ password: "WrongPassword123!" }),
      }),
    );
    expect(wrongPassword.status).toBe(400);

    const player = await signUp(
      `p4-2-6-aux-player-${crypto.randomUUID()}@example.test`,
    );
    const forbidden = await getTotpUriRoute(
      new Request("http://localhost:3000/api/auth/two-factor/get-totp-uri", {
        method: "POST",
        headers: withJson(player.headers),
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(forbidden.status).toBe(403);
  });

  it("requires TOTP on every login, strips trustDevice, and consumes each recovery code once", async () => {
    const admin = await bindAdminTotp();
    const firstSignIn = await signIn(admin.admin.email);
    expect(firstSignIn.payload?.twoFactorRedirect).toBe(true);
    expect(
      await auth.api.getSession({ headers: firstSignIn.headers }),
    ).toBeNull();
    expect((await callAdminGames(firstSignIn.headers)).response.status).toBe(
      401,
    );

    const totpLogin = await verifyTotp(
      firstSignIn.headers,
      await totpCode(admin.totpURI),
      { trustDevice: true },
    );
    expect(totpLogin.status).toBe(200);
    expect(
      totpLogin.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("trust_device=")),
    ).toBe(false);
    const totpHeaders = cookieHeaders(totpLogin);
    expect((await callAdminGames(totpHeaders)).response.status).toBe(200);

    const backupSignIn = await signIn(admin.admin.email);
    const backupLogin = await verifyBackupCode(
      backupSignIn.headers,
      admin.backupCodes[0]!,
      { trustDevice: true },
    );
    expect(backupLogin.status).toBe(200);
    expect(
      backupLogin.headers
        .getSetCookie()
        .some((cookie) => cookie.startsWith("trust_device=")),
    ).toBe(false);

    const reuseSignIn = await signIn(admin.admin.email);
    const reused = await verifyBackupCode(
      reuseSignIn.headers,
      admin.backupCodes[0]!,
    );
    expect(reused.status).toBe(401);

    const verifiedAudit = await prisma.adminAuditLog.count({
      where: { actorId: admin.admin.userId, action: "ADMIN_TOTP_VERIFIED" },
    });
    expect(verifiedAudit).toBeGreaterThanOrEqual(1);
    const auditTexts = (
      await prisma.adminAuditLog.findMany({
        where: { actorId: admin.admin.userId },
      })
    ).map((row) => JSON.stringify(row.detail));
    for (const text of auditTexts) {
      expect(text).not.toContain(admin.backupCodes[0]);
    }
  });

  it("resets TOTP and all sessions through the CLI service", async () => {
    const admin = await bindAdminTotp();

    const reset = await resetAdminTotp(admin.admin.email);
    expect(reset.revokedSessions).toBeGreaterThanOrEqual(1);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: admin.admin.userId },
    });
    expect(user.twoFactorEnabled).toBe(false);
    expect(
      await prisma.twoFactor.count({ where: { userId: admin.admin.userId } }),
    ).toBe(0);
    expect(
      await prisma.session.count({ where: { userId: admin.admin.userId } }),
    ).toBe(0);
    expect((await callAdminGames(admin.headers)).response.status).toBe(401);

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: {
        actorId: admin.admin.userId,
        action: "ADMIN_TOTP_RESET",
      },
    });
    const auditText = JSON.stringify(audit.detail);
    expect(auditText).not.toContain("secret");
    expect(auditText).not.toContain(admin.backupCodes[0]);
    expect(auditText).not.toContain(admin.admin.email);

    await expect(
      resetAdminTotp(`missing-${crypto.randomUUID()}@example.test`),
    ).rejects.toThrow(/未找到账号/);

    const player = await signUp(
      `p4-2-3-reset-player-${crypto.randomUUID()}@example.test`,
    );
    await expect(resetAdminTotp(player.email)).rejects.toThrow(/不是管理员/);

    const signInAgain = await signIn(admin.admin.email);
    expect(signInAgain.payload?.twoFactorRedirect).toBeUndefined();
    const afterReset = await callAdminGames(signInAgain.headers);
    expect(afterReset.response.status).toBe(403);
    expect(afterReset.payload?.error?.code).toBe("TOTP_SETUP_REQUIRED");
  });

  it("does not trust twoFactorEnabled without a verified factor row", async () => {
    const admin = await makeUnboundAdmin();
    await prisma.user.update({
      where: { id: admin.userId },
      data: { twoFactorEnabled: true },
    });

    expect(await getAdminTotpState(admin.userId)).toEqual({
      enabled: true,
      verified: false,
    });
    expect((await callAdminGames(admin.headers)).response.status).toBe(403);

    await prisma.twoFactor.create({
      data: {
        id: crypto.randomUUID(),
        userId: admin.userId,
        secret: "test-only-secret",
        backupCodes: "test-only-codes",
        verified: false,
      },
    });
    expect((await callAdminGames(admin.headers)).response.status).toBe(403);

    await prisma.twoFactor.updateMany({
      where: { userId: admin.userId },
      data: { verified: true },
    });
    expect((await callAdminGames(admin.headers)).response.status).toBe(200);

    const player = await signUp(
      `p4-2-3-forged-${crypto.randomUUID()}@example.test`,
    );
    await prisma.user.update({
      where: { id: player.userId },
      data: { role: "PLAYER", twoFactorEnabled: true },
    });
    await expect(requireAdminIdentity(player.headers)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("requires TOTP for admin feedback and closes it after session revocation", async () => {
    const admin = await bindAdminTotp();

    const allowed = await callAdminFeedback(admin.headers);
    expect(allowed.response.status).toBe(200);
    expect(allowed.payload?.ok).toBe(true);

    const pending = await signIn(admin.admin.email);
    expect(pending.payload?.twoFactorRedirect).toBe(true);
    expect(
      await auth.api.getSession({ headers: pending.headers }),
    ).toBeNull();
    const pendingFeedback = await callAdminFeedback(pending.headers);
    expect(pendingFeedback.response.status).toBe(401);

    const revoked = await revokeUserSessions({ userId: admin.admin.userId });
    expect(revoked.revokedSessions).toBeGreaterThanOrEqual(1);
    const afterRevoke = await callAdminFeedback(admin.headers);
    expect(afterRevoke.response.status).toBe(401);

    const signInAgain = await signIn(admin.admin.email);
    expect(signInAgain.payload?.twoFactorRedirect).toBe(true);
    const verifyAgain = await verifyTotp(
      signInAgain.headers,
      await totpCode(admin.totpURI),
    );
    expect(verifyAgain.status).toBe(200);
    const restored = await callAdminFeedback(cookieHeaders(verifyAgain));
    expect(restored.response.status).toBe(200);
  });

  it("does not silently replace an existing TOTP secret on repeated enable", async () => {
    const admin = await bindAdminTotp();
    const before = await prisma.twoFactor.findFirstOrThrow({
      where: { userId: admin.admin.userId },
    });

    const again = await enableTotp(admin.headers);
    const after = await prisma.twoFactor.findFirstOrThrow({
      where: { userId: admin.admin.userId },
    });
    expect(after.secret).toBe(before.secret);
    expect(after.verified).toBe(true);
    expect(
      (await prisma.user.findUniqueOrThrow({
        where: { id: admin.admin.userId },
      })).twoFactorEnabled,
    ).toBe(true);

    if (again.response.status === 200) {
      expect(totpSecret(again.payload!.totpURI!)).toBe(
        totpSecret(admin.totpURI),
      );
    } else {
      expect(again.response.status).toBeGreaterThanOrEqual(400);
    }

    const signInAgain = await signIn(admin.admin.email);
    const verified = await verifyTotp(
      signInAgain.headers,
      await totpCode(admin.totpURI),
    );
    expect(verified.status).toBe(200);
  });

  it("keeps TOTP disable and backup-code viewing off the public API", async () => {
    const disable = await auth.handler(
      new Request("http://localhost:3000/api/auth/two-factor/disable", {
        method: "POST",
        headers: withJson(new Headers()),
        body: JSON.stringify({ password: PASSWORD }),
      }),
    );
    expect(disable.status).toBe(404);

    const view = await auth.handler(
      new Request(
        "http://localhost:3000/api/auth/two-factor/view-backup-codes",
        {
          method: "POST",
          headers: withJson(new Headers()),
          body: JSON.stringify({ userId: "someone" }),
        },
      ),
    );
    expect(view.status).toBe(404);
  });
});
