import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { insertOwner } from "./owner";
import { media } from "@/server/db/schema";

// "use cache" bodies run as plain functions here; only the cache API calls need stubbing.
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

const { getMediaDetail } = await import("@/server/catalog/detail-service");

const ids = new Map<string, number>();
const id = (title: string) => {
  const found = ids.get(title);
  if (found === undefined) throw new Error(`no fixture titled ${title}`);
  return found;
};
const open = { includeNsfw: false };

beforeAll(async () => {
  const d = db();
  await d.execute(
    sql`TRUNCATE media, genre, tag, organization, person, import_run RESTART IDENTITY CASCADE`,
  );
  await insertOwner();
  await d.execute(
    sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Drama','genre'), ('Seinen','demographic')`,
  );
  await d.execute(sql`
    INSERT INTO media (kind, format, title_romaji, title_english, status, genre_ids, score_mal, popularity,
                       is_nsfw, visibility, owner_id, slug, synopsis, start_date, start_year) VALUES
      ('anime','tv','Season One','One','finished','{2,1}',8,100,false,'public',NULL,'season-one','<i>Hi</i>','2010-01-01',2010),
      ('anime','tv','Season Two','Two','finished','{1}',8,90,false,'public',NULL,'season-two',NULL,'2012-01-01',2012),
      ('anime','tv','Season Zero','Zero','finished','{1}',8,80,false,'public',NULL,'season-zero',NULL,'2008-01-01',2008),
      ('anime','ova','Secret Side','Side','finished','{}',7,10,true,'public',NULL,'secret-side',NULL,NULL,NULL),
      ('anime','tv','Private One','Private','finished','{}',7,10,false,'private','u1','private-one',NULL,NULL,NULL),
      ('manga','manga','Source Manga','Source','finished','{3}',9,70,false,'public',NULL,'source-manga',NULL,'2005-01-01',2005)`);
  const rows = await d
    .select({ id: media.id, title: media.titleRomaji })
    .from(media);
  for (const r of rows) ids.set(r.title, r.id);
  const [one, two, zero, side, priv, manga] = [
    id("Season One"),
    id("Season Two"),
    id("Season Zero"),
    id("Secret Side"),
    id("Private One"),
    id("Source Manga"),
  ];
  await d.execute(
    sql`INSERT INTO tag (name) VALUES ('Time Travel'), ('Ensemble Cast')`,
  );
  await d.execute(
    sql`INSERT INTO media_tag (media_id, tag_id, rank) VALUES (${one}, 1, 70), (${one}, 2, 90)`,
  );
  await d.execute(
    sql`INSERT INTO organization (name) VALUES ('Studio A'), ('Publisher B')`,
  );
  await d.execute(
    sql`INSERT INTO media_org (media_id, org_id, role) VALUES (${one}, 1, 'animation_studio'), (${one}, 2, 'producer')`,
  );
  await d.execute(sql`INSERT INTO person (name) VALUES ('Author X')`);
  await d.execute(
    sql`INSERT INTO media_person (media_id, person_id, role) VALUES (${manga}, 1, 'story_art')`,
  );
  // A pair is stored once, from the side imported last (docs/plan/02, media_relation): (media, related, r) = related is media's r.
  await d.execute(sql`INSERT INTO media_relation (media_id, related_media_id, relation) VALUES
    (${one}, ${two}, 'sequel'),
    (${one}, ${manga}, 'adaptation'),
    (${one}, ${side}, 'side_story'),
    (${one}, ${priv}, 'other'),
    (${zero}, ${one}, 'sequel')`);
});

describe("getMediaDetail", () => {
  it("returns null for a missing id, the wrong kind and a private entry", async () => {
    expect(await getMediaDetail(999_999, "anime", open)).toBeNull();
    expect(await getMediaDetail(id("Season One"), "manga", open)).toBeNull();
    expect(await getMediaDetail(id("Private One"), "anime", open)).toBeNull();
  });

  it("hides an nsfw title unless the viewer opted in", async () => {
    const side = id("Secret Side");
    expect(await getMediaDetail(side, "anime", open)).toBeNull();
    expect(
      (await getMediaDetail(side, "anime", { includeNsfw: true }))?.titleRomaji,
    ).toBe("Secret Side");
  });

  it("loads genres, tags, organizations in one view model", async () => {
    const one = await getMediaDetail(id("Season One"), "anime", open);
    expect(one?.genres.map((g) => g.name)).toEqual(["Action", "Drama"]);
    expect(one?.tags.map((t) => t.name)).toEqual([
      "Ensemble Cast",
      "Time Travel",
    ]);
    expect(one?.orgs).toEqual([
      { name: "Publisher B", role: "producer" },
      { name: "Studio A", role: "animation_studio" },
    ]);
    const manga = await getMediaDetail(id("Source Manga"), "manga", open);
    expect(manga?.people).toEqual([{ name: "Author X", role: "story_art" }]);
    expect(manga?.genres.map((g) => g.name)).toEqual(["Seinen"]);
  });

  it("reads relations in both directions and hides private and nsfw targets", async () => {
    const one = await getMediaDetail(id("Season One"), "anime", open);
    const pairs = one?.relations.map((r) => [r.relation, r.media.titleRomaji]);
    expect(pairs).toEqual([
      ["prequel", "Season Zero"],
      ["sequel", "Season Two"],
      ["adaptation", "Source Manga"],
    ]);
  });

  it("translates a stored row into the inverse label for the other side", async () => {
    // The row (One, Two, sequel) read from Two is Two's prequel; (One, manga, adaptation) stays adaptation.
    const two = await getMediaDetail(id("Season Two"), "anime", open);
    expect(
      two?.relations.map((r) => [r.relation, r.media.titleRomaji]),
    ).toEqual([["prequel", "Season One"]]);
    const manga = await getMediaDetail(id("Source Manga"), "manga", open);
    expect(
      manga?.relations.map((r) => [r.relation, r.media.titleRomaji]),
    ).toEqual([["adaptation", "Season One"]]);
  });
});
