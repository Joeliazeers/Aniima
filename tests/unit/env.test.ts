import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("parseEnv", () => {
  it("accepts a postgres URL and defaults NODE_ENV", () => {
    expect(
      parseEnv({ DATABASE_URL: "postgres://app:pw@db:5432/animangalist" }),
    ).toEqual({
      NODE_ENV: "development",
      DATABASE_URL: "postgres://app:pw@db:5432/animangalist",
    });
  });

  it("rejects a missing or non-postgres DATABASE_URL", () => {
    expect(() => parseEnv({})).toThrow();
    expect(() => parseEnv({ DATABASE_URL: "https://example.com" })).toThrow();
  });
});
