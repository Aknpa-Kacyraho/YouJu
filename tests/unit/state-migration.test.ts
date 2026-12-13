import { describe, expect, it } from "vitest";
import type { AnyGameDefinition } from "@/games/contract";
import { parseGameState } from "@/platform/engine/definitions";

type TestState = { version: number; note?: string };

const definition = {
  meta: {
    id: "migration-test",
    name: "迁移测试",
    description: "",
    modes: ["quick"],
    players: { min: 1, max: 2 },
    tags: [],
  },
  stateVersion: 2,
  configSchema: {
    safeParse: () => ({ success: true, data: {} }),
  },
  create: (): TestState => ({ version: 2 }),
  parseState: (input: unknown): TestState => {
    const state = input as TestState;
    if (state.version !== 2) {
      throw new Error(`unexpected state version ${String(state.version)}`);
    }
    return state;
  },
  migrateState: (input: unknown, fromVersion: number): TestState => ({
    ...(input as TestState),
    version: 2,
    note: `migrated-from-${fromVersion}`,
  }),
  project: () => null,
  runtimeStatus: () => ({ phase: "playing", deadlineAt: null, finished: false }),
} as unknown as AnyGameDefinition;

describe("parseGameState version fallback", () => {
  it("migrates states without an internal version using the stored schema version", () => {
    const state = parseGameState(definition, { note: "legacy" }, 1) as TestState;
    expect(state).toEqual({
      version: 2,
      note: "migrated-from-1",
    });
  });

  it("prefers the internal version when it is present", () => {
    const state = parseGameState(
      definition,
      { version: 2, note: "already-current" },
      1,
    ) as TestState;
    expect(state).toEqual({ version: 2, note: "already-current" });
  });

  it("migrates an older internal version even if the stored version is newer", () => {
    const state = parseGameState(
      definition,
      { version: 1, note: "legacy" },
      2,
    ) as TestState;
    expect(state.note).toBe("migrated-from-1");
  });

  it("is repeatable because migrations are pure functions", () => {
    const first = parseGameState(
      definition,
      { note: "legacy" },
      1,
    ) as TestState;
    const second = parseGameState(definition, first, 1) as TestState;
    expect(second).toEqual(first);
  });
});
