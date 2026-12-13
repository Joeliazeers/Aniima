import { cache } from "react";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import { allGenres } from "@/server/catalog/browse-service";
import { FORMATS } from "@/server/catalog/browse-query";
import { claimCooldown } from "./cooldown";
import {
  applyFranchiseRule,
  diversify,
  heroFirst,
  newPickReasons,
  pickRewatch,
  rewatchReasons,
  scoreCandidates,
  surpriseReasons,
  type Candidate,
  type Reason,
  type Scored,
} from "./rank";
import * as repo from "./repo";
import type { RecCardRow, RecPreferenceRow, RecSection } from "./repo";
import { buildTaste } from "./taste";

// Recommendation rules, docs/plan/05-recommendations.md.

export type RecPreferences = RecPreferenceRow;

/** No saved row = these (05, "Preferences"). */
export const DEFAULT_PREFERENCES: RecPreferences = {
  includeGenreIds: [],
  excludeGenreIds: [],
  minScore: config.recs.defaultMinScore,
  formats: [],
  includeNsfw: false,
};

export async function getRecPreferences(
  userId: string,
): Promise<RecPreferences> {
  return (await repo.findPreference(userId)) ?? DEFAULT_PREFERENCES;
}

export type SavePreferencesResult =
  { ok: true } | { ok: false; error: "overlap" };

/** Saving never touches the cooldown (05: "Applies to your next generate"). Unknown genre ids are dropped. */
export async function saveRecPreferences(
  userId: string,
  prefs: RecPreferences,
): Promise<SavePreferencesResult> {
  const include = new Set(prefs.includeGenreIds);
  if (prefs.excludeGenreIds.some((id) => include.has(id)))
    return { ok: false, error: "overlap" };
  const known = new Set(
    await repo.existingGenreIds([
      ...prefs.includeGenreIds,
      ...prefs.excludeGenreIds,
    ]),
  );
  const clean = (ids: number[]) =>
    [...new Set(ids)].filter((id) => known.has(id)).sort((a, b) => a - b);
  await repo.upsertPreference(userId, {
    ...prefs,
    includeGenreIds: clean(prefs.includeGenreIds),
    excludeGenreIds: clean(prefs.excludeGenreIds),
    formats: [...new Set(prefs.formats)].sort(),
  });
  return { ok: true };
}

export type RecKind = "anime" | "manga";

export interface RecPick {
  mediaId: number;
  score: number;
  reasons: Reason[];
}

/**
 * A New Anime / New Manga batch (05): `forYou` taste picks (steps 1–5: hard filters, taste profile,
 * franchise rule, MMR, hero first), then surprises: a draw under the same filters seeded by `seed`
 * (the batch id), through the franchise rule too, filling the batch.
 */
export async function buildNewPicks(
  userId: string,
  kind: RecKind,
  options: { seed: number; now: Date; prefs: RecPreferences },
): Promise<RecPick[]> {
  const r = config.recs;
  const { prefs, seed } = options;
  const section: RecSection = kind === "anime" ? "new_anime" : "new_manga";
  const query: repo.CandidateQuery = {
    userId,
    kind,
    minScore: prefs.minScore,
    includeGenreIds: prefs.includeGenreIds,
    excludeGenreIds: prefs.excludeGenreIds,
    // One format list serves both kinds: only this kind's formats filter it.
    formats: prefs.formats.filter((f) => FORMATS[kind].includes(f)),
    includeNsfw: prefs.includeNsfw,
    recentlyShown: [],
    limit: r.candidateLimit,
  };
  // The taste profile and the candidate pool don't depend on each other: one round trip of latency.
  const [entries, { rows, features, recent }] = await Promise.all([
    repo.tasteEntries(userId, kind),
    (async () => {
      const recent = await repo.findRecentlyShown(
        userId,
        section,
        r.freshnessBatches,
      );
      let rows = await repo.findCandidates({ ...query, recentlyShown: recent });
      // Freshness gives way when it leaves too little to choose from (05).
      if (rows.length < r.freshnessMinPool && recent.length > 0)
        rows = await repo.findCandidates(query);
      const features = await repo.findFeatures(
        rows.map((row) => row.id),
        kind,
      );
      return {
        rows,
        features: new Map(features.map((f) => [f.id, f])),
        recent,
      };
    })(),
  ]);
  const taste = buildTaste(entries, options.now);
  const scored = scoreCandidates(
    rows.map((row) => ({
      ...row,
      tags: new Map(features.get(row.id)?.tags),
      creators: features.get(row.id)?.creators ?? [],
    })),
    taste,
    seed,
  );
  const top = scored.slice(0, r.rerankPool);
  const forYou = heroFirst(
    diversify(
      await franchise(userId, top, scored),
      Math.min(r.forYou, r.batchSize),
    ),
  );
  const taken = new Set(forYou.map((p) => p.item.id));
  const need = r.batchSize - forYou.length;
  const draw = (recentlyShown: number[]) =>
    repo.findSurprises({
      ...query,
      recentlyShown,
      seed,
      excludeIds: [...taken],
      limit: r.surprisePool,
    });
  let drawn = await draw(recent);
  if (drawn.length < need && recent.length > 0) drawn = await draw([]);
  // Surprises carry no score; the Scored shape is only what the franchise rule walks.
  const asScored = drawn.map((row): Scored<Candidate> => ({
    item: { ...row, tags: new Map<number, number>(), creators: [] },
    score: 0,
    genres: new Map<number, number>(),
    tags: new Map<number, number>(),
  }));
  // shortcut: a prequel outside the taste pool and this draw counts as not passing the filters; widen the
  // replacement pool if that drops surprises users would have seen.
  const surprises = (
    await franchise(userId, asScored, [...scored, ...asScored])
  )
    .filter((s) => !taken.has(s.item.id))
    .slice(0, need);
  const genreName = await repo.findGenreNames([
    ...new Set([...forYou, ...surprises].flatMap((p) => p.item.genreIds)),
  ]);
  const context = { includeGenreIds: prefs.includeGenreIds, genreName };
  return [
    ...forYou.map((p) => ({
      mediaId: p.item.id,
      score: p.score,
      reasons: newPickReasons(p.item, taste, context),
    })),
    ...surprises.map((p) => ({
      mediaId: p.item.id,
      score: p.score,
      reasons: surpriseReasons(p.item, context),
    })),
  ];
}

