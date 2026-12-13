import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { findSimilar } from "@/server/catalog/repo";
import { media } from "@/server/db/schema";
import { insertOwner } from "./owner";

const ids = new Map<string, number>();
const id = (title: string) => {
  const found = ids.get(title);
  if (found === undefined) throw new Error(`no fixture titled ${title}`);
  return found;
};
const titles = async (title: string, includeNsfw = false) =>
  (await findSimilar(id(title), "anime", { includeNsfw })).map(
    (m) => m.titleRomaji,
  );

beforeAll(async () => {
  const d = db();
  await d.execute(
    sql`TRUNCATE media, genre, tag, import_run RESTART IDENTITY CASCADE`,
  );
  await insertOwner();
  await d.execute(
    sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Drama','genre')`,
  );
  await d.execute(
    sql`INSERT INTO tag (name) VALUES ('Time Travel'), ('Ensemble Cast'), ('Isekai')`,
  );
  await d.execute(sql`
    INSERT INTO media (kind, format, title_romaji, status, genre_ids, score_mal, popularity, is_nsfw, visibility, owner_id) VALUES
      ('anime','tv','Source','finished','{1,2}',8,100,false,'public',NULL),
      ('anime','tv','Twin','finished','{1,2}',8,90,false,'public',NULL),
      ('anime','tv','Cousin','finished','{1}',8,80,false,'public',NULL),
      ('anime','tv','Sequel','finished','{1,2}',8,70,false,'public',NULL),
      ('manga','manga','Manga Twin','finished','{1,2}',8,60,false,'public',NULL),
      ('anime','tv','Lewd Twin','finished','{1,2}',8,50,true,'public',NULL),
      ('anime','tv','Bad Twin','finished','{1,2}',5,40,false,'public',NULL),
      ('anime','tv','Future Twin','not_yet_released','{1,2}',8,30,false,'public',NULL),
      ('anime','tv','Private Twin','finished','{1,2}',8,20,false,'private','u1'),
      ('anime','tv','Untagged','finished','{1,2}',8,10,false,'public',NULL)`);
  for (const r of await d
    .select({ id: media.id, title: media.titleRomaji })
    .from(media))
    ids.set(r.title, r.id);
  const tag = (title: string, tagId: number, rank: number) =>
    sql`(${id(title)}, ${tagId}, ${rank})`;
  await d.execute(sql`INSERT INTO media_tag (media_id, tag_id, rank) VALUES
    ${sql.join(
      [
        tag("Source", 1, 90),
        tag("Source", 2, 70),
        tag("Twin", 1, 90),
        tag("Twin", 2, 70),
        tag("Cousin", 1, 90),
        tag("Cousin", 3, 80),
        tag("Sequel", 1, 90),
        tag("Sequel", 2, 70),
        tag("Manga Twin", 1, 90),
        tag("Lewd Twin", 1, 90),
        tag("Bad Twin", 1, 90),
        tag("Future Twin", 1, 90),
        tag("Private Twin", 1, 90),
      ],
      sql`, `,
    )}`);
  await d.execute(
    sql`INSERT INTO media_relation (media_id, related_media_id, relation) VALUES (${id("Source")}, ${id("Sequel")}, 'sequel')`,
  );
});

describe("findSimilar", () => {
  it("ranks the closest tags first and drops the related, other-kind, nsfw, low-score, unreleased and private", async () => {
    expect(await titles("Source")).toEqual(["Twin", "Cousin"]);
  });

  it("returns card fields typed as the page expects (numbers, not driver strings)", async () => {
    const [first] = await findSimilar(id("Source"), "anime", {
      includeNsfw: false,
    });
    expect(first).toMatchObject({
      id: id("Twin"),
      scoreDisplay: 8,
      titleRomaji: "Twin",
    });
  });

  it("lets an nsfw viewer see nsfw picks", async () => {
    expect(await titles("Source", true)).toContain("Lewd Twin");
  });

  it("gives a title without tags no similar row", async () => {
    expect(await titles("Untagged")).toEqual([]);
  });
});
