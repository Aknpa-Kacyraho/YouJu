import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import { projectReverseTavern, SCENE_CALLBACKS } from "@/games/reverse-tavern/projection";
import { CHAPTERS } from "@/games/reverse-tavern/rules/chapters";
import { resolveReverseChapter } from "@/games/reverse-tavern/rules/actions";
import {
  createReverseState,
  migrateReverseState,
  parseReverseState,
} from "@/games/reverse-tavern/rules/state";
import type { ReverseState } from "@/games/reverse-tavern/rules/types";

function players(count = 2) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `调查员${seat + 1}`,
  }));
}

function action(
  seat: number,
  focus: "rin" | "sumi" | "chikage" | "ritsu",
  response: string,
  vote: string,
): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "chapter",
      payload: { focus, response, vote },
    },
  };
}

function play(
  state: ReverseState,
  actions: Array<{ seat: number; action: GameAction }>,
) {
  const result = resolveReverseChapter(state, actions, { now: 1_700_000_000_000 });
  if (!result.ok) throw new Error(result.error.code);
  return result.value.state;
}

describe("reverse tavern setup", () => {
  it("creates a 2p story at chapter one", () => {
    const state = createReverseState(players(2), "reverse-test");
    expect(state.version).toBe(2);
    expect(state.chapter).toBe(1);
    expect(state.phase).toBe("playing");
    expect(state.players).toHaveLength(2);
    expect(state.players[0]?.memories).toEqual([]);
    expect(state.shared.publicLog).toEqual([]);
    expect(state.shared.notes).toEqual([]);
  });

  it("migrates version 1 state and preserves six chapter progress", () => {
    const state = createReverseState(players(2), "reverse-migrate");
    state.chapter = 3;
    const legacy = { ...state, version: 1 };
    const migrated = parseReverseState(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.chapter).toBe(3);
    expect(migrated.shared.notes).toEqual([]);
    expect(migrateReverseState(legacy, 1).version).toBe(2);
  });
});

