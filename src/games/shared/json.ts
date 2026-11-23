export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonObject = { [key: string]: JsonValue };

export function isJsonValue(
  value: unknown,
  ancestors: Set<object> = new Set(),
): value is JsonValue {
  if (value === null) return true;

  switch (typeof value) {
    case "string":
    case "boolean":
      return true;
    case "number":
      return Number.isFinite(value);
    case "object": {
      if (ancestors.has(value)) return false;
      ancestors.add(value);

      let valid: boolean;
      if (Array.isArray(value)) {
        valid = value.every((item) => isJsonValue(item, ancestors));
      } else {
        const prototype = Object.getPrototypeOf(value);
        valid =
          (prototype === Object.prototype || prototype === null) &&
          Object.values(value as Record<string, unknown>).every((item) =>
            isJsonValue(item, ancestors),
          );
      }

      ancestors.delete(value);
      return valid;
    }
    default:
      return false;
  }
}

export function assertJsonSerializable(
  value: unknown,
): asserts value is JsonValue {
  if (!isJsonValue(value)) {
    throw new Error("Value is not JSON-serializable");
  }
}