/** The franchise rule (05) over `picks`, replacements taken from `pool`. */
async function franchise(
  userId: string,
  picks: Scored<Candidate>[],
  pool: Scored<Candidate>[],
): Promise<Scored<Candidate>[]> {
  const chains = await repo.findPrequels(
    picks.map((s) => s.item.id),
    config.recs.franchiseMaxDepth,
  );
  const completed = new Set(
    await repo.findCompleted(userId, [...new Set(chains.map((c) => c.id))]),
  );
  return applyFranchiseRule(
    picks,
    Map.groupBy(chains, (c) => c.startId),
    completed,
    pool,
  );
}

/**
 * A Rewatch / Reread batch (05): a draw from the user's own completed titles seeded by `seed` (the batch id).
 * The last batches' picks go last, so a small pool tops up in a new order.
 */
export async function buildRewatchPicks(
  userId: string,
  kind: RecKind,
  options: { seed: number; now: Date; prefs: RecPreferences },
): Promise<RecPick[]> {
  const r = config.recs;
  const { prefs, now } = options;
  const section: RecSection =
    kind === "anime" ? "rewatch_anime" : "reread_manga";
  const [recent, pool] = await Promise.all([
    repo.findRecentlyShown(userId, section, r.freshnessBatches),
    repo.findRewatchPool({
      userId,
      kind,
      minScore: prefs.minScore,
      excludeGenreIds: prefs.excludeGenreIds,
      formats: prefs.formats.filter((f) => FORMATS[kind].includes(f)),
      includeNsfw: prefs.includeNsfw,
      recentDays: r.rewatch.recentlyFinishedDays,
      sideFormats: r.rewatch.sideFormats,
    }),
  ]);
  const picks = pickRewatch(
    pool.map((row) => ({ ...row, finishedAt: new Date(row.finishedAt) })),
    new Set(recent),
    options.seed,
    r.batchSize,
  );
  return picks.map((c, i) => ({
    mediaId: c.id,
    // Stored for ordering only: the draw has no score of its own.
    score: picks.length - i,
    reasons: rewatchReasons(c, now),
  }));
}

export type { Reason, RecSection };

export const SECTIONS: Record<
  RecKind,
  { new: RecSection; rewatch: RecSection }
> = {
  anime: { new: "new_anime", rewatch: "rewatch_anime" },
  manga: { new: "new_manga", rewatch: "reread_manga" },
};
const KIND_OF: Record<RecSection, RecKind> = {
  new_anime: "anime",
  rewatch_anime: "anime",
  new_manga: "manga",
  reread_manga: "manga",
};
const isNew = (section: RecSection) => section.startsWith("new_");

export type GenerateResult =
  | { ok: true; nextAvailableAt: Date }
  | { ok: false; error: "cooldown"; nextAvailableAt: Date | null }
  | { ok: false; error: "empty" };

class EmptyBatch extends Error {}

/**
 * Generate one section (05): claim the cooldown, create the batch (its id seeds the jitter), build
 * and store the picks, all in one transaction. An empty or failed generate rolls the claim back, so
 * the cooldown is only spent on a batch that exists.
 */
