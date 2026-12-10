import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as getGameRoute } from "@/app/api/games/[gameId]/route";
import { GET as listGamesRoute } from "@/app/api/games/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";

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

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

function request(
  path: string,
  options: { method?: string; headers: Headers; body?: unknown },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

interface ArtilleryView {
  seatOrder: number[];
  tanks: Array<{
    seat: number;
    hp: number;
    fortify: number;
    ammo: { heavy: number; digger: number };
    canBuild: boolean;
  }>;
  currentSeat: number;
  shotCount: number;
  maxShots: number;
  phase: string;
  lastShot: { ammo: string; damages: Array<{ amount: number; fortify: number }> } | null;
}

interface GameDto {
  gameId: string;
  gameType: string;
  selfSeat: number;
  view: ArtilleryView;
}

async function createAndStartArtillery() {
  const host = await signInGuest();
  const guest = await signInGuest();

  const roomResponse = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers: host.headers,
      body: { name: "炮术集成测试", maxPlayers: 2 },
    }),
  );
  const roomPayload = (await roomResponse.json()) as {
    data: { room: { code: string } };
  };
  const code = roomPayload.data.room.code;

  await joinRoomRoute(
    request(`/api/rooms/${code}/join`, {
      method: "POST",
      headers: guest.headers,
    }),
    { params: Promise.resolve({ code }) },
  );

  const startResponse = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers: host.headers,
      body: { gameType: "artillery", config: {} },
    }),
    { params: Promise.resolve({ code }) },
  );
  const startPayload = (await startResponse.json()) as {
    data?: { gameId: string };
  };
  expect(startPayload.data?.gameId).toBeTruthy();

  return { host, guest, gameId: startPayload.data!.gameId };
}

async function getGame(
  headers: Headers,
  gameId: string,
): Promise<GameDto> {
  const response = await getGameRoute(
    request(`/api/games/${gameId}`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as { data: { game: GameDto } };
  return payload.data.game;
}

describe("artillery engine wiring", () => {
  it("lists the game and accepts a shot", async () => {
    const listResponse = await listGamesRoute(
      request("/api/games", { headers: (await signInGuest()).headers }),
    );
    const listPayload = (await listResponse.json()) as {
      data: { games: Array<{ id: string }> };
    };
    expect(listPayload.data.games.map((game) => game.id)).toContain(
      "artillery",
    );

    const { host, guest, gameId } = await createAndStartArtillery();
    const firstView = await getGame(host.headers, gameId);
    const currentIsHost = firstView.view.currentSeat === firstView.selfSeat;
    const currentHeaders = currentIsHost ? host.headers : guest.headers;
    const currentTank = firstView.view.tanks.find(
      (tank) => tank.seat === firstView.view.currentSeat,
    );
    expect(currentTank?.hp).toBe(100);

    const actionResponse = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: currentHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "fire",
          payload: { angle: 45, power: 55 },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(actionResponse.status).toBe(200);

    const nextView = await getGame(host.headers, gameId);
    expect(nextView.view.shotCount).toBe(1);
    expect(nextView.view.lastShot).not.toBeNull();
    expect(nextView.view.phase).toBe("playing");
    expect(nextView.view.currentSeat).not.toBe(firstView.view.currentSeat);
  });

  it("enforces fortify build and special ammo over the API", async () => {
    const { host, guest, gameId } = await createAndStartArtillery();
    const firstView = await getGame(host.headers, gameId);
    const hostSeat = firstView.selfSeat;
    const firstIsHost = firstView.view.currentSeat === hostSeat;
    const firstHeaders = firstIsHost ? host.headers : guest.headers;

    // 工事满时不能修筑。
    const fullBuild = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: firstHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "build",
          payload: {},
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(fullBuild.status).toBe(422);

    // 重弹发射后库存扣减。
    const heavyShot = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: firstHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "fire",
          payload: { angle: 45, power: 55, ammo: "heavy" },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(heavyShot.status).toBe(200);

    const afterHeavy = await getGame(host.headers, gameId);
    const shooterSeat = firstView.view.currentSeat;
    const shooter = afterHeavy.view.tanks.find(
      (tank) => tank.seat === shooterSeat,
    )!;
    expect(shooter.ammo.heavy).toBe(0);
    expect(afterHeavy.view.lastShot?.ammo).toBe("heavy");
    expect(afterHeavy.view.shotCount).toBe(1);

    // 对手开一炮，把回合交回先手。
    const secondSeat = afterHeavy.view.currentSeat;
    const secondHeaders =
      secondSeat === hostSeat ? host.headers : guest.headers;
    const secondShot = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: secondHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "fire",
          payload: { angle: 45, power: 55, ammo: "standard" },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(secondShot.status).toBe(200);

    const beforeBuild = await getGame(host.headers, gameId);
    const buildSeat = beforeBuild.view.currentSeat;
    const buildHeaders =
      buildSeat === hostSeat ? host.headers : guest.headers;

    // 重弹用完后再提交重弹会被拒绝（先手回合）。
    const noAmmo = await gameActionRoute(
      request(`/api/games/${gameId}/actions`, {
        method: "POST",
        headers: buildHeaders,
        body: {
          actionId: crypto.randomUUID(),
          type: "fire",
          payload: { angle: 45, power: 55, ammo: "heavy" },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    // 如果先手的重弹已用完，这里必须是 422；若回合属于对手则 422 也可能是
    // NOT_YOUR_TURN，所以只断言非 200。
    expect(noAmmo.status).toBe(422);
  });
});