describe("reverse tavern chapters", () => {
  it("resolves private choices and a tied public vote with the chapter rule", () => {
    const state = createReverseState(players(2), "reverse-day");
    const change = play(state, [
      action(0, "sumi", "point-mismatch", "record"),
      action(1, "rin", "ask-partner", "open"),
    ]);

    expect(change.chapter).toBe(2);
    expect(change.players[0]?.relationships.sumi).toBe(2);
    expect(change.players[1]?.relationships.rin).toBe(2);
    expect(change.players[0]?.memories.at(-1)).toContain("死亡之后的雨");
    expect(change.players[1]?.memories.some((line) => line.includes("你当时主张"))).toBe(true);
    expect(change.shared.publicLog[0]?.result).toContain("字体");
    expect(change.shared.lastWinner).toBe("record");
  });

  it("keeps other players' private choices out of the projection", () => {
    const state = createReverseState(players(2), "reverse-project");
    const change = play(state, [
      action(0, "sumi", "point-mismatch", "record"),
      action(1, "rin", "ask-partner", "open"),
    ]);
    const view = projectReverseTavern(change, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    const serialized = JSON.stringify(view);
    expect(view.you.memories.join("")).toContain("死亡之后的雨");
    expect(serialized).not.toContain("凛提到");
    expect(serialized).not.toContain("调查员2");
    expect(serialized).not.toContain("你当时主张");
  });

  it("lets a character bring up the player's earlier choice in a later chapter", () => {
    const state = createReverseState(players(2), "reverse-callback");
    const change = play(state, [
      action(0, "sumi", "point-mismatch", "record"),
      action(1, "rin", "ask-partner", "open"),
    ]);
    const first = projectReverseTavern(change, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(first.chapterContent.privateScenes.sumi.callback).toContain(
      "相不相信自己死了",
    );
    expect(first.chapterContent.privateScenes.rin.callback).toBeUndefined();

    const second = projectReverseTavern(change, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });
    expect(second.chapterContent.privateScenes.rin.callback).toContain(
      "第三条规矩",
    );
    expect(second.chapterContent.privateScenes.sumi.callback).toBeUndefined();
  });

  it("all scene callbacks point to real earlier choices", () => {
    for (const callback of SCENE_CALLBACKS) {
      expect(callback.previousChapter).toBeLessThan(callback.chapter);
      const source = CHAPTERS[callback.previousChapter as 1 | 2 | 3 | 4 | 5 | 6];
      const scene = source.privateScenes[callback.character];
      expect(
        scene.options.some((option) => option.id === callback.response),
      ).toBe(true);
      expect(
        CHAPTERS[callback.chapter as 1 | 2 | 3 | 4 | 5 | 6].privateScenes[
          callback.character
        ],
      ).toBeTruthy();
    }
  });

  it("carries a chapter-three choice into the finale callback", () => {
    let current = createReverseState(players(2), "reverse-finale-callback");
    const rounds = [
      ["sumi", "point-mismatch", "record"],
      ["sumi", "ask-fear", "wall"],
      ["ritsu", "cover-for-him", "coordinate"],
      ["ritsu", "listen-first", "question"],
      ["ritsu", "find-sister", "copy"],
    ] as const;
    for (const [focus, response, vote] of rounds) {
      current = play(current, [
        action(0, focus, response, vote),
        action(1, focus, response, vote),
      ]);
    }
    const view = projectReverseTavern(current, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.chapter).toBe(6);
    expect(view.chapterContent.privateScenes.ritsu.callback).toContain(
      "关掉了定位",
    );
  });

  it("finishes after six chapters with a volume ending", () => {
    let current = createReverseState(players(2), "reverse-finish");
    const votes = ["seal", "wall", "follow", "hide", "copy", "anchor"];
    const responses = ["point-mismatch", "ask-fear", "record-route", "ask-room", "ask-real", "both-count"];
    for (let index = 0; index < 6; index += 1) {
      current = play(current, [
        action(0, "sumi", responses[index]!, votes[index]!),
        action(1, "sumi", responses[index]!, votes[index]!),
      ]);
    }
    expect(current.phase).toBe("finished");
    expect(current.outcome?.title).toContain("地图上没有的房间");
    expect(current.shared.publicLog).toHaveLength(6);
    const view = projectReverseTavern(current, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.outcome).not.toBeNull();
    expect(view.outcome?.personal.length).toBeGreaterThan(0);
  });

  it("changes the next chapter opening based on the public vote", () => {
    const state = createReverseState(players(2), "reverse-variant");
    const record = play(state, [
      action(0, "sumi", "help-sort", "record"),
      action(1, "rin", "ask-partner", "record"),
    ]);
    const recordView = projectReverseTavern(record, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(recordView.chapterContent.publicText.join("")).toContain(
      "记录被澄锁进地图柜",
    );

    const sealed = play(state, [
      action(0, "sumi", "help-sort", "seal"),
      action(1, "rin", "ask-partner", "seal"),
    ]);
    const sealedView = projectReverseTavern(sealed, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(sealedView.chapterContent.publicText.join("")).toContain(
      "封存钥匙的决定",
    );
    expect(sealedView.shared.lastWinnerLabel).toContain("封存");
  });

  it("supports four players through the first chapter", () => {
    const state = createReverseState(players(4), "reverse-four");
    const change = play(state, [
      action(0, "rin", "ask-rules", "seal"),
      action(1, "sumi", "point-mismatch", "record"),
      action(2, "chikage", "ask-date", "open"),
      action(3, "ritsu", "ask-old-book", "record"),
    ]);
    expect(change.chapter).toBe(2);
    expect(change.shared.lastWinner).toBe("record");
    expect(change.players).toHaveLength(4);
    expect(change.shared.lastResult).toHaveLength(2);
    expect(change.shared.lastResult?.[1]).toContain(
      "票数没有让所有人改变主意",
    );
    expect(change.shared.lastResult?.[1]).toContain("封存");
  });
});
