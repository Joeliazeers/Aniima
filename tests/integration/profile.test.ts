import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { kindStats } from "@/server/profile/repo";

// "use cache" bodies run as plain functions here; only the cache API calls need stubbing.
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
const {
  getPrivacy,
  getProfile,
  getProfileShelves,
  getProfileStats,
  updatePrivacy,
} = await import("@/server/profile/service");
const { currentSeason } = await import("@/server/catalog/season");

async function reset() {
  await db().execute(sql`TRUNCATE media, genre RESTART IDENTITY CASCADE`);
  await db().execute(sql`DELETE FROM "user" WHERE id IN ('p1','p2')`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username, birthdate, show_age, profile_public) VALUES
      ('p1','P One','p1@users.invalid','Pone','2000-10-16',true,true),
      ('p2','P Two','p2@users.invalid','ptwo','2000-01-01',false,false)`);
}

beforeEach(reset);

describe("profile stats (integration)", () => {
  it("match a hand-computed check: counts, days, mean, histogram, top genres", async () => {
    await db().execute(
      sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Drama','genre'), ('Seinen','demographic')`,
    );
    await db().execute(sql`
      INSERT INTO media (kind, format, title_romaji, status, episodes, chapters, volumes, duration_min, genre_ids, visibility) VALUES
        ('anime','tv','A','finished',12,NULL,NULL,24,'{1,2,3}','public'),
        ('anime','movie','B','finished',1,NULL,NULL,120,'{1}','public'),
        ('anime','tv','C','releasing',NULL,NULL,NULL,NULL,'{2}','public'),
        ('manga','manga','M','finished',NULL,50,5,NULL,'{2}','public')`);
    await db().execute(sql`
      INSERT INTO list_entry (user_id, media_id, status, progress, progress_volumes, score) VALUES
        ('p1',1,'completed',12,0,8), ('p1',2,'completed',1,0,10), ('p1',3,'current',6,0,NULL), ('p1',4,'current',30,3,7)`);
    const { anime, manga } = await getProfileStats("p1");
    expect(anime.total).toBe(3);
    expect(anime.perStatus).toEqual({ completed: 2, current: 1 });
    expect(anime.progress).toBe(19);
    // 12×24 + 1×120 + 6×24 (the default for an unknown duration) = 552 minutes
    expect(anime.daysWatched).toBeCloseTo(552 / 1440, 6);
    expect(anime.meanScore).toBe(9);
    expect(anime.histogram).toEqual([0, 0, 0, 0, 0, 0, 0, 1, 0, 1]);
    // Demographics are not genres; Action and Drama tie at 2 and 2? A: Action+Drama, B: Action, C: Drama.
    expect(anime.topGenres).toEqual([
      { name: "Action", n: 2 },
      { name: "Drama", n: 2 },
    ]);
    expect(manga).toMatchObject({
      total: 1,
      progress: 30,
      volumes: 3,
      meanScore: 7,
      perStatus: { current: 1 },
    });
    expect(manga.topGenres).toEqual([{ name: "Drama", n: 1 }]);
  });

  it("a 2,000-entry list aggregates in under 40 ms of DB time (docs/plan/07)", async () => {
    await db().execute(
      sql`INSERT INTO genre (name, "group") SELECT 'G' || g, 'genre' FROM generate_series(1, 20) g`,
    );
    await db().execute(sql`
      INSERT INTO media (kind, format, title_romaji, status, chapters, volumes, genre_ids, visibility)
      SELECT 'manga', 'manga', 'T' || g, 'finished', 100, 10, ARRAY[(g % 20) + 1, ((g + 7) % 20) + 1]::smallint[], 'public'
      FROM generate_series(1, 2000) g`);
    await db().execute(sql`
      INSERT INTO list_entry (user_id, media_id, status, progress, progress_volumes, score)
      SELECT 'p1', id, (ARRAY['current','completed','planning','paused','dropped'])[1 + id % 5]::list_status, id % 100, id % 10, 1 + id % 10 FROM media`);
    await db().execute(sql`ANALYZE media, list_entry, genre`);
    const stats = () => kindStats("p1", "manga", 24, 5, 10);
    await stats(); // plan once; the budget is the warm aggregate for one kind
    const started = performance.now();
    const manga = await stats();
    const ms = performance.now() - started;
    expect(manga.total).toBe(2000);
    expect(manga.histogram.reduce((a, b) => a + b, 0)).toBe(2000);
    expect(ms).toBeLessThan(40);
  });

  it("a private profile is not found to anyone but its owner; age is opt-in", async () => {
    expect(await getProfile("ptwo", undefined)).toEqual({ found: false });
    expect(await getProfile("ptwo", "p1")).toEqual({ found: false });
    expect(await getProfile("nobody", "p1")).toEqual({ found: false });
    const owner = await getProfile("ptwo", "p2");
    expect(owner).toMatchObject({
      found: true,
      owner: true,
      header: { age: null, profilePublic: false },
    });
    // The username is case-insensitive (citext); show_age + birthdate give a whole-year age.
    const pub = await getProfile("PONE", undefined);
    expect(pub).toMatchObject({
      found: true,
      owner: false,
      header: { username: "Pone", name: "P One" },
    });
    if (!pub.found || pub.header.age === null) throw new Error("age missing");
    expect(pub.header.age).toBeGreaterThanOrEqual(25);
  });

  it("This Season: only this season's anime by status, newest first; manga being read ignores seasons", async () => {
    const { season, year } = currentSeason(new Date());
    const other = season === "winter" ? "summer" : "winter";
    await db().execute(sql`
      INSERT INTO media (kind, format, title_romaji, status, episodes, chapters, season, season_year, visibility) VALUES
        ('anime','tv','Now A','releasing',12,NULL,${season}::season,${year},'public'),
        ('anime','tv','Now B','releasing',12,NULL,${season}::season,${year},'public'),
        ('anime','tv','Now Done','finished',12,NULL,${season}::season,${year},'public'),
        ('anime','tv','Old','finished',12,NULL,${other}::season,${year},'public'),
        ('manga','manga','Reading','releasing',NULL,40,NULL,NULL,'public')`);
    await db().execute(sql`
      INSERT INTO list_entry (user_id, media_id, status, progress, updated_at) VALUES
        ('p1',1,'current',3,'2026-01-01'), ('p1',2,'current',5,'2026-02-01'), ('p1',3,'completed',12,now()),
        ('p1',4,'current',1,now()), ('p1',5,'current',9,now()), ('p2',1,'current',1,now())`);
    const shelves = await getProfileShelves("p1");
    expect(shelves.watching.map((r) => r.card.titleRomaji)).toEqual([
      "Now B",
      "Now A",
    ]);
    expect(shelves.completed.map((r) => r.card.titleRomaji)).toEqual([
      "Now Done",
    ]);
    expect(shelves.reading.map((r) => r.card.titleRomaji)).toEqual(["Reading"]);
    expect(shelves.watching[0]?.entry.progress).toBe(5);
  });

  it("privacy updates change only the fields given, refuse a bad birthdate, and flip visibility at once", async () => {
    expect(await updatePrivacy("p1", { profilePublic: false })).toEqual({
      ok: true,
    });
    expect(await getPrivacy("p1")).toEqual({
      profilePublic: false,
      showAge: true,
      birthdate: "2000-10-16",
    });
    expect(await getProfile("pone", undefined)).toEqual({ found: false });
    expect(await updatePrivacy("p1", { birthdate: "2999-01-01" })).toEqual({
      ok: false,
      error: "bad_birthdate",
    });
    expect((await getPrivacy("p1"))?.birthdate).toBe("2000-10-16");
    await updatePrivacy("p1", {
      profilePublic: true,
      showAge: false,
      birthdate: null,
    });
    const pub = await getProfile("pone", undefined);
    expect(pub).toMatchObject({ found: true, header: { age: null } });
  });
});
