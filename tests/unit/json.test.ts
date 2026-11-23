import { describe, expect, it } from "vitest";
import {
  assertJsonSerializable,
  isJsonValue,
  type JsonValue,
} from "@/games/shared/json";

describe("JSON serialization guard", () => {
  it("accepts nested plain JSON values", () => {
    const value = {
      text: "密令",
      number: 42,
      flag: false,
      list: [1, "two", null, { deep: true }],
    };

    expect(isJsonValue(value)).toBe(true);
    expect(() => assertJsonSerializable(value)).not.toThrow();
  });

  it("rejects values that JSON.stringify would silently change", () => {
    expect(isJsonValue(undefined)).toBe(false);
    expect(isJsonValue(new Date())).toBe(false);
    expect(isJsonValue(new Map())).toBe(false);
    expect(isJsonValue(1n)).toBe(false);
    expect(isJsonValue(() => undefined)).toBe(false);
    expect(isJsonValue(Number.NaN)).toBe(false);
    expect(isJsonValue(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("rejects cyclic structures", () => {
    const value: Record<string, unknown> = { name: "cycle" };
    value["self"] = value;

    expect(isJsonValue(value)).toBe(false);
  });

  it("narrows the type after assertion", () => {
    const input: unknown = { ok: true, items: [1, 2, 3] };
    assertJsonSerializable(input);

    const value: JsonValue = input;
    expect(value).toEqual({ ok: true, items: [1, 2, 3] });
  });
});
