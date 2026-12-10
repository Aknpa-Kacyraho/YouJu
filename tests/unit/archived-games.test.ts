import { afterEach, describe, expect, it, vi } from "vitest";
import { assertGameStartable } from "@/platform/engine/archived";
import { sync } from "@/games/sync/definition";
import { artillery } from "@/games/artillery/definition";
import { AppError } from "@/lib/errors";

describe("archived games", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects starting an archived game outside tests", () => {
    vi.stubEnv("NODE_ENV", "production");
    let error: unknown;
    try {
      assertGameStartable(sync);
    } catch (cause) {
      error = cause;
    }
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("GAME_ARCHIVED");
    expect((error as AppError).status).toBe(410);
  });

  it("allows active games", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => assertGameStartable(artillery)).not.toThrow();
  });

  it("allows archived games under test so engine tests keep running", () => {
    expect(process.env.NODE_ENV).toBe("test");
    expect(() => assertGameStartable(sync)).not.toThrow();
  });
});