export async function generateSection(
  userId: string,
  section: RecSection,
  now = new Date(),
): Promise<GenerateResult> {
  const prefs = await getRecPreferences(userId);
  const kind = KIND_OF[section];
  try {
    return await repo.inRecTransaction(async (tx) => {
      const next = await claimCooldown(
        tx,
        userId,
        section,
        config.recs.cooldownHours,
      );
      if (!next)
        return {
          ok: false,
          error: "cooldown",
          nextAvailableAt: await repo.findNextAvailable(tx, userId, section),
        } as const;
      const batchId = await repo.insertBatch(tx, {
        userId,
        section,
        algoVersion: config.recs.algoVersion,
        prefsSnapshot: prefs,
      });
      const picks = isNew(section)
        ? await buildNewPicks(userId, kind, { seed: batchId, now, prefs })
        : await buildRewatchPicks(userId, kind, { seed: batchId, now, prefs });
      if (picks.length === 0) throw new EmptyBatch();
      await repo.insertItems(tx, batchId, picks);
      logger.info(
        { userId, section, batchId, picks: picks.length },
        "recs generated",
      );
      return { ok: true, nextAvailableAt: next } as const;
    });
  } catch (err) {
    if (err instanceof EmptyBatch) return { ok: false, error: "empty" };
    throw err;
  }
}

/** First visit (05): every section, each claiming its own cooldown. One at a time keeps the pool free. */
export async function generateAll(userId: string) {
  const results: GenerateResult[] = [];
  for (const section of Object.keys(KIND_OF) as RecSection[])
    results.push(await generateSection(userId, section));
  return results;
}

export interface RecCard extends Omit<RecCardRow, "reasons" | "genreIds"> {
  reasons: Reason[];
  /** At most two genre tags: the ones a "genres" reason named, else the title's first genres. */
  genres: string[];
}

export interface SectionView {
  section: RecSection;
  /** Null = never generated (ready). */
  nextAvailableAt: Date | null;
  /** Still cooling down at read time. */
  waiting: boolean;
  generatedAt: Date | null;
  items: RecCard[];
}

const genreNames = async () =>
  new Map(
    (await allGenres())
      .filter((g) => g.group === "genre")
      .map((g) => [g.id, g.name]),
  );

/** A stored pick as a card: its reasons, and up to N genre names (the matched ones first). */
function toCard(
  { genreIds, ...item }: RecCardRow,
  genreName: Map<number, string>,
): RecCard {
  const reasons = item.reasons as Reason[];
  const named = reasons.find((r) => r.kind === "genres");
  return {
    ...item,
    reasons,
    genres: (named
      ? named.names
      : genreIds.flatMap((id) => genreName.get(id) ?? [])
    ).slice(0, config.recs.reasons.genreNames),
  };
}

/** Both sections of one kind for /discover, in one read; user data, never shared-cached. */
export async function getDiscover(
  userId: string,
  kind: RecKind,
  now = new Date(),
): Promise<{
  new: SectionView;
  rewatch: SectionView;
  hasAnyBatch: boolean;
  /** Too few titles of this kind for personal picks (05, cold start). */
  cold: boolean;
}> {
  const { new: fresh, rewatch } = SECTIONS[kind];
  const min = config.recs.coldStartMinEntries;
  const [rows, genreName, anyBatch, entries] = await Promise.all([
    repo.findSections(userId, [fresh, rewatch]),
    genreNames(),
    repo.hasAnyBatch(userId),
    repo.countEntries(userId, kind, min),
  ]);
  const view = (section: RecSection): SectionView => {
    const row = rows.find((r) => r.section === section);
    const next = row?.nextAvailableAt ? new Date(row.nextAvailableAt) : null;
    return {
      section,
      nextAvailableAt: next,
      waiting: next !== null && next > now,
      generatedAt: row?.createdAt ? new Date(row.createdAt) : null,
      items: (row?.items ?? []).map((item) => toCard(item, genreName)),
    };
  };
  return {
    new: view(fresh),
    rewatch: view(rewatch),
    hasAnyBatch: anyBatch,
    cold: entries < min,
  };
}

/**
 * /home's top pick (DESIGN.md "Home"): rank #1 of the newest New batch of either kind, when it can carry the
 * hero (a cover and a synopsis, as on /discover). The same indexed read as /discover.
 */
export async function getTopPick(
  userId: string,
): Promise<{ kind: RecKind; item: RecCard } | null> {
  const [rows, genreName] = await Promise.all([
    repo.findSections(userId, [SECTIONS.anime.new, SECTIONS.manga.new]),
    genreNames(),
  ]);
  const created = (r: (typeof rows)[number]) =>
    r.createdAt ? new Date(r.createdAt).getTime() : 0;
  const [newest] = rows
    .filter((r) => r.createdAt)
    .sort((a, b) => created(b) - created(a));
  const top = newest?.items[0];
  if (!newest || !top?.coverUrl || !top.synopsis) return null;
  return { kind: KIND_OF[newest.section], item: toCard(top, genreName) };
}

/** "Not interested" (05): never again in a New section. Idempotent; Undo deletes it. */
export async function markNotInterested(userId: string, mediaId: number) {
  await repo.insertFeedback(userId, mediaId);
}

export async function undoNotInterested(userId: string, mediaId: number) {
  await repo.deleteFeedback(userId, mediaId);
}

/**
 * The nav dot (05): a section the user generated before can be generated again. First visits have their own
 * prompt. Per-request cache: the header, the tab bar and the desktop sidebar all ask.
 */
export const recsReady = cache((userId: string) =>
  repo.hasReadySection(userId),
);
