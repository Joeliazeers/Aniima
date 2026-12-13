import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "@/config";
import { db } from "@/server/db/client";
import { pruneRecBatches } from "@/server/recs/prune";

// "use cache" bodies run as plain functions here; only the cache API calls need stubbing.
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
const {
  buildNewPicks,
  buildRewatchPicks,
  DEFAULT_PREFERENCES,
  generateSection,
  getDiscover,
  markNotInterested,
  undoNotInterested,
  getRecPreferences,
  recsReady,
  saveRecPreferences,
} = await import("@/server/recs/service");
type RecPreferences = import("@/server/recs/service").RecPreferences;

const NOW = new Date();
const MEDIA = 40;
const STATUSES = [
  "current",
  "planning",
  "completed",
  "dropped",
  "paused",
] as const;

/** 39 public anime, score 6.1–9.9 (even ids TV with genre 1, odd ids movies with genre 2), plus one popular NSFW title (id 40). */
async function seedCatalog() {
  await db().execute(sql`
    INSERT INTO media (kind, format, title_romaji, status, genre_ids, score_mal, score_bayes, popularity, cover_url, synopsis)
    SELECT 'anime', CASE WHEN i % 2 = 0 THEN 'tv' ELSE 'movie' END::media_format, 'A' || i, 'finished',
      CASE WHEN i % 2 = 0 THEN '{1}' ELSE '{2}' END::smallint[], 6 + i / 10.0, 6 + i / 10.0, i * 100,
      'https://example.invalid/c.jpg', 'Story.'
    FROM generate_series(1, ${MEDIA - 1}) i`);
  await db().execute(sql`
    INSERT INTO media (kind, format, title_romaji, status, genre_ids, score_mal, score_bayes, popularity, is_nsfw)
    VALUES ('anime', 'tv', 'Adult', 'finished', '{1}', 9.9, 9.9, 99999, true)`);
}

const picksFor = (prefs: Partial<RecPreferences> = {}, seed = 1) =>
  buildNewPicks("r1", "anime", {
    seed,
    now: NOW,
    prefs: { ...DEFAULT_PREFERENCES, minScore: 0, ...prefs },
  });

async function reset() {
  await db().execute(sql`TRUNCATE media, genre RESTART IDENTITY CASCADE`);
  await db().execute(sql`DELETE FROM "user" WHERE id IN ('r1')`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username) VALUES ('r1','R One','r1@users.invalid','rone')`);
  await db().execute(
    sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Drama','genre'), ('Isekai','theme')`,
  );
}

beforeEach(reset);

describe("rec preferences (integration)", () => {
  it("defaults to min score 7 and nothing filtered before the first save", async () => {
    expect(await getRecPreferences("r1")).toEqual(DEFAULT_PREFERENCES);
    expect(DEFAULT_PREFERENCES.minScore).toBe(7);
  });

  it("saves, dedupes and drops unknown genres, and refuses include ∩ exclude", async () => {
    const prefs = {
      includeGenreIds: [2, 1, 2, 99],
      excludeGenreIds: [3],
      minScore: 7.5,
      formats: ["tv" as const, "movie" as const],
      includeNsfw: true,
    };
    expect(await saveRecPreferences("r1", prefs)).toEqual({ ok: true });
    expect(await getRecPreferences("r1")).toEqual({
      ...prefs,
      includeGenreIds: [1, 2],
      formats: ["movie", "tv"],
    });
    expect(
      await saveRecPreferences("r1", { ...prefs, excludeGenreIds: [1] }),
    ).toEqual({ ok: false, error: "overlap" });
    expect((await getRecPreferences("r1")).excludeGenreIds).toEqual([3]);
  });
});

