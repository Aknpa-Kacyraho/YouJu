import { describe, expect, it } from "vitest";
import { roomHub } from "@/platform/realtime/room-hub";
import { gameHub } from "@/platform/realtime/game-hub";

describe("room realtime hub", () => {
  it("isolates rooms and cleans up listeners", () => {
    const received: string[] = [];
    const unsubscribeA = roomHub.subscribe(
      "ROOM-A",
      "user-a",
      "session-a",
      (event) => {
        received.push(`A:${event.type}`);
      },
    );
    const unsubscribeB = roomHub.subscribe(
      "ROOM-B",
      "user-b",
      "session-b",
      (event) => {
        received.push(`B:${event.type}`);
      },
    );

    roomHub.publish("ROOM-A", {
      type: "room.updated",
      data: { code: "ROOM-A", version: 1 },
    });

    expect(received).toEqual(["A:room.updated"]);
    expect(roomHub.userConnectionCount("ROOM-A", "user-a")).toBe(1);
    expect(roomHub.roomConnectionCount("ROOM-B")).toBe(1);

    unsubscribeA();
    unsubscribeB();
    expect(roomHub.roomConnectionCount("ROOM-A")).toBe(0);
    expect(roomHub.roomConnectionCount("ROOM-B")).toBe(0);
  });

  it("tracks per-user limits", () => {
    const unsubscribers = [
      roomHub.subscribe("ROOM-C", "user-c", "session-c1", () => undefined),
      roomHub.subscribe("ROOM-C", "user-c", "session-c2", () => undefined),
    ];

    expect(roomHub.userConnectionCount("ROOM-C", "user-c")).toBe(2);
    expect(roomHub.roomConnectionCount("ROOM-C")).toBe(2);

    for (const unsubscribe of unsubscribers) unsubscribe();
    expect(roomHub.userConnectionCount("ROOM-C", "user-c")).toBe(0);
  });

  it("disconnects only the target session, not another session of the same user", () => {
    const closed: string[] = [];
    roomHub.subscribe(
      "ROOM-D",
      "user-d",
      "session-d1",
      () => undefined,
      () => closed.push("d1"),
    );
    roomHub.subscribe(
      "ROOM-D",
      "user-d",
      "session-d2",
      () => undefined,
      () => closed.push("d2"),
    );

    expect(roomHub.disconnectSession("session-d1")).toBe(1);
    expect(closed).toEqual(["d1"]);
    expect(roomHub.userConnectionCount("ROOM-D", "user-d")).toBe(1);
    expect(roomHub.roomConnectionCount("ROOM-D")).toBe(1);

    roomHub.disconnectSessions(["session-d2"]);
    expect(closed).toEqual(["d1", "d2"]);
    expect(roomHub.roomConnectionCount("ROOM-D")).toBe(0);
  });

  it("does not disconnect anything for an unknown or empty session id", () => {
    const closed: string[] = [];
    roomHub.subscribe(
      "ROOM-E",
      "user-e",
      "session-e",
      () => undefined,
      () => closed.push("e"),
    );

    expect(roomHub.disconnectSession("missing-session")).toBe(0);
    expect(roomHub.disconnectSession("")).toBe(0);
    expect(roomHub.disconnectSessions([])).toBe(0);
    expect(closed).toEqual([]);
    expect(roomHub.roomConnectionCount("ROOM-E")).toBe(1);

    roomHub.disconnectSession("session-e");
    expect(roomHub.roomConnectionCount("ROOM-E")).toBe(0);
  });

  it("does not throw when a listener close callback fails", () => {
    roomHub.subscribe(
      "ROOM-H",
      "user-h",
      "session-h",
      () => undefined,
      () => {
        throw new Error("close failed");
      },
    );

    expect(() => roomHub.disconnectSession("session-h")).not.toThrow();
    expect(roomHub.roomConnectionCount("ROOM-H")).toBe(0);
  });

  it("disconnects every session of a user across rooms, leaving other users alone", () => {
    const closed: string[] = [];
    roomHub.subscribe(
      "ROOM-F",
      "user-f",
      "session-f1",
      () => undefined,
      () => closed.push("f1"),
    );
    roomHub.subscribe(
      "ROOM-G",
      "user-f",
      "session-f2",
      () => undefined,
      () => closed.push("f2"),
    );
    roomHub.subscribe(
      "ROOM-F",
      "user-other",
      "session-other",
      () => undefined,
      () => closed.push("other"),
    );

    expect(roomHub.disconnectUserEverywhere("user-f")).toBe(2);
    expect(closed.sort()).toEqual(["f1", "f2"]);
    expect(roomHub.roomConnectionCount("ROOM-F")).toBe(1);
    expect(roomHub.roomConnectionCount("ROOM-G")).toBe(0);

    roomHub.disconnectUser("ROOM-F", "user-other");
    expect(roomHub.roomConnectionCount("ROOM-F")).toBe(0);
  });
});

describe("game realtime hub", () => {
  it("disconnects only the target session across games", () => {
    const closed: string[] = [];
    gameHub.subscribe(
      "GAME-A",
      "user-a",
      "session-a1",
      () => undefined,
      () => closed.push("a1"),
    );
    gameHub.subscribe(
      "GAME-B",
      "user-a",
      "session-a2",
      () => undefined,
      () => closed.push("a2"),
    );
    gameHub.subscribe(
      "GAME-A",
      "user-other",
      "session-other",
      () => undefined,
      () => closed.push("other"),
    );

    expect(gameHub.disconnectSession("session-a1")).toBe(1);
    expect(closed).toEqual(["a1"]);
    expect(gameHub.roomConnectionCount("GAME-A")).toBe(1);
    expect(gameHub.roomConnectionCount("GAME-B")).toBe(1);

    expect(gameHub.disconnectSessions(["session-a2", "missing"])).toBe(1);
    expect(closed).toEqual(["a1", "a2"]);
    expect(gameHub.roomConnectionCount("GAME-B")).toBe(0);

    gameHub.disconnectUserEverywhere("user-other");
    expect(gameHub.roomConnectionCount("GAME-A")).toBe(0);
  });

  it("does not disconnect anything for an unknown session id", () => {
    const closed: string[] = [];
    gameHub.subscribe(
      "GAME-C",
      "user-c",
      "session-c",
      () => undefined,
      () => closed.push("c"),
    );

    expect(gameHub.disconnectSession("missing-session")).toBe(0);
    expect(closed).toEqual([]);
    expect(gameHub.roomConnectionCount("GAME-C")).toBe(1);

    gameHub.disconnectSession("session-c");
    expect(gameHub.roomConnectionCount("GAME-C")).toBe(0);
  });

  it("does not throw when a listener close callback fails", () => {
    gameHub.subscribe(
      "GAME-D",
      "user-d",
      "session-d",
      () => undefined,
      () => {
        throw new Error("close failed");
      },
    );

    expect(() => gameHub.disconnectSession("session-d")).not.toThrow();
    expect(gameHub.roomConnectionCount("GAME-D")).toBe(0);
  });
});
