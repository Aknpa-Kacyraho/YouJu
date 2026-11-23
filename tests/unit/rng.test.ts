import { describe, expect, it } from "vitest";
import { nextFloat, nextInt, pick, type RngState } from "@/games/shared/rng";

describe("deterministic RNG", () => {
  it("is deterministic for the same seed and counter", () => {
    const rng: RngState = { seed: "room-seed", counter: 0 };
    const first = nextFloat(rng);
    const second = nextFloat(rng);

    expect(first).toEqual(second);
    expect(first.next.counter).toBe(1);
    expect(first.value).toBeGreaterThanOrEqual(0);
    expect(first.value).toBeLessThan(1);
  });

  it("advances state and produces a different draw", () => {
    const first = nextFloat({ seed: "abc", counter: 0 });
    const second = nextFloat(first.next);

    expect(first.next.counter).toBe(1);
    expect(second.next.counter).toBe(2);
    expect(second.value).not.toBe(first.value);
  });

  it("produces deterministic integers in the inclusive range", () => {
    let rng: RngState = { seed: "integer", counter: 0 };
    const values: number[] = [];

    for (let index = 0; index < 100; index += 1) {
      const step = nextInt(rng, 1, 6);
      values.push(step.value);
      rng = step.next;
    }

    expect(values.every((value) => value >= 1 && value <= 6)).toBe(true);
    expect(new Set(values).size).toBeGreaterThan(1);

    let replay: RngState = { seed: "integer", counter: 0 };
    const replayed = values.map(() => {
      const step = nextInt(replay, 1, 6);
      replay = step.next;
      return step.value;
    });
    expect(replayed).toEqual(values);
  });

  it("rejects an invalid range and empty pick", () => {
    expect(() => nextInt({ seed: "x", counter: 0 }, 4, 2)).toThrow("integer range");
    expect(() => pick({ seed: "x", counter: 0 }, [])).toThrow("non-empty");
  });
});