describe("New picks (integration, 05 Tests)", () => {
  beforeEach(seedCatalog);

  it("never returns completed, current or dropped titles (random lists)", async () => {
    for (let run = 0; run < 5; run++) {
      await db().execute(sql`DELETE FROM list_entry WHERE user_id = 'r1'`);
      const statuses = new Map<number, string>();
      for (let id = 1; id <= MEDIA; id++)
        if (Math.random() < 0.6)
          statuses.set(
            id,
            STATUSES[Math.floor(Math.random() * STATUSES.length)]!,
          );
      for (const [id, status] of statuses)
        await db().execute(
          sql`INSERT INTO list_entry (user_id, media_id, status) VALUES ('r1', ${id}, ${status}::list_status)`,
        );
      const picks = await picksFor({}, run);
      expect(picks.length).toBeGreaterThan(0);
      for (const p of picks)
        expect(["completed", "current", "dropped"]).not.toContain(
          statuses.get(p.mediaId),
        );
    }
  });

  it("respects include, exclude, min score, formats and NSFW; min score defaults to 7", async () => {
    const meta = new Map(
      (
        await db().execute<{
          id: number;
          genre: number;
          score: number;
          format: string;
          nsfw: boolean;
        }>(
          sql`SELECT id::int, genre_ids[1]::int AS genre, score_display::float8 AS score, format, is_nsfw AS nsfw FROM media`,
        )
      ).map((m) => [m.id, m]),
    );
    const all = (
      picks: { mediaId: number }[],
      check: (m: {
        genre: number;
        score: number;
        format: string;
        nsfw: boolean;
      }) => boolean,
    ) => picks.length > 0 && picks.every((p) => check(meta.get(p.mediaId)!));
    expect(
      all(await picksFor({ includeGenreIds: [2] }), (m) => m.genre === 2),
    ).toBe(true);
    expect(
      all(await picksFor({ excludeGenreIds: [2] }), (m) => m.genre !== 2),
    ).toBe(true);
    expect(all(await picksFor({ minScore: 9 }), (m) => m.score >= 9)).toBe(
      true,
    );
    // A manga format in the shared list doesn't empty the anime section.
    expect(
      all(
        await picksFor({ formats: ["movie", "manga"] }),
        (m) => m.format === "movie",
      ),
    ).toBe(true);
    expect(all(await picksFor(), (m) => !m.nsfw)).toBe(true);
    expect(
      (await picksFor({ includeNsfw: true })).some(
        (p) => meta.get(p.mediaId)!.nsfw,
      ),
    ).toBe(true);
    expect(
      all(
        await buildNewPicks("r1", "anime", {
          seed: 1,
          now: NOW,
          prefs: DEFAULT_PREFERENCES,
        }),
        (m) => m.score >= 7,
      ),
    ).toBe(true);
  });

  it("is deterministic for one seed, and every pick has a reason", async () => {
    const a = await picksFor({}, 7);
    expect(await picksFor({}, 7)).toEqual(a);
    expect(a).toHaveLength(10);
    expect(a.every((p) => p.reasons.length > 0)).toBe(true);
  });

  it("is 4 taste picks then 6 surprises, none repeated", async () => {
    const picks = await picksFor({}, 3);
    expect(picks).toHaveLength(10);
    expect(new Set(picks.map((p) => p.mediaId)).size).toBe(10);
    expect(
      picks.slice(0, 4).every((p) => p.reasons[0]?.kind !== "surprise"),
    ).toBe(true);
    expect(picks.slice(4).every((p) => p.reasons[0]?.kind === "surprise")).toBe(
      true,
    );
  });

  it("never duplicates and stops short under strict filters", async () => {
    const picks = await picksFor({ minScore: 9.5 }, 3); // 5 titles qualify (ids 35–39; the NSFW 40 is off)
    expect(new Set(picks.map((p) => p.mediaId)).size).toBe(picks.length);
    expect(picks.length).toBeLessThan(10);
  });

  it("franchise rule on surprises: an unseen season 2 becomes season 1 or is dropped", async () => {
    await db().execute(
      sql`INSERT INTO media_relation VALUES (11, 1, 'prequel')`,
    );
    for (let seed = 1; seed <= 20; seed++)
      expect((await picksFor({}, seed)).map((p) => p.mediaId)).not.toContain(
        11,
      );
  });

  it("excludes not-interested titles and offers season 1 instead of an unseen season 2", async () => {
    // 39 (best score) is season 2 of 3, which the user hasn't seen; 38 is "not interested".
    await db().execute(
      sql`INSERT INTO media_relation VALUES (39, 3, 'prequel')`,
    );
    await db().execute(
      sql`INSERT INTO rec_feedback (user_id, media_id) VALUES ('r1', 38)`,
    );
    const ids = (await picksFor()).map((p) => p.mediaId);
    expect(ids).not.toContain(39);
    expect(ids).not.toContain(38);
    expect(ids).toContain(3);
  });
});

