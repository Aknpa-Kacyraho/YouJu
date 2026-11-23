import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "@/lib/request";

describe("same-origin guard", () => {
  it("accepts the configured origin", () => {
    expect(() =>
      assertSameOrigin(
        new Request("http://localhost:3000/api/test", {
          headers: { origin: "http://localhost:3000" },
        }),
      ),
    ).not.toThrow();
  });

  it("rejects a foreign or missing origin", () => {
    expect(() =>
      assertSameOrigin(
        new Request("http://localhost:3000/api/test", {
          headers: { origin: "https://evil.example" },
        }),
      ),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));

    expect(() =>
      assertSameOrigin(new Request("http://localhost:3000/api/test")),
    ).toThrowError(expect.objectContaining({ code: "FORBIDDEN" }));
  });
});
