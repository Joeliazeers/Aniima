import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "@/config";
import {
  importBatch,
  startImportRun,
  upsertBatch,
} from "@/server/catalog/service";
import { db } from "@/server/db/client";
import type { ImportRunNotes } from "@/server/db/schema";
import { anilistAdapter } from "@/server/providers/anilist/normalize";
import { malAdapters } from "@/server/providers/mal/normalize";
import { offlineDbAdapter } from "@/server/providers/offline-db/normalize";
import type { NormalizedMedia } from "@/server/providers/types";
import {
  anilistItems,
  anilistPage,
  readFixture,
  readFixtureLines,
} from "../fixtures/providers/read";

const CATALOG_TABLES = [
  "media",
  "media_external_id",
  "genre",
  "tag",
  "media_tag",
  "organization",
  "media_org",
  "person",
  "media_person",
  "media_relation",
];

const anilist = anilistItems().map((item) =>
  anilistAdapter.normalize(anilistAdapter.parse(item)),
);
const anilistById = (id: number) => {
  const record = anilist.find((r) => r.externalIds[0]?.id === id);
  if (!record) throw new Error(`no AniList fixture ${String(id)}`);
  return record;
};
const offlineBebop = (() => {
  const raw = readFixtureLines("offline-db/sample.jsonl").find(
    (r) => (r as { title?: string }).title === "Cowboy Bebop",
  );
  return offlineDbAdapter.normalize(offlineDbAdapter.parse(raw));
})();
const malBebop = malAdapters.anime.normalize(
  malAdapters.anime.parse(readFixture("mal/anime-1.json")),
);

const query = async <T extends Record<string, unknown>>(
  q: ReturnType<typeof sql>,
) => [...(await db().execute<T>(q))];
/** xmin + ctid per row: any UPDATE, or DELETE + INSERT, changes it. */
async function rowVersions() {
  const versions: Record<string, string[]> = {};
  for (const table of CATALOG_TABLES) {
    const rows = await query<{ v: string }>(
      sql`SELECT xmin::text || '@' || ctid::text AS v FROM ${sql.identifier(table)} ORDER BY 1`,
    );
    versions[table] = rows.map((r) => r.v);
  }
  return versions;
}
const count = async (table: string) =>
  Number(
    (
      await query<{ n: string }>(
        sql`SELECT count(*) AS n FROM ${sql.identifier(table)}`,
      )
    )[0]?.n,
  );
const mediaIdOf = async (provider: string, id: number) =>
  Number(
    (
      await query<{ media_id: string }>(
        sql`SELECT media_id FROM media_external_id WHERE provider = ${provider}::provider AND kind = 'anime' AND external_id = ${id}`,
      )
    )[0]?.media_id,
  );
const seed = async (records: NormalizedMedia[]) =>
  upsertBatch(
    await startImportRun(records[0]?.provider ?? "anilist", "catalog_seed"),
    records,
  );

