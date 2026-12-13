import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { recomputeBayes } from "@/server/catalog/service";
import { db } from "@/server/db/client";

const bayesByTitle = async () =>
  Object.fromEntries(
    [
      ...(await db().execute<{
        title_romaji: string;
        score_bayes: string | null;
      }>(sql`SELECT title_romaji, score_bayes FROM media`)),
    ].map((r) => [r.title_romaji, r.score_bayes]),
  );

describe("recomputeBayes", () => {
  beforeEach(async () => {
    await db().execute(
      sql`TRUNCATE media, import_run RESTART IDENTITY CASCADE`,
    );
    await db().execute(sql`
      INSERT INTO media (kind, title_romaji, score_mal, score_anilist, popularity) VALUES
        ('anime', 'A', 8, NULL, 100),
        ('anime', 'B', 6, NULL, 300),
        ('anime', 'Unscored', NULL, NULL, 50),
        ('manga', 'M', NULL, 70, 10)`);
  });

  it("matches (v·R + m·C) / (v + m) per kind and rewrites nothing on a second run", async () => {
    // anime: m = 70th percentile of [100, 300] = 240, C = mean(8, 6) = 7
    //   A = (100·8 + 240·7) / 340 = 7.294…, B = (300·6 + 240·7) / 540 = 6.444…
    // manga: one row, m = 10, C = 7.0 (score_anilist 70 / 10) → 7.000
    expect(await recomputeBayes()).toBe(3);
    expect(await bayesByTitle()).toEqual({
      A: "7.294",
      B: "6.444",
      Unscored: null,
      M: "7.000",
    });
    expect(await recomputeBayes()).toBe(0);
  });

  it("clears the score of media that lost their score", async () => {
    await recomputeBayes();
    await db().execute(
      sql`UPDATE media SET score_mal = NULL WHERE title_romaji = 'B'`,
    );
    await recomputeBayes();
    // B unscored: anime stats are now A alone (m = 100, C = 8) → A = 8.000
    expect(await bayesByTitle()).toMatchObject({ A: "8.000", B: null });
  });
});
