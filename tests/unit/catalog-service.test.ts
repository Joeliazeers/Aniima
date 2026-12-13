import { describe, expect, it } from "vitest";
import {
  hashRecord,
  mergeMedia,
  resolveBatch,
  roleOf,
  slugify,
} from "@/server/catalog/service";
import type { MediaRow } from "@/server/catalog/repo";
import type { NormalizedMedia } from "@/server/providers/types";

const record = (
  ids: [string, number][],
  fields: NormalizedMedia["fields"] = { titleRomaji: "X" },
): NormalizedMedia => ({
  provider: "anilist",
  kind: "anime",
  externalIds: ids.map(([provider, id]) => ({
    provider: provider as "anilist",
    kind: "anime",
    id,
  })),
  fields,
});

const identity = (
  mediaId: number,
  provider: "anilist" | "mal",
  externalId: number,
  extra: {
    hasHash?: boolean;
    format?: string | null;
    startYear?: number | null;
  } = {},
) => ({
  mediaId,
  provider,
  kind: "anime" as const,
  externalId,
  hasHash: extra.hasHash ?? true,
  format: extra.format ?? null,
  startYear: extra.startYear ?? null,
});

const malRecord = (
  id: number,
  fields: NormalizedMedia["fields"],
): NormalizedMedia => ({
  provider: "mal",
  kind: "anime",
  externalIds: [{ provider: "mal", kind: "anime", id }],
  fields: { titleRomaji: "M", ...fields },
});

describe("resolveBatch", () => {
  it("adds a record to the media its cross-ID points at", () => {
    const { plans } = resolveBatch(
      [
        record([
          ["anilist", 1],
          ["mal", 1],
        ]),
      ],
      [
        {
          mediaId: 7,
          provider: "mal",
          kind: "anime",
          externalId: 1,
          hasHash: true,
        },
      ],
    );
    expect(plans.map((p) => p.target.mediaId)).toEqual([7]);
  });

  it("makes the second of two new records claiming one MAL ID a conflict", () => {
    const result = resolveBatch(
      [
        record([
          ["anilist", 1],
          ["mal", 9],
        ]),
        record([
          ["anilist", 2],
          ["mal", 9],
        ]),
      ],
      [],
    );
    expect(result.plans).toHaveLength(1);
    expect(result.conflicts.map((c) => c.record.externalIds[0]?.id)).toEqual([
      2,
    ]);
    // The conflict points at the media the first record creates.
    expect(result.conflicts[0]?.targets[0]).toBe(result.plans[0]?.target);
  });

  it("attaches an AniList record to the MAL title its idMal names, beside another AniList ID", () => {
    // AniList 210482 lists MAL 61469, whose title already holds AniList 190327; 210482 is new here.
    const r = resolveBatch(
      [
        record([
          ["anilist", 210482],
          ["mal", 61469],
        ]),
      ],
      [identity(27810, "anilist", 190327), identity(27810, "mal", 61469)],
    );
    expect(r.conflicts).toEqual([]);
    expect(r.plans[0]?.target.mediaId).toBe(27810);
    expect(
      [...(r.plans[0]?.target.slots.get("anilist:anime") ?? [])].sort(),
    ).toEqual([190327, 210482]);
  });

  it("records a split, does not move or merge, when the AniList ID already has its own row", () => {
    const r = resolveBatch(
      [
        record([
          ["anilist", 210482],
          ["mal", 61469],
        ]),
      ],
      [
        identity(13085, "anilist", 210482),
        identity(27810, "anilist", 190327),
        identity(27810, "mal", 61469),
      ],
    );
    expect(r.conflicts).toEqual([]);
    expect(r.plans.map((p) => p.target.mediaId)).toEqual([13085]);
    expect(r.splits.map((x) => [x.own.mediaId, x.mal.mediaId])).toEqual([
      [13085, 27810],
    ]);
    expect(r.plans[0]?.target.slots.has("mal:anime")).toBe(false);
  });

  it("still refuses two MAL IDs on one title through a record", () => {
    const r = resolveBatch(
      [
        record([
          ["anilist", 5],
          ["mal", 99],
        ]),
      ],
      [identity(7, "anilist", 5), identity(7, "mal", 98)],
    );
    expect(r.plans).toEqual([]);
    expect(r.conflicts.map((c) => c.targets[0]?.mediaId)).toEqual([7]);
  });

  describe("takeover guard", () => {
    const owned = (format: string | null, startYear: number | null) => [
      identity(27810, "anilist", 190327, { format, startYear }),
      identity(27810, "mal", 61469, { hasHash: false, format, startYear }),
    ];
    const demoted = (
      fields: NormalizedMedia["fields"],
      ids = owned("ona", 2026),
    ) => resolveBatch([malRecord(61469, fields)], ids);

    it("demotes and lists a MAL record whose format family or start year disagrees", () => {
      const byFormat = demoted({ format: "movie", startYear: 2026 });
      expect(byFormat.plans[0]?.demoted).toBe(true);
      expect(byFormat.malMismatches.map((m) => m.mediaId)).toEqual([27810]);
      expect(
        demoted({ format: "ona", startYear: 2020 }).plans[0]?.demoted,
      ).toBe(true);
    });

    it("passes on TV ≈ ONA, a 1-year gap, an unknown year, and once MAL already owns the title", () => {
      for (const fields of [
        { format: "tv" as const, startYear: 2026 },
        { format: "ona" as const, startYear: 2025 },
        { format: "ona" as const, startYear: null },
      ]) {
        const r = demoted(fields);
        expect(r.plans[0]?.demoted).toBe(false);
        expect(r.malMismatches).toEqual([]);
      }
      const malOwned = [
        identity(27810, "anilist", 190327, { format: "ona", startYear: 2026 }),
        identity(27810, "mal", 61469, { format: "ona", startYear: 2026 }),
      ];
      expect(
        demoted({ format: "movie", startYear: 1999 }, malOwned).plans[0]
          ?.demoted,
      ).toBe(false);
    });
  });

  it("skips a record repeated in the batch and one with no identifying ID", () => {
    const result = resolveBatch(
      [record([["anilist", 1]]), record([["anilist", 1]]), record([])],
      [],
    );
    expect(result).toMatchObject({ skipped: 2, conflicts: [] });
    expect(result.plans).toHaveLength(1);
  });

  it("never uses offline_db slot rows as identities", () => {
    const { plans } = resolveBatch(
      [record([["anilist", 3]])],
      [
        {
          mediaId: 3,
          provider: "offline_db",
          kind: "anime",
          externalId: 3,
          hasHash: true,
        },
      ],
    );
    expect(plans[0]?.target.mediaId).toBeNull();
  });
});