beforeEach(async () => {
  await db().execute(
    sql`TRUNCATE media, genre, tag, organization, person, import_run RESTART IDENTITY CASCADE`,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("catalog upsert (integration)", () => {
  it("upserting the same batch twice changes 0 rows", async () => {
    const first = await seed(anilist);
    expect(first).toEqual({
      inserted: 8,
      updated: 0,
      skipped: 0,
      conflicts: [],
    });
    for (const table of [
      "media_tag",
      "media_org",
      "media_person",
      "media_relation",
    ])
      expect(await count(table)).toBeGreaterThan(0);
    const before = await rowVersions();

    const run = await startImportRun("anilist", "catalog_refresh");
    const second = await upsertBatch(run, anilist);

    expect(second).toEqual({
      inserted: 0,
      updated: 0,
      skipped: 8,
      conflicts: [],
    });
    expect(await rowVersions()).toEqual(before);
  });

  it("stores relations between media of the same batch", async () => {
    await seed(anilist);
    const [bebop, movie] = [
      await mediaIdOf("anilist", 1),
      await mediaIdOf("anilist", 5),
    ];
    const relations = await query<{
      media_id: string;
      related_media_id: string;
      relation: string;
    }>(
      sql`SELECT media_id, related_media_id, relation FROM media_relation
          WHERE media_id IN (${bebop}, ${movie}) AND related_media_id IN (${bebop}, ${movie}) ORDER BY 1`,
    );
    expect(
      relations.map((r) => [
        Number(r.media_id),
        Number(r.related_media_id),
        r.relation,
      ]),
    ).toEqual([
      [bebop, movie, "side_story"],
      [movie, bebop, "parent"],
    ]);
  });

  it("attaches a second AniList entry naming a title's MAL ID to that title, merging nothing", async () => {
    await seed([anilistById(1)]);
    const bebop = await mediaIdOf("anilist", 1);
    // A second AniList entry claiming Cowboy Bebop's MAL ID (MAL-first: it belongs to that title).
    const second: NormalizedMedia = {
      ...anilistById(1),
      externalIds: [
        { provider: "anilist", kind: "anime", id: 999_999 },
        { provider: "mal", kind: "anime", id: 1 },
      ],
    };
    const result = await upsertBatch(
      await startImportRun("anilist", "catalog_refresh"),
      [second],
    );
    expect(result.conflicts).toEqual([]);
    expect(await mediaIdOf("anilist", 999_999)).toBe(bebop);
    expect(await mediaIdOf("anilist", 1)).toBe(bebop);
    expect(await count("media")).toBe(1);
  });

  it("updates the media its own ID names when its MAL ID belongs to another media; nothing moves", async () => {
    await seed([anilistById(1), anilistById(5)]);
    const [bebop, movie] = [
      await mediaIdOf("anilist", 1),
      await mediaIdOf("anilist", 5),
    ];
    const confused: NormalizedMedia = {
      ...anilistById(5),
      externalIds: [
        { provider: "anilist", kind: "anime", id: 5 },
        { provider: "mal", kind: "anime", id: 1 },
      ],
    };
    const result = await upsertBatch(
      await startImportRun("anilist", "catalog_refresh"),
      [confused],
    );
    // Listed for Admin → Duplicates; the movie's row holds its own MAL ID (two MAL entries), so no
    // keeper is suggested.
    expect(result.conflicts).toEqual([
      {
        provider: "anilist",
        kind: "anime",
        externalId: 5,
        mediaIds: [bebop, movie],
      },
    ]);
    // Nothing moved and nothing merged: MAL 1 stays with Bebop.
    expect(await mediaIdOf("mal", 1)).toBe(bebop);
    expect(await mediaIdOf("anilist", 5)).toBe(movie);
    expect(await count("media")).toBe(2);
  });

  describe("MAL first (docs/plan/03)", () => {
    const ona2026 = { format: "ona" as const, startYear: 2026 };
    const al = (
      id: number,
      mal: number | null,
      fields: NormalizedMedia["fields"],
      tags?: NormalizedMedia["tags"],
    ): NormalizedMedia => ({
      provider: "anilist",
      kind: "anime",
      externalIds: [
        { provider: "anilist", kind: "anime", id },
        ...(mal === null
          ? []
          : [{ provider: "mal" as const, kind: "anime" as const, id: mal }]),
      ],
      fields: { ...ona2026, ...fields },
      tags,
    });
    const ml = (
      id: number,
      fields: NormalizedMedia["fields"],
    ): NormalizedMedia => ({
      provider: "mal",
      kind: "anime",
      externalIds: [{ provider: "mal", kind: "anime", id }],
      fields: { ...ona2026, ...fields },
    });
    const run = () => startImportRun("anilist", "catalog_refresh");
    const media = async (id: number) =>
      (
        await query<{
          title: string;
          episodes: number | null;
          status: string;
          popularity: number;
        }>(
          sql`SELECT title_romaji AS title, episodes, status, popularity FROM media WHERE id = ${id}`,
        )
      )[0];
    const tagsOf = async (id: number) =>
      (
        await query<{ name: string }>(
          sql`SELECT t.name FROM media_tag mt JOIN tag t ON t.id = mt.tag_id WHERE mt.media_id = ${id} ORDER BY 1`,
        )
      ).map((r) => r.name);

    it("Steel Ball Run end to end: MAL's facts win, AniList can't refill them, the split is listed", async () => {
      await upsertBatch(await run(), [
        al(
          190327,
          61469,
          {
            titleRomaji: "SBR 1st STAGE",
            episodes: 1,
            status: "finished",
            popularity: 500,
          },
          [{ name: "Horses", rank: 90 }],
        ),
        al(210482, null, {
          titleRomaji: "SBR 2nd & 3rd STAGE",
          episodes: 11,
          status: "releasing",
        }),
      ]);
      const sbr = await mediaIdOf("mal", 61469);
      const split = await mediaIdOf("anilist", 210482);

      await upsertBatch(await startImportRun("mal", "catalog_refresh"), [
        ml(61469, {
          titleRomaji: "Steel Ball Run",
          episodes: null,
          status: "releasing",
          popularity: 90_000,
        }),
      ]);
      expect(await media(sbr)).toEqual({
        title: "Steel Ball Run",
        episodes: null,
        status: "releasing",
        popularity: 500,
      });
      expect(await tagsOf(sbr)).toEqual(["Horses"]);

      // AniList's daily refresh (popularity changed) must not put "1 episode, finished" back.
      await upsertBatch(await run(), [
        al(
          190327,
          61469,
          {
            titleRomaji: "SBR 1st STAGE",
            episodes: 1,
            status: "finished",
            popularity: 600,
          },
          [{ name: "Horses", rank: 90 }],
        ),
      ]);
      expect(await media(sbr)).toMatchObject({
        title: "Steel Ball Run",
        episodes: null,
        status: "releasing",
        popularity: 600,
      });

      const listed = await run();
      await upsertBatch(listed, [
        al(210482, 61469, { titleRomaji: "SBR 2nd & 3rd STAGE", episodes: 11 }),
      ]);
      const [notes] = await query<{ notes: { conflicts: unknown[] } }>(
        sql`SELECT notes FROM import_run WHERE id = ${listed}`,
      );
      expect(notes?.notes.conflicts).toEqual([
        expect.objectContaining({ mediaIds: [sbr, split], keepId: sbr }),
      ]);
      expect(await mediaIdOf("anilist", 210482)).toBe(split);
      expect(await count("media")).toBe(2);
    });

    it("demoted MAL record leaves AniList the owner", async () => {
      await upsertBatch(await run(), [
        al(190327, 61469, { titleRomaji: "AniList title", episodes: 12 }),
      ]);
      const id = await mediaIdOf("mal", 61469);
      const mal = await startImportRun("mal", "catalog_refresh");
      await upsertBatch(mal, [
        ml(61469, {
          titleRomaji: "Different show",
          format: "movie",
          startYear: 2020,
          episodes: 1,
        }),
      ]);
      expect(await media(id)).toMatchObject({
        title: "AniList title",
        episodes: 12,
      });
      const [row] = await query<{ hash: string | null; notes: unknown }>(sql`
        SELECT (SELECT source_hash FROM media_external_id WHERE provider = 'mal' AND external_id = 61469) AS hash,
          (SELECT notes -> 'malMismatches' FROM import_run WHERE id = ${mal}) AS notes`);
      expect(row).toEqual({
        hash: null,
        notes: [{ malId: 61469, mediaId: id }],
      });
    });

    it("lowest MAL ID owns a title holding two MAL IDs", async () => {
      await upsertBatch(await startImportRun("mal", "catalog_refresh"), [
        ml(63825, { titleRomaji: "SBR 2nd Stage" }),
      ]);
      const id = await mediaIdOf("mal", 63825);
      await db().execute(
        sql`INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('mal', 'anime', 64547, ${id})`,
      );
      await upsertBatch(await startImportRun("mal", "catalog_refresh"), [
        ml(64547, { titleRomaji: "Dead entry" }),
      ]);
      expect(await media(id)).toMatchObject({ title: "SBR 2nd Stage" });
    });
  });

  it("resolves one title across offline-DB, AniList and MAL by field ownership", async () => {
    expect(await seed([offlineBebop])).toMatchObject({ inserted: 1 });
    const id = await mediaIdOf("mal", 1);
    expect(await mediaIdOf("anidb", 23)).toBe(id);

    // AniList finds the row through its cross-ID; it owns the main fields until MAL has its own record.
    expect(await seed([anilistById(1)])).toMatchObject({
      inserted: 0,
      updated: 1,
    });
    // MAL first (03): MAL's record takes the title over (they agree) and overwrites the main fields;
    // AniList keeps its own fields (cover colour) and the tags.
    expect(await seed([malBebop])).toMatchObject({ inserted: 0, updated: 1 });

    const [row] = await query<{
      title_english: string;
      synopsis: string;
      cover_color: string;
      score_mal: string;
      score_display: string;
      synonyms: string[];
      slug: string;
    }>(sql`SELECT * FROM media WHERE id = ${id}`);
    expect(await count("media")).toBe(1);
    expect(row).toMatchObject({
      title_english: "Cowboy Bebop",
      cover_color: "#f16b50",
      score_mal: "8.75",
      score_display: "8.75",
      slug: "cowboy-bebop",
    });
    expect(row?.synopsis.startsWith("Crime is timeless")).toBe(true);
    expect(row?.synonyms).toEqual(
      expect.arrayContaining([
        ...(offlineBebop.fields.synonyms ?? []),
        ...(anilistById(1).fields.synonyms ?? []),
      ]),
    );
    expect(await count("media_tag")).toBeGreaterThan(0);

    // Re-running an unchanged provider is a no-op.
    expect(await seed([offlineBebop])).toMatchObject({
      inserted: 0,
      updated: 0,
      skipped: 1,
    });
  });

  it("stores a clamped date and notes the count, keeping the first few as examples", async () => {
    const [item] = anilistPage("page-invalid-date");
    const manga = anilistAdapter.normalize(anilistAdapter.parse(item));
    const keep = config.catalog.clampedDateExamples;
    const copies = Array.from({ length: keep }, (_, i) => ({
      ...manga,
      externalIds: [
        {
          provider: "anilist" as const,
          kind: "manga" as const,
          id: 900_000 + i,
        },
      ],
    }));
    const run = await startImportRun("anilist", "catalog_seed");

    await importBatch(run, { records: [anilistById(1)], failed: 0 }, []);
    await importBatch(run, { records: [manga], failed: 0 }, []);
    await importBatch(run, { records: copies, failed: 0 }, []);

    const [row] = await query<{ end_date: string }>(
      sql`SELECT m.end_date::text FROM media m JOIN media_external_id e ON e.media_id = m.id
          WHERE e.provider = 'anilist' AND e.external_id = 81583`,
    );
    expect(row?.end_date).toBe("2016-06-30");
    const [stored] = await query<{ notes: ImportRunNotes }>(
      sql`SELECT notes FROM import_run WHERE id = ${run}`,
    );
    const first = {
      provider: "anilist",
      kind: "manga",
      externalId: 81583,
      field: "endDate",
      raw: "2016-06-31",
    };
    expect(stored?.notes.clampedDates?.count).toBe(keep + 1);
    expect(stored?.notes.clampedDates?.examples).toHaveLength(keep);
    expect(stored?.notes.clampedDates?.examples[0]).toEqual(first);
  });

  it("fails the batch when every record is rejected or the error is not about a value", async () => {
    const run = await startImportRun("anilist", "catalog_refresh");
    const bebop = anilistById(1);
    const rejected = (id: number): NormalizedMedia => ({
      ...bebop,
      externalIds: [{ provider: "anilist", kind: "anime", id }],
      fields: { ...bebop.fields, startDate: "2015-02-30" },
    });
    // Every record failing on its own is a systemic problem, not a bad record: never mark a whole batch failed.
    await expect(
      importBatch(run, { records: [rejected(1), rejected(2)], failed: 0 }, []),
    ).rejects.toThrow();
    // A bug (an AniList record without its own ID) is not a bad value either.
    const ownless: NormalizedMedia = {
      ...bebop,
      externalIds: [{ provider: "mal", kind: "anime", id: 1 }],
    };
    await expect(
      importBatch(run, { records: [ownless], failed: 0 }, []),
    ).rejects.toThrow("has no anilist ID");
    expect(await count("media")).toBe(0);
    const [stored] = await query<{ failed: number; notes: ImportRunNotes }>(
      sql`SELECT failed, notes FROM import_run WHERE id = ${run}`,
    );
    expect(stored).toEqual({ failed: 0, notes: {} });
  });

  it("serializes concurrent batches, so overlapping jobs never create the same title twice", async () => {
    const [a, b] = await Promise.all([
      startImportRun("anilist", "catalog_seed"),
      startImportRun("anilist", "catalog_refresh"),
    ]);
    const bebop = anilistById(1);
    await Promise.all([upsertBatch(a, [bebop]), upsertBatch(b, [bebop])]);
    expect(await count("media")).toBe(1);
  });
});
