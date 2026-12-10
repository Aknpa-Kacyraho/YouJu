import { describe, expect, it } from "vitest";
import {
  resolveWinnerSeat,
  resolveWinnerSeats,
} from "@/games/shared/outcome-winners";

describe("outcome winner fallback", () => {
  it("prefers the projected winner over outcome", () => {
    expect(resolveWinnerSeat(0, [1])).toBe(0);
    expect(resolveWinnerSeats([0], [1])).toEqual([0]);
  });

  it("uses the outcome winner after a forfeit", () => {
    expect(resolveWinnerSeat(null, [1])).toBe(1);
    expect(resolveWinnerSeats([], [1])).toEqual([1]);
  });

  it("keeps a draw empty", () => {
    expect(resolveWinnerSeat(null, [])).toBeNull();
    expect(resolveWinnerSeats([], [])).toEqual([]);
    expect(resolveWinnerSeats([], undefined)).toEqual([]);
  });

  it("does not invent a single winner from multiple outcome seats", () => {
    expect(resolveWinnerSeat(null, [0, 1])).toBeNull();
  });
});