describe("MAL first, review fixes", () => {
  it("with two AniList IDs and AniList as owner, only the lowest AniList ID's record owns", () => {
    const ids = [
      identity(9, "anilist", 100),
      identity(9, "anilist", 200),
      identity(9, "mal", 61469, { hasHash: false }),
    ];
    const plan = (own: number) =>
      resolveBatch(
        [
          record([
            ["anilist", own],
            ["mal", 61469],
          ]),
        ],
        ids,
      ).plans[0];
    const low = plan(100);
    const high = plan(200);
    if (!low || !high) throw new Error("no plan");
    expect(roleOf(low)).toMatchObject({ owner: "anilist", isOwner: true });
    expect(roleOf(high)).toMatchObject({ owner: "anilist", isOwner: false });
  });

  it("suggests no keeper when the AniList row holds its own MAL ID: two MAL entries are not a split", () => {
    const r = resolveBatch(
      [
        record([
          ["anilist", 5],
          ["mal", 1],
        ]),
      ],
      [
        identity(7, "anilist", 5),
        identity(7, "mal", 2),
        identity(8, "anilist", 1),
        identity(8, "mal", 1),
      ],
    );
    // Listed for the admin, but with no suggested keeper; the record still updates its own row.
    expect(
      r.splits.map((x) => [x.own.mediaId, x.mal.mediaId, x.suggestKeeper]),
    ).toEqual([[7, 8, false]]);
    expect(r.plans.map((p) => p.target.mediaId)).toEqual([7]);
  });

  it("a new AniList entry that disagrees with the MAL title gets its own title and is listed as a split", () => {
    // S2 (TV, 2027) copies S1's MAL ID; S1's title is TV 2024 with AniList 100.
    const r = resolveBatch(
      [
        {
          ...record([
            ["anilist", 300],
            ["mal", 61469],
          ]),
          fields: { titleRomaji: "S2", format: "tv", startYear: 2027 },
        },
      ],
      [
        identity(9, "anilist", 100, { format: "tv", startYear: 2024 }),
        identity(9, "mal", 61469, { format: "tv", startYear: 2024 }),
      ],
    );
    expect(r.conflicts).toEqual([]);
    expect(r.plans[0]?.target.mediaId).toBeNull();
    expect(r.plans[0]?.target.slots.has("mal:anime")).toBe(false);
    expect(r.splits.map((x) => [x.own, x.mal.mediaId])).toEqual([
      [r.plans[0]?.target, 9],
    ]);
  });
});

const filler = (owner: "anilist" | "mal") => ({
  owner,
  isOwner: false,
  isTagSource: false,
  hasAnilist: true,
});

