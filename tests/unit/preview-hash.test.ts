import { describe, expect, it } from "vitest";
import {
  buildPreviewHash,
  hashSubmissionPayload,
  type PreviewHashInput,
} from "@/platform/persistent/settlement/preview-hash";
import type { JsonValue } from "@/games/shared/json";

function baseInput(): PreviewHashInput {
  return {
    gameType: "persistent-fixture",
    gameId: "game-1",
    dayNumber: 1,
    gameRevision: 3,
    schemaVersion: 1,
    rulesVersion: 1,
    settlementSeed: "seed-1",
    settlementNow: 1_700_000_002_000,
    players: [
      { userId: "user-0", seat: 0 },
      { userId: "user-1", seat: 1 },
      { userId: "user-2", seat: 2 },
    ],
    submissions: [
      {
        submissionId: "submission-0",
        revisionId: "revision-0-1",
        gamePlayerId: "player-0",
        userId: "user-0",
        seat: 0,
        revision: 1,
        requestId: "request-0",
        payload: { value: 7 },
      },
      {
        submissionId: "submission-1",
        revisionId: "revision-1-1",
        gamePlayerId: "player-1",
        userId: "user-1",
        seat: 1,
        revision: 1,
        requestId: "request-1",
        payload: { value: 3 },
      },
    ],
  };
}

describe("P3-3-1 preview hash", () => {
  it("is stable for equivalent inputs regardless of order", () => {
    const input = baseInput();
    const reversed: PreviewHashInput = {
      ...input,
      players: [...input.players].reverse(),
      submissions: [...input.submissions].reverse().map((submission) => ({
        ...submission,
        payload: {
          value: (submission.payload as { value: number }).value,
        },
      })),
    };

    expect(buildPreviewHash(input)).toMatch(/^[a-f0-9]{64}$/u);
    expect(buildPreviewHash(input)).toBe(buildPreviewHash(reversed));
    expect(hashSubmissionPayload({ a: 1, b: 2 })).toBe(
      hashSubmissionPayload({ b: 2, a: 1 }),
    );
  });

  it("binds seed, revision, rules version and submission revision", () => {
    const input = baseInput();
    const hash = buildPreviewHash(input);

    expect(
      buildPreviewHash({ ...input, settlementSeed: "seed-2" }),
    ).not.toBe(hash);
    expect(
      buildPreviewHash({ ...input, settlementNow: 1_700_000_003_000 }),
    ).not.toBe(hash);
    expect(buildPreviewHash({ ...input, gameRevision: 4 })).not.toBe(hash);
    expect(buildPreviewHash({ ...input, rulesVersion: 2 })).not.toBe(hash);
    expect(buildPreviewHash({ ...input, schemaVersion: 2 })).not.toBe(hash);

    const changedRevision = {
      ...input,
      submissions: input.submissions.map((submission, index) =>
        index === 0
          ? {
              ...submission,
              revisionId: "revision-0-2",
              revision: 2,
              requestId: "request-0-2",
              payload: { value: 8 } as JsonValue,
            }
          : submission,
      ),
    };
    expect(buildPreviewHash(changedRevision)).not.toBe(hash);
  });
});
