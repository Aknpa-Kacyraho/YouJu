import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as feedbackPost } from "@/app/api/feedback/route";
import { getFunFeedbackSummary } from "@/platform/feedback/service";
import { GET as adminFeedbackGet } from "@/app/api/admin/feedback/route";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  return new Headers({
    cookie: response.headers
      .getSetCookie()
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signInGuest(name: string) {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  const userId = session?.user?.id as string;
  await prisma.user.update({ where: { id: userId }, data: { name } });
  return { headers, userId };
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
  },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function submit(
  headers: Headers,
  body: unknown,
): Promise<{
  status: number;
  payload: { ok: boolean; data?: unknown; error?: { code?: string } };
}> {
  const response = await feedbackPost(
    request("/api/feedback", { method: "POST", headers, body }),
  );
  return {
    status: response.status,
    payload: (await response.json()) as {
      ok: boolean;
      data?: unknown;
      error?: { code?: string };
    },
  };
}

async function adminList(
  headers: Headers,
  query = "",
): Promise<{
  status: number;
  payload: {
    ok: boolean;
    data?: {
      items: Array<{
        id: string;
        body: string;
        userName: string;
        gameType: string | null;
        createdAt: string;
      }>;
      nextCursor: string | null;
    };
    error?: { code?: string };
  };
}> {
  const response = await adminFeedbackGet(
    request(`/api/admin/feedback${query}`, { headers }),
  );
  return {
    status: response.status,
    payload: (await response.json()) as {
      ok: boolean;
      data?: {
        items: Array<{
          id: string;
          body: string;
          userName: string;
          gameType: string | null;
          createdAt: string;
        }>;
        nextCursor: string | null;
      };
      error?: { code?: string };
    },
  };
}

describe("feedback", () => {
  it("accepts guest feedback, sanitizes context, ignores forged user id, and rate limits", async () => {
    const anonymous = await feedbackPost(
      request("/api/feedback", {
        method: "POST",
        headers: new Headers(),
        body: { type: "BUG", body: "未登录反馈内容足够长，应该被拒绝。" },
      }),
    );
    expect(anonymous.status).toBe(401);

    const validationUser = await signInGuest("反馈校验");
    expect(
      (
        await submit(validationUser.headers, {
          type: "BUG",
          body: "太短",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await submit(validationUser.headers, {
          type: "NOPE",
          body: "这是一段足够长的反馈内容，但类型不合法。",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await submit(validationUser.headers, {
          type: "BUG",
          body: "这是一段足够长的反馈内容，但包含\u0001控制字符。",
        })
      ).status,
    ).toBe(400);

    const guest = await signInGuest("反馈游客");
    const first = await submit(guest.headers, {
      type: "BUG",
      body: "  这是一段足够长的反馈内容，描述了具体问题。  ",
      gameType: "coop-station",
      pagePath: "/games/abc?token=secret#fragment",
      userId: "forged-user",
    });
    expect(first.status).toBe(200);

    const row = await prisma.feedback.findFirstOrThrow();
    expect(row.userId).toBe(guest.userId);
    expect(row.body).toBe("这是一段足够长的反馈内容，描述了具体问题。");
    expect(row.pagePath).toBe("/games/abc");
    expect(row.gameType).toBe("coop-station");

    expect(
      (
        await submit(guest.headers, {
          type: "IDEA",
          body: "第二条反馈：希望增加更清楚的回合提示。",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await submit(guest.headers, {
          type: "OTHER",
          body: "第三条反馈：整体流程可以正常完成。",
        })
      ).status,
    ).toBe(200);
    const limited = await submit(guest.headers, {
      type: "OTHER",
      body: "第四条反馈应该被限流，不允许继续提交。",
    });
    expect(limited.status).toBe(429);
  });

  it("derives game context only from games the submitter actually played", async () => {
    const player = await signInGuest("反馈玩家");
    const outsider = await signInGuest("反馈旁观者");
    const gameId = `feedback-game-${crypto.randomUUID()}`;

    await prisma.game.create({
      data: {
        id: gameId,
        gameType: "coop-station",
        mode: "QUICK",
        status: "ACTIVE",
        state: {},
        schemaVersion: 1,
        revision: 0,
        seed: "feedback-seed",
        config: {},
        phase: "playing",
        createdById: player.userId,
        players: {
          create: {
            userId: player.userId,
            seat: 0,
            displayName: "反馈玩家",
            isAnonymous: true,
          },
        },
      },
    });

    const submitted = await submit(player.headers, {
      type: "IDEA",
      body: "这一局的目标区提示还可以更明显一些。",
      gameId,
      gameType: "demo-quick",
    });
    expect(submitted.status).toBe(200);
    const row = await prisma.feedback.findFirstOrThrow({
      where: { userId: player.userId },
    });
    expect(row.gameId).toBe(gameId);
    expect(row.gameType).toBe("coop-station");

    const spoofed = await submit(outsider.headers, {
      type: "OTHER",
      body: "旁观者没有参与这局，不应该关联到对局。",
      gameId,
    });
    expect(spoofed.status).toBe(200);
    const outsiderRow = await prisma.feedback.findFirstOrThrow({
      where: { userId: outsider.userId },
    });
    expect(outsiderRow.gameId).toBeNull();
    expect(outsiderRow.gameType).toBeNull();
  });

  it("accepts one-click fun ratings idempotently per game and seat", async () => {
    const player = await signInGuest("评价玩家");
    const gameId = `fun-game-${crypto.randomUUID()}`;

    await prisma.game.create({
      data: {
        id: gameId,
        gameType: "auction",
        mode: "QUICK",
        status: "FINISHED",
        state: {},
        schemaVersion: 1,
        revision: 5,
        seed: "fun-seed",
        config: {},
        phase: "finished",
        createdById: player.userId,
        players: {
          create: {
            userId: player.userId,
            seat: 0,
            displayName: "评价玩家",
            isAnonymous: true,
          },
        },
      },
    });

    const body = {
      requestId: `fun:${gameId}:s0`,
      type: "FUN",
      body: "GOOD",
      gameId,
      gameType: "auction",
      pagePath: `/games/${gameId}`,
    };
    const first = await submit(player.headers, body);
    expect(first.status).toBe(200);
    const row = await prisma.feedback.findFirstOrThrow({
      where: { userId: player.userId },
    });
    expect(row).toMatchObject({
      type: "FUN",
      body: "GOOD",
      gameId,
      gameType: "auction",
    });

    const replay = await submit(player.headers, body);
    expect(replay.status).toBe(200);
    expect(
      await prisma.feedback.count({ where: { userId: player.userId } }),
    ).toBe(1);

    const conflict = await submit(player.headers, {
      ...body,
      body: "OK",
    });
    expect(conflict.status).toBe(409);

    const summary = await getFunFeedbackSummary();
    expect(summary.total).toMatchObject({ good: 1, total: 1 });
    expect(summary.byGame[0]).toMatchObject({
      gameType: "auction",
      good: 1,
      total: 1,
    });
  });

  it("lists feedback only for a TOTP-verified admin with cursor pagination", async () => {
    const admin = await signInGuest("反馈管理员");
    await grantAdminWithTotp(admin.userId);
    const player = await signInGuest("普通反馈玩家");

    const base = Date.now();
    for (let index = 0; index < 3; index += 1) {
      await prisma.feedback.create({
        data: {
          userId: player.userId,
          type: "BUG",
          body: `管理员分页测试反馈 ${index + 1}`,
          gameType: "coop-station",
          createdAt: new Date(base + index * 1000),
        },
      });
    }

    expect((await adminList(new Headers())).status).toBe(401);
    expect((await adminList(player.headers)).status).toBe(403);

    const first = await adminList(admin.headers, "?limit=2");
    expect(first.status).toBe(200);
    expect(first.payload.data?.items).toHaveLength(2);
    expect(first.payload.data?.nextCursor).not.toBeNull();
    expect(first.payload.data?.items[0]?.body).toContain("3");
    expect(JSON.stringify(first.payload)).not.toContain("email");

    const nextCursor = first.payload.data?.nextCursor;
    expect(nextCursor).toBeTruthy();
    const second = await adminList(
      admin.headers,
      `?limit=2&cursor=${encodeURIComponent(nextCursor!)}`,
    );
    expect(second.status).toBe(200);
    expect(second.payload.data?.items).toHaveLength(1);
    expect(second.payload.data?.nextCursor).toBeNull();

    const invalid = await adminList(admin.headers, "?cursor=missing-cursor");
    expect(invalid.status).toBe(400);
  });

  it("does not consume the hourly quota for idempotent replays", async () => {
    const user = await signInGuest("重放额度玩家");
    const requestId = `feedback-${crypto.randomUUID()}`;
    const firstBody = {
      type: "BUG",
      body: "第一条用于重放的反馈，内容保持不变。",
      requestId,
    };
    expect((await submit(user.headers, firstBody)).status).toBe(200);
    expect(
      (
        await submit(user.headers, {
          type: "IDEA",
          body: "第二条反馈，用来消耗提交额度。",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await submit(user.headers, {
          type: "OTHER",
          body: "第三条反馈，额度到此用尽。",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await submit(user.headers, {
          type: "OTHER",
          body: "第四条新反馈应被限流，不允许写入。",
        })
      ).status,
    ).toBe(429);

    const replay = await submit(user.headers, firstBody);
    expect(replay.status).toBe(200);
    expect(await prisma.feedback.count({ where: { userId: user.userId } })).toBe(
      3,
    );

    expect(
      (
        await submit(user.headers, {
          type: "OTHER",
          body: "重放之后额度仍应保持用尽状态。",
        })
      ).status,
    ).toBe(429);
  });

  it("associates a room code only when the submitter is a room member", async () => {
    const member = await signInGuest("房间反馈成员");
    const outsider = await signInGuest("房间反馈外人");
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const room = await prisma.room.create({
      data: {
        code,
        name: "反馈关联房间",
        hostId: member.userId,
        maxPlayers: 4,
        members: { create: { userId: member.userId, seat: 0 } },
      },
    });

    const accepted = await submit(member.headers, {
      type: "BUG",
      body: "我在这个房间里遇到了一个具体问题。",
      roomCode: code,
    });
    expect(accepted.status).toBe(200);
    const memberRow = await prisma.feedback.findFirstOrThrow({
      where: { userId: member.userId },
    });
    expect(memberRow.roomCode).toBe(room.code);

    const rejected = await submit(outsider.headers, {
      type: "OTHER",
      body: "我并没有加入这个房间，但我想伪造房间上下文。",
      roomCode: code,
    });
    expect(rejected.status).toBe(200);
    const outsiderRow = await prisma.feedback.findFirstOrThrow({
      where: { userId: outsider.userId },
    });
    expect(outsiderRow.roomCode).toBeNull();
  });

  it("deduplicates retries by requestId and rejects conflicting reuse", async () => {
    const user = await signInGuest("幂等反馈玩家");
    const requestId = `feedback-${crypto.randomUUID()}`;
    const body = {
      type: "BUG",
      body: "网络中断后重试不应创建两条相同反馈。",
      requestId,
    };

    const first = await submit(user.headers, body);
    const second = await submit(user.headers, body);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const firstData = first.payload.data as {
      feedback: { id: string; createdAt: string };
    };
    const secondData = second.payload.data as {
      feedback: { id: string; createdAt: string };
    };
    expect(secondData.feedback.id).toBe(firstData.feedback.id);
    expect(secondData.feedback.createdAt).toBe(firstData.feedback.createdAt);
    expect(
      await prisma.feedback.count({ where: { userId: user.userId } }),
    ).toBe(1);

    const conflict = await submit(user.headers, {
      ...body,
      body: "同一个请求标识但内容不同，应该被拒绝。",
    });
    expect(conflict.status).toBe(409);
    expect(conflict.payload.error?.code).toBe("IDEMPOTENCY_CONFLICT");

    const other = await signInGuest("幂等反馈他人");
    const stolen = await submit(other.headers, body);
    expect(stolen.status).toBe(409);
    expect(stolen.payload.error?.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(JSON.stringify(stolen.payload)).not.toContain("网络中断");
    expect(await prisma.feedback.count()).toBe(1);
  });

  it("handles concurrent retries with the same requestId", async () => {
    const user = await signInGuest("并发幂等玩家");
    const requestId = `feedback-${crypto.randomUUID()}`;
    const body = {
      type: "IDEA",
      body: "两个并发的相同重试只应落一条记录。",
      requestId,
    };

    const [left, right] = await Promise.all([
      submit(user.headers, body),
      submit(user.headers, body),
    ]);
    expect(left.status).toBe(200);
    expect(right.status).toBe(200);
    const leftId = (left.payload.data as { feedback: { id: string } }).feedback
      .id;
    const rightId = (right.payload.data as { feedback: { id: string } }).feedback
      .id;
    expect(rightId).toBe(leftId);
    expect(
      await prisma.feedback.count({ where: { userId: user.userId } }),
    ).toBe(1);
  });

  it("rejects oversized and malformed feedback requests", async () => {
    const user = await signInGuest("非法反馈玩家");
    const oversized = await submit(user.headers, {
      type: "BUG",
      body: "x".repeat(1001),
    });
    expect(oversized.status).toBe(400);

    const headers = new Headers(user.headers);
    headers.set("origin", "http://localhost:3000");
    headers.set("content-type", "application/json");
    const malformed = await feedbackPost(
      new Request("http://localhost:3000/api/feedback", {
        method: "POST",
        headers,
        body: "{not-json",
      }),
    );
    expect(malformed.status).toBe(400);
  });

  it("paginates identical timestamps without duplicates or gaps and enforces TOTP", async () => {
    const admin = await signInGuest("分页管理员");
    await grantAdminWithTotp(admin.userId);
    const unverified = await signInGuest("未验证管理员");
    await prisma.user.update({
      where: { id: unverified.userId },
      data: { role: "ADMIN" },
    });
    const player = await signInGuest("分页玩家");

    const base = new Date("2026-11-28T12:00:00.000Z");
    const created: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const row = await prisma.feedback.create({
        data: {
          userId: player.userId,
          type: "OTHER",
          body: `同一时间的反馈 ${index + 1}`,
          createdAt: base,
        },
      });
      created.push(row.id);
    }

    expect((await adminList(new Headers())).status).toBe(401);
    expect((await adminList(unverified.headers)).status).toBe(403);

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const response = await adminList(
        admin.headers,
        `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      expect(response.status).toBe(200);
      const items = response.payload.data?.items ?? [];
      if (page === 0) {
        expect(Object.keys(items[0] ?? {}).sort()).toEqual(
          [
            "body",
            "createdAt",
            "gameId",
            "gameType",
            "id",
            "isAnonymous",
            "pagePath",
            "roomCode",
            "type",
            "userName",
          ].sort(),
        );
      }
      seen.push(...items.map((item) => item.id));
      cursor = response.payload.data?.nextCursor ?? null;
      if (!cursor) break;
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(new Set(seen)).toEqual(new Set(created));

    await prisma.session.deleteMany({ where: { userId: admin.userId } });
    expect((await adminList(admin.headers)).status).toBe(401);
  });
});
