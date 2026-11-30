import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  defineGame,
  type GameContext,
  type GameDefinition,
  type GameAction,
} from "@/games/contract";
import { GameRegistry } from "@/games/registry";

interface TestState {
  turn: number;
}

interface TestView {
  turn: number;
  seat: number;
}

const stateSchema = z.object({ turn: z.number().int().nonnegative() });

function makeDefinition(
  overrides: Partial<GameDefinition<TestState, TestView>> = {},
): GameDefinition<TestState, TestView> {
  return {
    meta: {
      id: "test-game",
      name: "Test Game",
      description: "contract test",
      modes: ["quick"],
      players: { min: 1, max: 4 },
      tags: ["test"],
    },
    stateVersion: 1,
    configSchema: z.object({}),
    parseState: (input) => stateSchema.parse(input),
    create: () => ({ turn: 0 }),
    act: (
      state: TestState,
      action: GameAction,
    ) => {
      if (action.type !== "bump") {
        return {
          ok: false,
          error: { code: "BAD_ACTION", message: "unknown action" },
        };
      }
      return { ok: true, value: { state: { turn: state.turn + 1 } } };
    },
    project: (state, viewer) => ({ turn: state.turn, seat: viewer.seat }),
    runtimeStatus: () => ({ phase: "playing", deadlineAt: null, finished: false }),
    ...overrides,
  };
}

describe("game contract", () => {
  it("creates a type-erased definition that platform code can call", () => {
    const definition = defineGame(makeDefinition());

    expect(definition.meta.id).toBe("test-game");
    expect(definition.create({
      mode: "quick",
      players: [],
      config: {},
      seed: "seed",
      now: 1,
    })).toEqual({ turn: 0 });
    expect(definition.project({ turn: 2 }, { kind: "player", userId: "u", seat: 1 })).toEqual({
      turn: 2,
      seat: 1,
    });

    const result = definition.act?.(
      { turn: 0 },
      { actionId: "a1", type: "bump", payload: {} },
      { now: 1, actor: { userId: "u", seat: 0 } },
    );
    expect(result).toEqual({ ok: true, value: { state: { turn: 1 } } });
  });

  it("requires act for quick games and settle for persistent games", () => {
    expect(() =>
      defineGame(makeDefinition({ act: undefined })),
    ).toThrow("must implement act");

    expect(() =>
      defineGame(
        makeDefinition({
          meta: {
            ...makeDefinition().meta,
            modes: ["persistent"],
          },
          act: undefined,
          settle: undefined,
        }),
      ),
    ).toThrow("must implement settle");
  });

  it("validates stateVersion and player range", () => {
    expect(() =>
      defineGame(makeDefinition({ stateVersion: 0 })),
    ).toThrow("stateVersion");

    expect(() =>
      defineGame(
        makeDefinition({
          meta: {
            ...makeDefinition().meta,
            players: { min: 4, max: 2 },
          },
        }),
      ),
    ).toThrow("player range");
  });

  it("passes injected time and does not require system time", () => {
    const act = (state: TestState, _action: GameAction, ctx: GameContext) => ({
      ok: true as const,
      value: { state: { turn: state.turn + ctx.now } },
    });
    const definition = defineGame(makeDefinition({ act }));

    expect(
      definition.act?.(
        { turn: 1 },
        { actionId: "a2", type: "bump", payload: {} },
        { now: 10, actor: { userId: "u", seat: 0 } },
      ),
    ).toEqual({ ok: true, value: { state: { turn: 11 } } });
  });
});

describe("game registry", () => {
  it("registers, finds, lists, and rejects duplicates", () => {
    const registry = new GameRegistry();
    const definition = defineGame(makeDefinition());

    registry.register(definition);
    expect(registry.has("test-game")).toBe(true);
    expect(registry.get("test-game").meta.id).toBe("test-game");
    expect(registry.list()).toHaveLength(1);
    expect(() => registry.register(definition)).toThrow("already registered");
    expect(() => registry.get("missing-game")).toThrow("Unknown game type");
  });
});