describe("Rewatch picks (integration, 05)", () => {
  beforeEach(seedCatalog);

  const entry = (
    id: number,
    status: string,
    extra: { score?: number; finished?: string; repeating?: boolean } = {},
  ) =>
    db().execute(sql`
      INSERT INTO list_entry (user_id, media_id, status, score, finished_at, is_repeating)
      VALUES ('r1', ${id}, ${status}::list_status, ${extra.score ?? null}, ${extra.finished ?? "2024-01-01"}::date, ${extra.repeating ?? false})`);

  it("takes only completed titles, not being repeated, finished over 90 days ago, own score over community", async () => {
    await entry(1, "completed", { score: 9 }); // community 6.1, own 9: in
    await entry(39, "completed", { score: 5 }); // community 9.9, own 5: below 7, out
    await entry(2, "completed", {
      finished: new Date().toISOString().slice(0, 10),
    }); // just finished
    await entry(4, "completed", { repeating: true });
    await entry(6, "current");
    await entry(20, "completed"); // community 8.0, unscored: in
    await db().execute(
      sql`INSERT INTO media_relation VALUES (20, 31, 'sequel')`,
    );
    await db().execute(
      sql`UPDATE media SET status = 'releasing' WHERE id = 31`,
    );
    const picks = await buildRewatchPicks("r1", "anime", {
      seed: 1,
      now: NOW,
      prefs: DEFAULT_PREFERENCES,
    });
    expect(picks.map((p) => p.mediaId).sort((a, b) => a - b)).toEqual([1, 20]);
    expect(picks.find((p) => p.mediaId === 20)?.reasons[0]).toEqual({
      kind: "sequel",
      title: "A31",
    });
  });
});

describe("Rewatch picks: formats and genres (integration, 05)", () => {
  beforeEach(seedCatalog);

  it("unscored side formats are left out; unscored main formats use the community score; include genres don't filter", async () => {
    await db().execute(sql`UPDATE media SET format = 'special' WHERE id = 22`);
    await db().execute(sql`UPDATE media SET format = 'ova' WHERE id = 24`);
    const done = (id: number, score: number | null) =>
      db().execute(sql`
        INSERT INTO list_entry (user_id, media_id, status, score, finished_at)
        VALUES ('r1', ${id}, 'completed', ${score}, '2024-01-01')`);
    await done(22, null); // special, unscored: out
    await done(24, 8); // ova, own 8: in
    await done(26, null); // tv, community 8.6, unscored: in
    await done(27, null); // movie (genre 2), community 8.7: in although include = [1]
    const picks = await buildRewatchPicks("r1", "anime", {
      seed: 1,
      now: NOW,
      prefs: { ...DEFAULT_PREFERENCES, includeGenreIds: [1] },
    });
    expect(picks.map((p) => p.mediaId).sort((a, b) => a - b)).toEqual([
      24, 26, 27,
    ]);
  });
});

