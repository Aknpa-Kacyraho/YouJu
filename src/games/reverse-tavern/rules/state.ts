import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  CHARACTER_IDS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  TOTAL_CHAPTERS,
} from "./characters";
import type { PlayerState, ReverseState } from "./types";

const relationshipSchema = z.object({
  rin: z.number().int().min(0).max(5),
  sumi: z.number().int().min(0).max(5),
  chikage: z.number().int().min(0).max(5),
  ritsu: z.number().int().min(0).max(5),
});

const choiceSchema = z.object({
  chapter: z.number().int().min(1).max(TOTAL_CHAPTERS),
  focus: z.enum(CHARACTER_IDS),
  response: z.string().min(1).max(40),
  vote: z.string().min(1).max(40),
});

const playerSchema = z.object({
  seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
  ocName: z.string().min(1).max(40),
  relationships: relationshipSchema,
  memories: z.array(z.string()).max(60),
  clues: z.array(z.string()).max(40),
  choices: z.array(choiceSchema).max(TOTAL_CHAPTERS),
});

const noteSchema = z.object({
  chapter: z.number().int().min(1).max(TOTAL_CHAPTERS),
  seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
  author: z.string().min(1).max(40),
  body: z.string().min(1).max(100),
});

const legacyStateSchema = z.object({
  version: z.literal(1),
  phase: z.enum(["playing", "finished"]),
  chapter: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  players: z.array(playerSchema).min(MIN_PLAYERS).max(MAX_PLAYERS),
  shared: z.object({
    publicLog: z
      .array(
        z.object({
          chapter: z.number().int().min(1).max(TOTAL_CHAPTERS),
          title: z.string().min(1),
          result: z.string().min(1),
        }),
      )
      .max(TOTAL_CHAPTERS),
    lastResult: z.array(z.string()).max(3).nullable(),
    lastWinner: z.string().nullable(),
  }),
  outcome: z
    .object({
      title: z.string().min(1),
      summary: z.array(z.string()).max(4),
    })
    .nullable(),
});

const stateSchema = legacyStateSchema.omit({ version: true }).extend({
  version: z.literal(2),
  shared: legacyStateSchema.shape.shared.extend({
    notes: z.array(noteSchema).max(MAX_PLAYERS * TOTAL_CHAPTERS),
  }),
});

function emptyRelationships() {
  return { rin: 0, sumi: 0, chikage: 0, ritsu: 0 };
}

export function createReverseState(
  players: readonly PlayerRef[],
  seed: string,
): ReverseState {
  void seed;
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`reverse-tavern requires ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  }
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  if (seats.some((seat, index) => seat !== index)) {
    throw new Error("reverse-tavern seats must be contiguous from 0");
  }

  const playerStates: PlayerState[] = seats.map((seat) => {
    const source = players.find((player) => player.seat === seat)!;
    return {
      seat,
      ocName: source.displayName,
      relationships: emptyRelationships(),
      memories: [],
      clues: [],
      choices: [],
    };
  });

  return {
    version: 2,
    phase: "playing",
    chapter: 1 as const,
    players: playerStates,
    shared: {
      publicLog: [],
      lastResult: null,
      lastWinner: null,
      notes: [],
    },
    outcome: null,
  };
}

export function parseReverseState(input: unknown): ReverseState {
  if (
    typeof input === "object" &&
    input !== null &&
    (input as { version?: unknown }).version === 1
  ) {
    return migrateReverseState(input, 1);
  }
  return stateSchema.parse(input);
}

export function migrateReverseState(
  input: unknown,
  fromVersion: number,
): ReverseState {
  if (fromVersion === 1) {
    const legacy = legacyStateSchema.parse(input);
    return stateSchema.parse({
      ...legacy,
      version: 2,
      shared: {
        ...legacy.shared,
        notes: [],
      },
    });
  }
  if (fromVersion === 2) {
    return stateSchema.parse(input);
  }
  throw new Error(`unsupported reverse-tavern state version ${fromVersion}`);
}

export function runtimeReverseStatus(state: ReverseState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
