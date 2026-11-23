import { describe, expect, it } from "vitest";
import { roomHub } from "@/platform/realtime/room-hub";

describe("room realtime hub", () => {
  it("isolates rooms and cleans up listeners", () => {
    const received: string[] = [];
    const unsubscribeA = roomHub.subscribe("ROOM-A", "user-a", (event) => {
      received.push(`A:${event.type}`);
    });
    const unsubscribeB = roomHub.subscribe("ROOM-B", "user-b", (event) => {
      received.push(`B:${event.type}`);
    });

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
      roomHub.subscribe("ROOM-C", "user-c", () => undefined),
      roomHub.subscribe("ROOM-C", "user-c", () => undefined),
    ];

    expect(roomHub.userConnectionCount("ROOM-C", "user-c")).toBe(2);
    expect(roomHub.roomConnectionCount("ROOM-C")).toBe(2);

    for (const unsubscribe of unsubscribers) unsubscribe();
    expect(roomHub.userConnectionCount("ROOM-C", "user-c")).toBe(0);
  });
});
