import { describe, expect, it } from "vitest";
import { parseBulk, parseCsv, validateBulk } from "@/server/admin/tools/bulk";

describe("bulk import parsing", () => {
  it("reads quoted CSV cells with commas, quotes and newlines", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\r\n\r\nlast,')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["last", ""],
    ]);
  });

  it("maps CSV pipes to lists and drops JSON nulls", () => {
    const csv = parseBulk(
      "kind,titleRomaji,genreIds,synonyms,isNsfw\nanime,Foo,1|2,Bar|Baz,true",
    );
    expect(csv).toEqual({
      ok: true,
      rows: [
        {
          kind: "anime",
          titleRomaji: "Foo",
          genreIds: ["1", "2"],
          synonyms: "Bar\nBaz",
          isNsfw: true,
        },
      ],
    });
    const json = parseBulk(
      '[{"kind":"manga","titleRomaji":"Foo","titleEnglish":null}]',
    );
    expect(json).toEqual({
      ok: true,
      rows: [{ kind: "manga", titleRomaji: "Foo" }],
    });
  });

  it("refuses unreadable, empty and non-object input", () => {
    expect(parseBulk("[oops")).toMatchObject({ ok: false });
    expect(parseBulk("   ")).toMatchObject({ ok: false });
    expect(parseBulk("[1]")).toMatchObject({
      ok: false,
      message: "Row 1 is not an object.",
    });
  });

  it("validates each row with the media form's schema and numbers the problems", () => {
    const { inputs, errors } = validateBulk([
      { kind: "anime", titleRomaji: "Fine" },
      { kind: "anime", titleRomaji: "", episodes: "0" },
      { kind: "book", titleRomaji: "X" },
    ]);
    expect(inputs.map((i) => i?.titleRomaji ?? null)).toEqual([
      "Fine",
      null,
      null,
    ]);
    expect(errors.map((e) => e.row)).toEqual([2, 2, 3]);
  });
});
