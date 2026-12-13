import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { badIdGuard } from "@/server/catalog/bad-ids";
import { ProviderHttpError } from "@/server/providers/fetch";

const http = (status: number) =>
  new ProviderHttpError(status, `MAL HTTP ${String(status)}: x`);
const key = (id: number) => ({
  provider: "mal" as const,
  kind: "anime" as const,
  id,
});
const failed = (id: number, status: number) => ({
  provider: "mal",
  kind: "anime",
  externalId: id,
  error: `MAL HTTP ${String(status)}: x`,
});

describe("badIdGuard", () => {
  it.each([408, 429, 500, 503])(
    "rethrows HTTP %i: the provider is down, not the ID",
    (status) => {
      expect(() => badIdGuard().hold(key(1), http(status))).toThrow(
        `HTTP ${String(status)}`,
      );
    },
  );

  it("rethrows timeouts, network and parse errors", () => {
    const guard = badIdGuard();
    for (const err of [
      new DOMException("timed out", "TimeoutError"),
      new TypeError("fetch failed"),
      new SyntaxError("Unexpected token <"),
    ])
      expect(() => guard.hold(key(1), err)).toThrow(err.message);
  });

  it("holds bad IDs (any other 4xx) until a success confirms them", () => {
    const guard = badIdGuard();
    expect(guard.hold(key(1), http(404))).toEqual([]);
    expect(guard.hold(key(2), http(404))).toEqual([]);
    expect(guard.held.map((r) => r.externalId)).toEqual([1, 2]);
    expect(guard.release()).toEqual([failed(1, 404), failed(2, 404)]);
    expect(guard.release()).toEqual([]);
  });

  it("confirms a run of failures when the next one has another status", () => {
    const guard = badIdGuard();
    guard.hold(key(1), http(404));
    expect(guard.hold(key(2), http(403))).toEqual([failed(1, 404)]);
    expect(guard.release()).toEqual([failed(2, 403)]);
  });

  it("treats outageStreak IDs in a row failing with one status as an outage", () => {
    const guard = badIdGuard();
    const streak = config.catalog.outageStreak;
    for (let id = 1; id < streak; id++)
      expect(guard.hold(key(id), http(403))).toEqual([]);
    expect(() => guard.hold(key(streak), http(403))).toThrow(/outage/);
  });
});
