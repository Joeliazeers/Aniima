import { describe, expect, it } from "vitest";
import { mediaPath, slugRedirect } from "@/server/catalog/media-path";

const media = { kind: "anime", id: 7, slug: "attack-on-titan" } as const;

describe("mediaPath", () => {
  it("is /kind/id/slug, or /kind/id without a slug", () => {
    expect(mediaPath(media)).toBe("/anime/7/attack-on-titan");
    expect(mediaPath({ ...media, kind: "manga", slug: null })).toBe("/manga/7");
  });
});

describe("slugRedirect", () => {
  it("is null when the URL already is the canonical one", () => {
    expect(slugRedirect(media, ["attack-on-titan"])).toBeNull();
    expect(slugRedirect({ ...media, slug: null }, undefined)).toBeNull();
    expect(slugRedirect({ ...media, slug: null }, [])).toBeNull();
  });

  it("redirects a missing, stale or extra slug segment to the canonical path", () => {
    const canonical = "/anime/7/attack-on-titan";
    expect(slugRedirect(media, undefined)).toBe(canonical);
    expect(slugRedirect(media, ["old-title"])).toBe(canonical);
    expect(slugRedirect(media, ["attack-on-titan", "extra"])).toBe(canonical);
    expect(slugRedirect({ ...media, slug: null }, ["whatever"])).toBe(
      "/anime/7",
    );
  });
});

describe("parseMediaId", () => {
  it("accepts a positive integer only", async () => {
    const { parseMediaId } = await import("@/server/catalog/media-path");
    expect(parseMediaId("42")).toBe(42);
    for (const bad of [
      "0",
      "-1",
      "1.5",
      "abc",
      "",
      "1e3",
      "007x",
      "9".repeat(20),
    ])
      expect(parseMediaId(bad)).toBeNull();
  });
});
