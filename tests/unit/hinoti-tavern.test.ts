import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import { projectTavern } from "@/games/hinoti-tavern/projection";
import { resolveTavernDay } from "@/games/hinoti-tavern/rules/actions";
import { getCharacterScene, warmthFor } from "@/games/hinoti-tavern/rules/scenes";
import {
  createTavernState,
  migrateTavernState,
  parseTavernState,
} from "@/games/hinoti-tavern/rules/state";
import type {
  ActionType,
  SceneChoice,
  TavernState,
} from "@/games/hinoti-tavern/rules/types";

function players(count = 2) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `P${seat + 1}`,
  }));
}

function action(
  seat: number,
  type: ActionType,
  vote: "go" | "stay" = "go",
): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "day",
      payload: { action: type, vote },
    },
  };
}

function play(state: TavernState, actions: Array<{ seat: number; action: GameAction }>) {
  const result = resolveTavernDay(state, actions, { now: 1_700_000_000_000 });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe("hinoti tavern setup", () => {
  it("creates a 2p tavern with goals, resources and day 1", () => {
    const state = createTavernState(players(2), "tavern-test");
    expect(state.players).toHaveLength(2);
    expect(new Set(state.players.map((p) => p.goal)).size).toBe(2);
    expect(state.resources).toMatchObject({
      funds: 12000,
      stamina: 5,
      intel: 1,
      clues: 0,
    });
    expect(state.day).toBe(1);
    expect(state.phase).toBe("playing");
  });
});

describe("hinoti tavern days", () => {
  it("resolves one day, gains resources and advances", () => {
    const state = createTavernState(players(2), "tavern-day");
    const change = play(state, [
      action(0, "investigate"),
      action(1, "ask-mira"),
    ]);
    expect(change.state.day).toBe(2);
    expect(change.state.resources.clues).toBe(1);
    expect(change.state.resources.intel).toBe(3);
    expect(change.state.players[0]?.relationships.mira).toBe(0);
    expect(change.state.players[1]?.relationships.mira).toBe(1);
    expect(change.state.history).toHaveLength(1);
    expect(change.state.players[0]?.privateLog.at(-1)).toContain("旧校舍");
  });

  it("lets a character scene choice change the outcome", () => {
    const state = createTavernState(players(2), "tavern-choice");
    const change = play(state, [
      {
        seat: 0,
        action: {
          actionId: crypto.randomUUID(),
          type: "day",
          payload: { action: "ask-mira", vote: "stay", choice: "care" },
        },
      },
      {
        seat: 1,
        action: {
          actionId: crypto.randomUUID(),
          type: "day",
          payload: { action: "ask-shiel", vote: "stay", choice: "play" },
        },
      },
    ]);
    expect(change.state.players[0]?.relationships.mira).toBe(2);
    expect(change.state.players[0]?.relationships.shiel).toBe(0);
    expect(change.state.players[1]?.relationships.shiel).toBe(2);
    expect(change.state.players[0]?.privateLog.at(-1)).toContain("被你看出来了");
    expect(change.state.players[0]?.sceneChoices).toEqual([
      { day: 1, character: "mira", choice: "care" },
    ]);
    expect(change.state.players[1]?.sceneChoices).toEqual([
      { day: 1, character: "shiel", choice: "play" },
    ]);
  });

  it("remembers repeated warm choices in the day five scene", () => {
    const choices: SceneChoice[] = [
      { day: 1, character: "mira", choice: "care" },
      { day: 2, character: "mira", choice: "care" },
    ];
    expect(warmthFor("mira", choices)).toBe(2);
    const scene = getCharacterScene("mira", 5, choices);
    expect(scene.title).toContain("最后一杯茶");
    expect(scene.body).toContain("一直记得");
    expect(scene.options[0]?.label).toContain("那杯茶");
  });

  it("keeps a task-focused route distant on day five", () => {
    const choices: SceneChoice[] = [
      { day: 1, character: "mira", choice: "work" },
      { day: 2, character: "mira", choice: "work" },
    ];
    const scene = getCharacterScene("mira", 5, choices);
    expect(scene.title).toBe("最后一杯茶");
    expect(scene.body).not.toContain("一直记得");
    expect(warmthFor("mira", choices)).toBe(0);
  });

  it("migrates version 1 state without scene choices", () => {
    const state = createTavernState(players(2), "tavern-migrate");
    const legacy = { ...state, version: 1 };
    const migrated = parseTavernState(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.players.every((player) => player.sceneChoices.length === 0)).toBe(true);
    expect(migrateTavernState(legacy, 1).version).toBe(2);
  });

  it("reveals only the viewer's goal and private log", () => {
    const state = createTavernState(players(2), "tavern-projection");
    const view = projectTavern(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.you.goal).toBe(state.players[0]?.goal);
    expect(view.you.privateLog.length).toBeGreaterThan(0);
    expect(view.you.sceneChoices).toEqual(state.players[0]?.sceneChoices);
    state.players[1]!.sceneChoices.push({
      day: 1,
      character: "shiel",
      choice: "secret-play",
    });
    const serialized = JSON.stringify(
      projectTavern(state, { kind: "player", userId: "user-0", seat: 0 }),
    );
    expect(serialized).not.toContain(state.players[1]!.goal);
    expect(serialized).not.toContain("secret-play");
    expect(serialized).not.toContain("user-1");
  });

  it("finishes after five days and computes goals", () => {
    const state = createTavernState(players(2), "tavern-finish");
    let current = state;
    for (let guard = 0; guard < 5 && current.phase === "playing"; guard += 1) {
      const actions = current.players.map((player) =>
        action(
          player.seat,
          current.resources.stamina > 1 ? "investigate" : "rest",
          "go",
        ),
      );
      const change = play(current, actions);
      current = change.state;
    }
    expect(current.phase).toBe("finished");
    expect(current.outcome).not.toBeNull();
    expect(current.outcome?.goals).toHaveLength(2);
    expect(current.outcome?.ending).toMatch(/truth|mist/);
    expect(current.outcome?.epilogue.length).toBeGreaterThan(0);
    const view = projectTavern(current, { kind: "player", userId: "user-0", seat: 0 });
    expect(view.you.personalEpilogue.length).toBeGreaterThan(0);
  });

  it("supports four players through five days", () => {
    let current = createTavernState(players(4), "tavern-four");
    for (let guard = 0; guard < 5 && current.phase === "playing"; guard += 1) {
      const actions = current.players.map((player) =>
        action(player.seat, player.seat % 2 === 0 ? "investigate" : "ask-mira", "go"),
      );
      current = play(current, actions).state;
    }
    expect(current.phase).toBe("finished");
    expect(current.outcome?.goals).toHaveLength(4);
    expect(current.history).toHaveLength(5);
  });

  it("is deterministic across many seeds", () => {
    for (let index = 0; index < 100; index += 1) {
      const seed = `tavern-seed-${index}`;
      const state = createTavernState(players(2), seed);
      expect(state.players[0]?.goal).toBe(
        createTavernState(players(2), seed).players[0]?.goal,
      );
    }
  });
});
