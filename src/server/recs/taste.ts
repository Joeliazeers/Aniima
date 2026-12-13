import { config } from "@/config";
import type { ListStatus } from "@/server/list/rules";

// Step 1 of docs/plan/05: the taste profile, per user and kind. Pure, so it is unit-tested.

export type Vec = Map<number, number>;

export interface TasteEntry {
  mediaId: number;
  title: string;
  status: ListStatus;
  score: number | null;
  updatedAt: Date;
  genreIds: number[];
  /** [tag id, rank 0–100] */
  tags: [number, number][];
  /** Studios (anime) or authors (manga). */
  creators: number[];
}

export interface Favorite {
  title: string;
  score: number;
  tags: Set<number>;
  creators: Set<number>;
}

export interface Taste {
  genres: Vec;
  tags: Vec;
  creators: Vec;
  /** Fewer than `coldStartMinEntries` entries: no personalization (05, cold start). */
  cold: boolean;
  /** Scored >= `reasons.favoriteScore`, best first: the names reasons may cite. */
  favorites: Favorite[];
}

const DAYS_PER_MONTH = 30.44;
const MS_PER_MONTH = DAYS_PER_MONTH * 24 * 60 * 60 * 1000;
const TAG_RANK_MAX = 100;

const clamp = (n: number, limit: number) =>
  Math.max(-limit, Math.min(limit, n));

export function monthsBetween(from: Date, to: Date) {
  return Math.max(0, (to.getTime() - from.getTime()) / MS_PER_MONTH);
}

/** The entry's weight: z-scored score, or a fixed weight by status, times recency decay. */
export function entryWeights(entries: TasteEntry[], now: Date): number[] {
  const t = config.recs.taste;
  const scores = entries.flatMap((e) => (e.score === null ? [] : [e.score]));
  const mean = scores.reduce((a, b) => a + b, 0) / (scores.length || 1);
  const std = Math.sqrt(
    scores.reduce((a, s) => a + (s - mean) ** 2, 0) / (scores.length || 1),
  );
  return entries.map((e) => {
    const base =
      e.score === null
        ? t.unscoredWeights[e.status]
        : clamp((e.score - mean) / Math.max(std, 1), t.scoreWeightClamp);
    return (
      base * 0.5 ** (monthsBetween(e.updatedAt, now) / t.recencyHalfLifeMonths)
    );
  });
}

export function normalize(v: Vec): Vec {
  const norm = Math.sqrt([...v.values()].reduce((a, x) => a + x * x, 0));
  if (norm === 0) return v;
  return new Map([...v].map(([k, x]) => [k, x / norm]));
}

const add = (v: Vec, key: number, x: number) => {
  v.set(key, (v.get(key) ?? 0) + x);
};

export function buildTaste(entries: TasteEntry[], now: Date): Taste {
  const genres: Vec = new Map();
  const tags: Vec = new Map();
  const creators: Vec = new Map();
  const weights = entryWeights(entries, now);
  entries.forEach((e, i) => {
    const w = weights[i] ?? 0;
    for (const g of e.genreIds) add(genres, g, w);
    for (const [tag, rank] of e.tags) add(tags, tag, (w * rank) / TAG_RANK_MAX);
    for (const c of e.creators) add(creators, c, w);
  });
  const { favoriteScore } = config.recs.reasons;
  const favorites = entries
    .filter(
      (e): e is TasteEntry & { score: number } =>
        e.score !== null && e.score >= favoriteScore,
    )
    .sort((a, b) => b.score - a.score)
    .map((e) => ({
      title: e.title,
      score: e.score,
      tags: new Set(e.tags.map(([tag]) => tag)),
      creators: new Set(e.creators),
    }));
  return {
    genres: normalize(genres),
    tags: normalize(tags),
    creators: normalize(creators),
    cold: entries.length < config.recs.coldStartMinEntries,
    favorites,
  };
}

/** Cosine between a unit taste vector and an item's (unnormalized) feature vector. */
export function cosine(taste: Vec, item: Vec): number {
  let dot = 0;
  let norm = 0;
  for (const [k, x] of item) {
    dot += (taste.get(k) ?? 0) * x;
    norm += x * x;
  }
  return norm === 0 ? 0 : dot / Math.sqrt(norm);
}
