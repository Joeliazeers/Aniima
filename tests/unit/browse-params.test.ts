import { browseQueryString } from "@/server/catalog/browse-query";
import { describe, expect, it } from "vitest";
import {
  decodeCursor,
  encodeCursor,
  parseBrowseParams,
} from "@/server/catalog/browse-params";

const parse = (raw: Record<string, string | string[] | undefined>) =>
  parseBrowseParams(raw);

describe("parseBrowseParams", () => {
  it("defaults to anime by popularity with no filters", () => {
    expect(parse({})).toEqual({
      filter: {
        kind: "anime",
        q: "",
        format: [],
        genre: [],
        status: [],
        sort: "popularity",
      },
      after: undefined,
    });
  });

  it("drops invalid values instead of failing", () => {
    const { filter } = parse({
      kind: "book",
      sort: "random",
      year: "abc",
      score: "11",
      season: "monsoon",
      status: "nope",
      format: "tv,bogus",
    });
    expect(filter).toMatchObject({
      kind: "anime",
      sort: "popularity",
      format: ["tv"],
      status: [],
    });
    expect(filter).not.toHaveProperty("year");
    expect(filter).not.toHaveProperty("score");
    expect(filter).not.toHaveProperty("season");
  });

  it("sorts and dedups lists, and drops formats of the other kind", () => {
    expect(parse({ format: "ova,tv,tv,manga" }).filter.format).toEqual([
      "ova",
      "tv",
    ]);
    expect(
      parse({ kind: "manga", format: "novel,manhwa,tv" }).filter.format,
    ).toEqual(["manhwa", "novel"]);
    expect(
      parse({ genre: "romance,action,action,Bad Slug" }).filter.genre,
    ).toEqual(["action", "romance"]);
  });

  it("keeps season only with a year, and never for manga", () => {
    expect(parse({ season: "fall" }).filter).not.toHaveProperty("season");
    expect(parse({ season: "fall", year: "2024" }).filter).toMatchObject({
      season: "fall",
      year: 2024,
    });
    expect(
      parse({ kind: "manga", season: "fall", year: "2024" }).filter,
    ).not.toHaveProperty("season");
  });

  it("normalizes q and accepts only the first value of a repeated param", () => {
    expect(parse({ q: "  attack   on  titan " }).filter.q).toBe(
      "attack on titan",
    );
    expect(parse({ kind: ["manga", "anime"] }).filter.kind).toBe("manga");
  });

  it("ignores a cursor that belongs to another sort", () => {
    const after = encodeCursor("score", "8.5", 10);
    expect(parse({ sort: "score", after }).after).toBe(after);
    expect(parse({ sort: "popularity", after }).after).toBeUndefined();
    expect(parse({ after: "garbage!" }).after).toBeUndefined();
  });
});

describe("browseQueryString", () => {
  it("writes only non-default values, in a fixed order", () => {
    expect(browseQueryString(parse({}).filter)).toBe("");
    const { filter } = parse({
      genre: "romance,action",
      kind: "manga",
      sort: "score",
      q: "love",
    });
    expect(browseQueryString(filter)).toBe(
      "kind=manga&q=love&genre=action%2Cromance&sort=score",
    );
  });

  it("is stable: parsing its own output gives the same query string", () => {
    const first = parse({
      format: "tv,ova",
      year: "2020",
      season: "winter",
      score: "7.5",
      status: "finished,releasing",
    });
    const qs = browseQueryString(first.filter);
    const again = parse(Object.fromEntries(new URLSearchParams(qs)));
    expect(browseQueryString(again.filter)).toBe(qs);
  });

  it("appends after last", () => {
    const after = encodeCursor("popularity", 5, 9);
    expect(browseQueryString(parse({}).filter, after)).toBe(`after=${after}`);
  });
});

describe("cursor", () => {
  it("round-trips each sort", () => {
    expect(
      decodeCursor("popularity", encodeCursor("popularity", 1234, 7)),
    ).toEqual({ value: 1234, id: 7 });
    expect(decodeCursor("score", encodeCursor("score", "8.50", 7))).toEqual({
      value: "8.50",
      id: 7,
    });
    expect(
      decodeCursor("newest", encodeCursor("newest", "2020-01-31", 7)),
    ).toEqual({ value: "2020-01-31", id: 7 });
  });

  it("rejects wrong sort, bad shapes and bad values", () => {
    expect(decodeCursor("score", encodeCursor("popularity", 1, 1))).toBeNull();
    expect(decodeCursor("popularity", "@@@")).toBeNull();
    expect(
      decodeCursor(
        "popularity",
        Buffer.from('["popularity","x",1]').toString("base64url"),
      ),
    ).toBeNull();
    expect(
      decodeCursor(
        "newest",
        Buffer.from('["newest","yesterday",1]').toString("base64url"),
      ),
    ).toBeNull();
    expect(
      decodeCursor(
        "popularity",
        Buffer.from('["popularity",1,1.5]').toString("base64url"),
      ),
    ).toBeNull();
  });
});
