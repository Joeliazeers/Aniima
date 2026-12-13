import { describe, expect, it } from "vitest";
import { parseMediaRef } from "@/server/admin/media-ref";

const fallback = { provider: "anilist", kind: "anime" } as const;

describe("parseMediaRef", () => {
  it("reads provider and kind from AniList and MAL URLs, with or without scheme, www and slug", () => {
    expect(
      parseMediaRef(
        "https://anilist.co/anime/171018/Dandadan-2nd-Season/",
        fallback,
      ),
    ).toEqual({ provider: "anilist", kind: "anime", id: 171018 });
    expect(parseMediaRef("anilist.co/manga/30013", fallback)).toEqual({
      provider: "anilist",
      kind: "manga",
      id: 30013,
    });
    expect(
      parseMediaRef(" https://www.myanimelist.net/manga/2/Berserk ", fallback),
    ).toEqual({ provider: "mal", kind: "manga", id: 2 });
    expect(
      parseMediaRef("http://myanimelist.net/anime/5114", fallback),
    ).toEqual({ provider: "mal", kind: "anime", id: 5114 });
  });

  it("takes provider and kind from the fallback for a bare ID", () => {
    expect(parseMediaRef("5114", { provider: "mal", kind: "manga" })).toEqual({
      provider: "mal",
      kind: "manga",
      id: 5114,
    });
  });

  it("refuses other hosts, other paths, zero, signs and IDs past int4", () => {
    for (const input of [
      "",
      "0",
      "-5",
      "1.5",
      "2147483648",
      "https://kitsu.io/anime/1",
      "https://anilist.co/character/1",
      "https://anilist.co/anime/",
      "https://anilist.co/anime/abc",
      "https://evil.example/anilist.co/anime/1",
      "javascript:alert(1)",
    ])
      expect(parseMediaRef(input, fallback), input).toBeNull();
  });
});
