import { createHash } from "node:crypto";
import type { JsonValue } from "@/games/shared/json";

export interface PreviewHashPlayer {
  userId: string;
  seat: number;
}

export interface PreviewHashSubmission {
  submissionId: string;
  revisionId: string;
  gamePlayerId: string;
  userId: string;
  seat: number;
  revision: number;
  requestId: string;
  payload: JsonValue;
}

export interface PreviewHashInput {
  gameType: string;
  gameId: string;
  dayNumber: number;
  gameRevision: number;
  schemaVersion: number;
  rulesVersion: number;
  settlementSeed: string;
  settlementNow: number;
  players: readonly PreviewHashPlayer[];
  submissions: readonly PreviewHashSubmission[];
}

function canonicalize(value: JsonValue): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  }
  const record = value as { [key: string]: JsonValue };
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalize(record[key]!)}`)
    .join(",")}}`;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashSubmissionPayload(payload: JsonValue): string {
  return sha256(canonicalize(payload));
}

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareSubmission(
  left: PreviewHashSubmission,
  right: PreviewHashSubmission,
): number {
  if (left.seat !== right.seat) return left.seat - right.seat;
  return compareText(left.userId, right.userId);
}

export function buildPreviewHash(input: PreviewHashInput): string {
  const players = [...input.players]
    .sort((left, right) => {
      if (left.seat !== right.seat) return left.seat - right.seat;
      return compareText(left.userId, right.userId);
    })
    .map((player) => ({
      userId: player.userId,
      seat: player.seat,
    }));

  const submissions = [...input.submissions]
    .sort(compareSubmission)
    .map((submission) => ({
      submissionId: submission.submissionId,
      revisionId: submission.revisionId,
      gamePlayerId: submission.gamePlayerId,
      userId: submission.userId,
      seat: submission.seat,
      revision: submission.revision,
      requestId: submission.requestId,
      payloadHash: hashSubmissionPayload(submission.payload),
    }));

  const canonical = {
    gameType: input.gameType,
    gameId: input.gameId,
    dayNumber: input.dayNumber,
    gameRevision: input.gameRevision,
    schemaVersion: input.schemaVersion,
    rulesVersion: input.rulesVersion,
    settlementSeed: input.settlementSeed,
    settlementNow: input.settlementNow,
    players,
    submissions,
  } satisfies JsonValue;

  return sha256(canonicalize(canonical));
}
