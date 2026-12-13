import { describe, expect, it } from "vitest";
import {
  decodeListCursor,
  encodeListCursor,
  parseListParams,
} from "@/server/list/list-params";
import { cursorSort, listHref } from "@/server/list/list-query";

describe("/list params", () => {
  it("defaults to anime, Watching, last updated; defaults are never written back", () => {
    const { query, after } = parseListParams({});
    expect(query).toEqual({
      kind: "anime",
      status: "current",
      sort: "updated",
      reverse: false,
      q: "",
    });
    expect(after).toBeUndefined();
    expect(listHref(query)).toBe("/list");
  });

  it("reads reverse=1 only, writes it back, and ties a cursor to the direction", () => {
    const { query } = parseListParams({ sort: "score", reverse: "1" });
    expect(query).toMatchObject({ sort: "score", reverse: true });
    expect(listHref(query)).toBe("/list?sort=score&reverse=1");
    expect(parseListParams({ reverse: "yes" }).query.reverse).toBe(false);
    const cursor = encodeListCursor(cursorSort(query), { key: "7", id: 3 });
    expect(
      parseListParams({ sort: "score", reverse: "1", after: cursor }).after,
    ).toBe(cursor);
    expect(
      parseListParams({ sort: "score", after: cursor }).after,
    ).toBeUndefined();
  });

  it("drops invalid values instead of failing", () => {
    const { query } = parseListParams({
      kind: "movies",
      status: "watching",
      sort: "random",
    });
    expect(query).toMatchObject({
      kind: "anime",
      status: "current",
      sort: "updated",
    });
  });

  it("round-trips a query and normalises the text filter", () => {
    const { query } = parseListParams({
      kind: "manga",
      status: "all",
      sort: "title",
      q: "  one   piece ",
    });
    expect(query.q).toBe("one piece");
    expect(listHref(query)).toBe(
      "/list?kind=manga&status=all&sort=title&q=one+piece",
    );
  });

  it("keeps a cursor only for the sort it was made for", () => {
    const cursor = encodeListCursor("title", { key: "Frieren", id: 7 });
    expect(decodeListCursor("title", cursor)).toEqual({
      key: "Frieren",
      id: 7,
    });
    expect(parseListParams({ sort: "title", after: cursor }).after).toBe(
      cursor,
    );
    expect(
      parseListParams({ sort: "score", after: cursor }).after,
    ).toBeUndefined();
    expect(decodeListCursor("title", "not-a-cursor")).toBeNull();
  });
});