describe("generate + cooldown (integration, 05 Tests)", () => {
  beforeEach(seedCatalog);

  it("two concurrent generates of one section: exactly one succeeds, the batch is stored", async () => {
    const results = await Promise.all([
      generateSection("r1", "new_anime"),
      generateSection("r1", "new_anime"),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const refused = results.find((r) => !r.ok);
    expect(refused).toMatchObject({ ok: false, error: "cooldown" });
    const view = await getDiscover("r1", "anime");
    expect(view.new.items).toHaveLength(10);
    expect(view.new.nextAvailableAt!.getTime() - Date.now()).toBeGreaterThan(
      (config.recs.cooldownHours - 1) * 3600_000,
    );
    expect(view.rewatch).toMatchObject({ nextAvailableAt: null, items: [] });
    expect(view.hasAnyBatch).toBe(true);
  });

  it("recsReady: false before a generate and while cooling down, true once a cooldown ends", async () => {
    expect(await recsReady("r1")).toBe(false);
    await generateSection("r1", "new_anime");
    expect(await recsReady("r1")).toBe(false);
    await db().execute(
      sql`UPDATE rec_cooldown SET next_available_at = now() - interval '1 minute' WHERE user_id = 'r1'`,
    );
    expect(await recsReady("r1")).toBe(true);
  });

  it("an empty generate doesn't spend the cooldown; saving preferences doesn't reset it", async () => {
    // Nothing completed, so Rewatch has no pool.
    expect(await generateSection("r1", "rewatch_anime")).toEqual({
      ok: false,
      error: "empty",
    });
    expect(
      (await getDiscover("r1", "anime")).rewatch.nextAvailableAt,
    ).toBeNull();
    expect((await generateSection("r1", "new_anime")).ok).toBe(true);
    await saveRecPreferences("r1", { ...DEFAULT_PREFERENCES, minScore: 8 });
    expect(await generateSection("r1", "new_anime")).toMatchObject({
      error: "cooldown",
    });
  });

  it("a generate that fails after the claim rolls the claim back", async () => {
    await db().execute(sql`
      CREATE FUNCTION test_boom() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'boom'; END $$`);
    await db().execute(
      sql`CREATE TRIGGER boom BEFORE INSERT ON rec_item FOR EACH ROW EXECUTE FUNCTION test_boom()`,
    );
    try {
      await expect(generateSection("r1", "new_anime")).rejects.toThrow();
    } finally {
      await db().execute(sql`DROP TRIGGER boom ON rec_item`);
      await db().execute(sql`DROP FUNCTION test_boom()`);
    }
    const view = await getDiscover("r1", "anime");
    expect(view.new.nextAvailableAt).toBeNull();
    expect(view.hasAnyBatch).toBe(false);
  });
});

describe("not interested + prune (integration, 05)", () => {
  beforeEach(seedCatalog);

  it("hides a pick from the stored batch and from the next New picks; Undo brings it back", async () => {
    await generateSection("r1", "new_anime");
    const [first] = (await getDiscover("r1", "anime")).new.items;
    await markNotInterested("r1", first!.id);
    await markNotInterested("r1", first!.id); // idempotent
    expect(
      (await getDiscover("r1", "anime")).new.items.map((i) => i.id),
    ).not.toContain(first!.id);
    expect((await picksFor()).map((p) => p.mediaId)).not.toContain(first!.id);
    await undoNotInterested("r1", first!.id);
    expect(
      (await getDiscover("r1", "anime")).new.items.map((i) => i.id),
    ).toContain(first!.id);
  });

  it("prune keeps the newest 5 batches per user and section", async () => {
    await db().execute(sql`
      INSERT INTO rec_batch (user_id, section, algo_version, prefs_snapshot, created_at)
      SELECT 'r1', s::rec_section, 1, '{}', now() - make_interval(hours => i)
      FROM generate_series(1, 7) i, unnest('{new_anime,new_manga}'::text[]) s`);
    const [{ id: newest } = { id: 0 }] = await db().execute<{ id: number }>(
      sql`SELECT id::int FROM rec_batch WHERE section = 'new_anime' ORDER BY created_at DESC LIMIT 1`,
    );
    await db().execute(
      sql`INSERT INTO rec_item (batch_id, rank, media_id, score, reasons) VALUES (${newest}, 1, 1, 1, '[]')`,
    );
    expect(await pruneRecBatches()).toBe(4);
    const left = await db().execute<{ section: string; n: number }>(
      sql`SELECT section, count(*)::int AS n FROM rec_batch GROUP BY section ORDER BY section`,
    );
    expect(left.map((r) => [r.section, r.n])).toEqual([
      ["new_anime", config.recs.keepBatches],
      ["new_manga", config.recs.keepBatches],
    ]);
    expect((await getDiscover("r1", "anime")).new.items).toHaveLength(1);
  });
});