describe("mergeMedia", () => {
  const existing = {
    id: 1,
    kind: "anime",
    titleRomaji: "Old",
    titleEnglish: null,
    synopsis: "kept",
    scoreMal: 7,
    synonyms: ["a"],
    genreIds: [1],
  } as unknown as MediaRow;

  it("lets a non-owner fill only NULLs and its exclusive fields, merging synonyms", () => {
    const mal = {
      ...record([["mal", 1]], {
        titleRomaji: "New",
        titleEnglish: "English",
        synopsis: "mal text",
        scoreMal: 8.5,
        synonyms: ["a", "b"],
      }),
      provider: "mal" as const,
    };
    expect(mergeMedia(mal, filler("anilist"), [2], existing)).toMatchObject({
      titleRomaji: "Old",
      titleEnglish: "English",
      synopsis: "kept",
      scoreMal: 8.5,
      synonyms: ["a", "b"],
      genreIds: [1],
      slug: "old",
    });
  });

  it("lets the owner overwrite what it supplies", () => {
    const anilist = record([["anilist", 1]], {
      titleRomaji: "Néw Títle",
      synopsis: null,
    });
    expect(
      mergeMedia(
        anilist,
        {
          owner: "anilist",
          isOwner: true,
          isTagSource: true,
          hasAnilist: true,
        },
        [2, 3],
        existing,
      ),
    ).toMatchObject({
      titleRomaji: "Néw Títle",
      synopsis: null,
      scoreMal: 7,
      genreIds: [2, 3],
      slug: "new-title",
    });
  });
});

describe("mergeMedia, MAL first", () => {
  const sbr = {
    id: 27810,
    kind: "anime",
    titleRomaji: "SBR 1st STAGE",
    titleEnglish: null,
    synopsis: null,
    episodes: 1,
    status: "finished",
    popularity: 500,
    bannerUrl: null,
    synonyms: [],
    genreIds: [1],
  } as unknown as MediaRow;
  const malSbr = malRecord(61469, {
    titleRomaji: "Steel Ball Run",
    titleEnglish: null,
    episodes: null,
    status: "releasing",
    popularity: 90_000,
  });
  const malOwner = {
    owner: "mal" as const,
    isOwner: true,
    isTagSource: false,
    hasAnilist: true,
  };

  it("MAL as owner overwrites AniList's facts, and its NULL episodes stay NULL against a later AniList fill", () => {
    const afterMal = mergeMedia(malSbr, malOwner, [9], sbr);
    expect(afterMal).toMatchObject({
      episodes: null,
      status: "releasing",
      titleRomaji: "Steel Ball Run",
      popularity: 500,
      genreIds: [1],
    });
    const anilist = record([["anilist", 190327]], {
      titleRomaji: "SBR 1st STAGE",
      episodes: 1,
      status: "finished",
      bannerUrl: "b",
      popularity: 600,
      titleEnglish: "Steel Ball Run",
      synopsis: "from AniList",
    });
    const afterAnilist = mergeMedia(
      anilist,
      { owner: "mal", isOwner: false, isTagSource: true, hasAnilist: true },
      [3],
      { ...sbr, ...afterMal },
    );
    expect(afterAnilist).toMatchObject({
      titleRomaji: "Steel Ball Run",
      episodes: null,
      status: "releasing",
      bannerUrl: "b",
      popularity: 600,
      genreIds: [3],
      // AniList still fills MAL's empty descriptive fields.
      titleEnglish: "Steel Ball Run",
      synopsis: "from AniList",
    });
  });

  it("MAL's NULL doesn't wipe a descriptive field AniList filled (MAL → AniList → MAL)", () => {
    const filled = {
      ...sbr,
      titleRomaji: "Steel Ball Run",
      titleEnglish: "Steel Ball Run (AniList)",
      synopsis: "from AniList",
      episodes: null,
    } as MediaRow;
    expect(mergeMedia(malSbr, malOwner, undefined, filled)).toMatchObject({
      titleEnglish: "Steel Ball Run (AniList)",
      synopsis: "from AniList",
      episodes: null,
      status: "releasing",
    });
  });

  it("a second (higher-ID) AniList record only fills NULLs: no genres, no exclusives", () => {
    const second = record([["anilist", 210482]], {
      bannerUrl: "b2",
      popularity: 700,
      synopsis: "second",
    });
    expect(
      mergeMedia(second, filler("mal"), [4], {
        ...sbr,
        bannerUrl: "b",
      }),
    ).toMatchObject({
      bannerUrl: "b",
      popularity: 500,
      synopsis: "second",
      genreIds: [1],
    });
  });

  it("MAL owner of a MAL-only title writes popularity and genres", () => {
    expect(
      mergeMedia(
        malSbr,
        { ...malOwner, isTagSource: true, hasAnilist: false },
        [9],
        sbr,
      ),
    ).toMatchObject({ popularity: 90_000, genreIds: [9] });
  });
});

describe("hashRecord / slugify", () => {
  it("hashes independent of key order", () => {
    const a = record([["anilist", 1]], { titleRomaji: "X", episodes: 1 });
    const b = { ...a, fields: { episodes: 1, titleRomaji: "X" } };
    expect(hashRecord(a)).toBe(hashRecord(b));
    expect(hashRecord(a)).not.toBe(
      hashRecord({ ...a, fields: { titleRomaji: "Y" } }),
    );
  });

  it("slugifies to ASCII and gives null when nothing is left", () => {
    expect(slugify("Sōsō no Furīren: Part 2!")).toBe("soso-no-furiren-part-2");
    expect(slugify("葬送のフリーレン")).toBeNull();
  });
});
