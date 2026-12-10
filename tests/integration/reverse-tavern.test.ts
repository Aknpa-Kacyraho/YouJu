import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import {
  GET as getNotesRoute,
  POST as saveNoteRoute,
} from "@/app/api/games/[gameId]/notes/route";
import { POST as forfeitRoute } from "@/app/api/games/[gameId]/forfeit/route";
import { POST as adminEndRoute } from "@/app/api/admin/games/[gameId]/end/route";
import { grantAdminWithTotp } from "../helpers/admin";
import {
  resetGameCleanupForTests,
  runGameCleanupOnce,
} from "@/platform/engine/game-cleanup";
import { GAME_LIFECYCLE } from "@/platform/engine/constants";
import { gameHub } from "@/platform/realtime/game-hub";

let ipSeed = 0;

function nextIp(): string {
  ipSeed += 1;
  return `10.8.${Math.floor(ipSeed / 256) % 256}.${ipSeed % 256}`;
}

beforeEach(async () => {
  vi.stubEnv("TRUST_PROXY", "true");
  resetGameCleanupForTests();
  await resetDatabase();
});

afterEach(() => {
  vi.unstubAllEnvs();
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

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

async function signUpAdmin() {
  const response = await auth.api.signUpEmail({
    body: {
      email: `reverse-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "逆页管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session!.user.id);
  return { headers, userId: session!.user.id };
}

function request(
  path: string,
  options: { method?: string; headers: Headers; body?: unknown },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  headers.set("x-forwarded-for", nextIp());
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function createRoom(headers: Headers, maxPlayers = 2) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "逆页酒馆测试", maxPlayers },
    }),
  );
  const payload = (await response.json()) as { data: { room: { code: string } } };
  return payload.data.room.code;
}

async function joinRoom(headers: Headers, code: string) {
  return joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
}

async function startStory(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: { gameType: "reverse-tavern", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { message?: string };
  };
  return { response, payload };
}

async function act(
  headers: Headers,
  gameId: string,
  focus: string,
  response: string,
  vote: string,
) {
  return gameActionRoute(
    request(`/api/games/${gameId}/actions`, {
      method: "POST",
      headers,
      body: {
        actionId: crypto.randomUUID(),
        type: "chapter",
        payload: { focus, response, vote },
      },
    }),
    { params: Promise.resolve({ gameId }) },
  );
}

async function view(headers: Headers, gameId: string) {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  const payload = (await response.json()) as {
    data: {
      game: {
        finished: boolean;
        submittedSeats: number[];
        view: {
          chapter: number;
          phase: string;
          chapterContent: {
            title: string;
            privateScenes: Record<string, { callback?: string }>;
          };
          you: { memories: string[]; clues: string[] };
          outcome: { title: string; personal: string[] } | null;
        };
      };
    };
  };
  return { response, game: payload.data.game };
}

async function note(headers: Headers, gameId: string, body: string) {
  return saveNoteRoute(
    request(`/api/games/${gameId}/notes`, {
      method: "POST",
      headers,
      body: { body },
    }),
    { params: Promise.resolve({ gameId }) },
  );
}

describe("reverse tavern", () => {
  it("runs a 2p story through three chapters without auto-cleanup", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    expect(started.response.status).toBe(200);
    const gameId = started.payload.data!.gameId;

    await runGameCleanupOnce(
      Date.now() + GAME_LIFECYCLE.staleActivityMs * 10,
      true,
    );
    const alive = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(alive.status).toBe("ACTIVE");

    const forfeit = await forfeitRoute(
      request(`/api/games/${gameId}/forfeit`, {
        method: "POST",
        headers: p1.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(forfeit.status).toBe(409);

    const first = await act(p1.headers, gameId, "sumi", "help-sort", "record");
    expect(first.status).toBe(200);
    const pending = (await first.json()) as {
      data: { pending: boolean; submittedSeats: number[] };
    };
    expect(pending.data.pending).toBe(true);
    expect(pending.data.submittedSeats).toEqual([0]);

    const second = await act(p2.headers, gameId, "rin", "ask-partner", "open");
    expect(second.status).toBe(200);
    const resolved = (await second.json()) as {
      data: { pending: boolean; revision: number };
    };
    expect(resolved.data.pending).toBe(false);
    expect(resolved.data.revision).toBe(1);

    const chapter2 = await view(p1.headers, gameId);
    expect(chapter2.game.view.chapter).toBe(2);
    expect(chapter2.game.view.you.memories.length).toBeGreaterThan(0);
    expect(chapter2.game.view.you.clues.length).toBeGreaterThan(0);
    expect(chapter2.game.view.outcome).toBeNull();
    expect(JSON.stringify(chapter2.game.view.you)).not.toContain("凛提到");

    const chapter2ForP2 = await view(p2.headers, gameId);
    expect(
      chapter2ForP2.game.view.chapterContent.privateScenes.rin?.callback,
    ).toContain("第三条规矩");

    await act(p1.headers, gameId, "sumi", "ask-fear", "wall");
    await act(p2.headers, gameId, "chikage", "ask-signature", "archive");
    await act(p1.headers, gameId, "sumi", "record-route", "follow");
    await act(p2.headers, gameId, "ritsu", "urge-report", "coordinate");
    await act(p1.headers, gameId, "sumi", "ask-room", "hide");
    await act(p2.headers, gameId, "rin", "ask-trust", "question");
    await act(p1.headers, gameId, "sumi", "ask-real", "copy");
    await act(p2.headers, gameId, "chikage", "ask-hate", "confront");
    await act(p1.headers, gameId, "sumi", "both-count", "anchor");
    await act(p2.headers, gameId, "ritsu", "write-tavern", "publish");

    const finished = await view(p1.headers, gameId);
    expect(finished.game.finished).toBe(true);
    expect(finished.game.view.phase).toBe("finished");
    expect(finished.game.view.outcome?.title).toContain("地图上没有的房间");
    expect(finished.game.view.outcome?.personal.length).toBeGreaterThan(0);
  });

  it("resolves concurrent final submissions only once", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    await act(p1.headers, gameId, "sumi", "help-sort", "record");
    const responses = await Promise.all([
      act(p2.headers, gameId, "rin", "ask-partner", "open"),
      act(p2.headers, gameId, "rin", "ask-partner", "open"),
    ]);
    expect(responses.every((response) => [200, 409].includes(response.status))).toBe(true);
    expect(responses.some((response) => response.status === 200)).toBe(true);

    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.revision).toBe(1);
    const viewAfter = await view(p1.headers, gameId);
    expect(viewAfter.game.view.chapter).toBe(2);
    const pending = await prisma.gameActionSubmission.count({
      where: { gameId, round: 0 },
    });
    expect(pending).toBe(0);
  });

  it("runs a four-player story through the first volume", async () => {
    const [p1, p2, p3, p4] = await Promise.all([
      signInGuest(),
      signInGuest(),
      signInGuest(),
      signInGuest(),
    ]);
    const code = await createRoom(p1.headers, 4);
    await joinRoom(p2.headers, code);
    await joinRoom(p3.headers, code);
    await joinRoom(p4.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const rounds = [
      [
        ["rin", "ask-rules", "seal"],
        ["sumi", "point-mismatch", "record"],
        ["chikage", "ask-date", "open"],
        ["ritsu", "ask-old-book", "record"],
      ],
      [
        ["rin", "trust-her", "wall"],
        ["sumi", "ask-fear", "archive"],
        ["chikage", "ask-signature", "watch"],
        ["ritsu", "support-him", "archive"],
      ],
      [
        ["rin", "walk-with-her", "follow"],
        ["sumi", "record-route", "coordinate"],
        ["chikage", "ask-father", "return"],
        ["ritsu", "cover-for-him", "coordinate"],
      ],
      [
        ["rin", "ask-trust", "hide"],
        ["sumi", "ask-room", "question"],
        ["chikage", "ask-photo", "hide"],
        ["ritsu", "listen-first", "question"],
      ],
      [
        ["rin", "ask-hazuki", "copy"],
        ["sumi", "ask-real", "confront"],
        ["chikage", "ask-hate", "copy"],
        ["ritsu", "find-sister", "confront"],
      ],
      [
        ["rin", "give-key", "anchor"],
        ["sumi", "both-count", "publish"],
        ["chikage", "give-map", "anchor"],
        ["ritsu", "write-tavern", "publish"],
      ],
    ] as const;

    const headers = [p1.headers, p2.headers, p3.headers, p4.headers];
    for (const round of rounds) {
      for (let index = 0; index < 4; index += 1) {
        const [focus, response, vote] = round[index]!;
        const result = await act(headers[index]!, gameId, focus, response, vote);
        expect(result.status).toBe(200);
      }
    }

    const finished = await view(p1.headers, gameId);
    expect(finished.game.finished).toBe(true);
    expect(finished.game.view.outcome?.title).toContain("地图上没有的房间");
    expect(finished.game.view.you.memories.length).toBeGreaterThan(0);
  });

  it("lets room members leave one public note per chapter", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const outsider = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const first = await note(p1.headers, gameId, "我觉得律没有把话说完。");
    expect(first.status).toBe(200);

    const read = await getNotesRoute(
      request(`/api/games/${gameId}/notes`, { headers: p2.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    const readPayload = (await read.json()) as {
      data: { notes: Array<{ author: string; body: string; isMine: boolean }> };
    };
    expect(readPayload.data.notes).toHaveLength(1);
    expect(readPayload.data.notes[0]).toMatchObject({
      body: "我觉得律没有把话说完。",
      isMine: false,
    });

    const second = await note(p2.headers, gameId, "我更在意那张旧地图。");
    expect(second.status).toBe(200);
    const updated = await note(p1.headers, gameId, "先查地图，再问律。");
    expect(updated.status).toBe(200);

    const final = await getNotesRoute(
      request(`/api/games/${gameId}/notes`, { headers: p1.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    const finalPayload = (await final.json()) as {
      data: { notes: Array<{ body: string; isMine: boolean }> };
    };
    expect(finalPayload.data.notes).toHaveLength(2);
    expect(finalPayload.data.notes.filter((entry) => entry.isMine)[0]?.body).toBe(
      "先查地图，再问律。",
    );

    const denied = await getNotesRoute(
      request(`/api/games/${gameId}/notes`, { headers: outsider.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(denied.status).toBe(403);
  });

  it("auto-closes a daily room after all players disconnect", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const now = Date.now();
    await runGameCleanupOnce(now, true);
    let game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("ACTIVE");

    await runGameCleanupOnce(
      now + GAME_LIFECYCLE.dailyAllOfflineGraceMs + 1,
      true,
    );
    game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      result: "CANCELLED",
      endReason: "ALL_DISCONNECTED",
    });
    expect(game.room?.status).toBe("CLOSED");
  });

  it("does not end a daily room for one offline player or 60 minutes of inactivity", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    // p1 保持一个 SSE 连接，p2 离线；长线剧情不应因单人离线取消。
    const unsubscribe = gameHub.subscribe(
      gameId,
      p1.userId,
      "daily-test-session",
      () => {},
    );
    const now = Date.now();
    await runGameCleanupOnce(
      now + GAME_LIFECYCLE.playerOfflineGraceMs + 1,
      true,
    );
    await runGameCleanupOnce(
      now + GAME_LIFECYCLE.staleActivityMs + 1,
      true,
    );
    unsubscribe();

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
    });
    expect(game.status).toBe("ACTIVE");
  });

  it("lets only an admin end a daily game and writes an audit", async () => {
    const p1 = await signInGuest();
    const p2 = await signInGuest();
    const code = await createRoom(p1.headers);
    await joinRoom(p2.headers, code);
    const started = await startStory(p1.headers, code);
    const gameId = started.payload.data!.gameId;

    const denied = await adminEndRoute(
      request(`/api/admin/games/${gameId}/end`, {
        method: "POST",
        headers: p1.headers,
        body: { reason: "玩家尝试结束" },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(denied.status).toBe(403);

    const admin = await signUpAdmin();
    const ended = await adminEndRoute(
      request(`/api/admin/games/${gameId}/end`, {
        method: "POST",
        headers: admin.headers,
        body: { reason: "测试归档" },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(ended.status).toBe(200);

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { room: true },
    });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({ endReason: "ADMIN_ENDED" });
    expect(game.room?.status).toBe("CLOSED");

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "ADMIN_GAME_ENDED", targetId: gameId },
    });
    expect(audit.actorId).toBe(admin.userId);
    expect(audit.detail).toMatchObject({ reason: "测试归档" });
  });
});
