import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acceptRoomSnapshot,
  classifyRoomSseProbe,
  mergeRoomMessages,
  parseRoomReady,
} from "@/components/rooms/room-sse-sync";
import {
  connectionIssueMessage,
  connectionPhaseLabel,
  nextConnectionIssue,
} from "@/components/rooms/connection-feedback";
import {
  acceptGameSnapshot,
  classifyGameSseProbe,
  parseGameReady,
} from "@/games/demo-quick/ui/game-sse-sync";
import { fetchWrite, WriteTimeoutError } from "@/components/rooms/write-request";

interface TestMessage {
  id: string;
  createdAt: string;
  deleted: boolean;
  body: string;
}

function message(
  id: string,
  createdAt: string,
  deleted = false,
  body = id,
): TestMessage {
  return { id, createdAt, deleted, body };
}

describe("room snapshot version guard", () => {
  it("accepts the first snapshot and rejects older versions", () => {
    const newer = { version: 5, name: "new" };
    expect(acceptRoomSnapshot(null, newer)).toBe(newer);
    expect(acceptRoomSnapshot(newer, { version: 4, name: "old" })).toBe(newer);
    expect(acceptRoomSnapshot(newer, { version: 5, name: "equal" }).name).toBe(
      "equal",
    );
    expect(acceptRoomSnapshot(newer, { version: 6, name: "latest" }).name).toBe(
      "latest",
    );
  });
});

describe("game snapshot revision guard", () => {
  it("accepts the first snapshot and rejects older revisions", () => {
    const newer = { revision: 5, phase: "PLAYING" };
    expect(acceptGameSnapshot(null, newer)).toBe(newer);
    expect(acceptGameSnapshot(newer, { revision: 4, phase: "OLD" })).toBe(newer);
    expect(
      acceptGameSnapshot(newer, { revision: 5, phase: "EQUAL" }).phase,
    ).toBe("EQUAL");
    expect(
      acceptGameSnapshot(newer, { revision: 6, phase: "LATEST" }).phase,
    ).toBe("LATEST");
  });
});

describe("room message merge", () => {
  it("does not resurrect a deleted message from an older response", () => {
    const deleted = message("m1", "2026-11-26T00:00:00.000Z", true, "");
    const older = message("m1", "2026-11-26T00:00:00.000Z", false, "secret");
    expect(mergeRoomMessages([deleted], [older])).toEqual([deleted]);
  });

  it("accepts a newer deletion and keeps new messages", () => {
    const live = message("m1", "2026-11-26T00:00:00.000Z", false, "hello");
    const deleted = message("m1", "2026-11-26T00:00:00.000Z", true, "");
    const second = message("m2", "2026-11-26T00:01:00.000Z");
    expect(mergeRoomMessages([live], [deleted, second])).toEqual([
      deleted,
      second,
    ]);
  });

  it("deduplicates and sorts by time then id", () => {
    const late = message("b", "2026-11-26T00:02:00.000Z");
    const early = message("a", "2026-11-26T00:01:00.000Z");
    expect(mergeRoomMessages([late], [early, late])).toEqual([early, late]);
  });
});

describe("ready payload parsing", () => {
  it("parses room status and version", () => {
    expect(
      parseRoomReady(JSON.stringify({ status: "CLOSED", version: 4 })),
    ).toEqual({ status: "CLOSED", version: 4 });
    expect(parseRoomReady("not-json")).toBeNull();
    expect(parseRoomReady(JSON.stringify({ status: "UNKNOWN" }))).toEqual({
      status: undefined,
      version: undefined,
    });
  });

  it("parses game status, finished and revision", () => {
    expect(
      parseGameReady(
        JSON.stringify({ status: "FINISHED", finished: true, revision: 9 }),
      ),
    ).toEqual({ status: "FINISHED", finished: true, revision: 9 });
    expect(parseGameReady("[]")).toBeNull();
  });
});

describe("connection feedback", () => {
  it("maps shared connection phases consistently", () => {
    expect(connectionPhaseLabel("online")).toBe("实时已连接");
    expect(connectionPhaseLabel("offline")).toBe("离线");
    expect(connectionPhaseLabel("reconnecting")).toBe("重连中…");
    expect(connectionPhaseLabel("forbidden")).toBe("无访问权限");
    expect(connectionPhaseLabel("rate-limited")).toBe("连接数已达上限");
    expect(connectionPhaseLabel("unavailable")).toBe("实时连接不可用");
  });

  it("keeps connection issue text separate from ordinary errors", () => {
    expect(connectionIssueMessage("rate-limited")).toContain("连接数已达上限");
    expect(connectionIssueMessage("unavailable")).toContain("实时连接不可用");
    expect(connectionIssueMessage(null)).toBeNull();
    expect(
      nextConnectionIssue("rate-limited", { type: "reconcile-success" }),
    ).toBe("rate-limited");
    expect(
      nextConnectionIssue(null, {
        type: "failure",
        issue: "rate-limited",
      }),
    ).toBe("rate-limited");
    expect(nextConnectionIssue("rate-limited", { type: "connected" })).toBeNull();
    expect(nextConnectionIssue("unavailable", { type: "closed" })).toBeNull();
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("write request timeout", () => {
  it("sends a non-idempotent write only once on timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (
        _input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("aborted"));
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = fetchWrite("/api/rooms/CODE/messages", {
      method: "POST",
    }, 50);
    const rejected = expect(request).rejects.toBeInstanceOf(WriteTimeoutError);

    await vi.advanceTimersByTimeAsync(50);
    await rejected;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("SSE failure classification", () => {
  it("classifies room probe responses", () => {
    expect(classifyRoomSseProbe(401, null)).toBe("unauthenticated");
    expect(classifyRoomSseProbe(403, null)).toBe("forbidden");
    expect(classifyRoomSseProbe(404, null)).toBe("forbidden");
    expect(classifyRoomSseProbe(429, null)).toBe("rate-limited");
    expect(classifyRoomSseProbe(200, false)).toBe("forbidden");
    expect(classifyRoomSseProbe(200, true)).toBe("unavailable");
    expect(classifyRoomSseProbe(200, null)).toBe("unavailable");
    expect(classifyRoomSseProbe(500, null)).toBe("unavailable");
  });

  it("classifies game probe responses", () => {
    expect(classifyGameSseProbe(401)).toBe("unauthenticated");
    expect(classifyGameSseProbe(403)).toBe("forbidden");
    expect(classifyGameSseProbe(404)).toBe("forbidden");
    expect(classifyGameSseProbe(429)).toBe("rate-limited");
    expect(classifyGameSseProbe(200)).toBe("unavailable");
    expect(classifyGameSseProbe(500)).toBe("unavailable");
  });
});
