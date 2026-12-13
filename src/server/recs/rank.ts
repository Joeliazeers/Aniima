import { config } from "@/config";
import {
  cosine,
  monthsBetween,
  normalize,
  type Favorite,
  type Taste,
  type Vec,
} from "./taste";

// Steps 3–5 of docs/plan/05: score, franchise rule, MMR, hero, reasons. Pure, so it is unit-tested.

export interface Candidate {
  id: number;
  title: string;
  genreIds: number[];
  scoreBayes: number;
  /** The shown score (MAL mean, else AniList / 10). */
  scoreDisplay: number;
  popularity: number;
  /** On the user's plan list (or paused): allowed, and boosted (05). */
  planned: boolean;
  /** Has a cover and a synopsis, so it can be the hero. */
  heroReady: boolean;
  /** tag id -> rank */
  tags: Vec;
  creators: { id: number; name: string }[];
}

/** Stored in rec_item.reasons; the UI words them (DESIGN.md: the named part in ink). */
export type Reason =
  | { kind: "rated"; title: string; score: number }
  | { kind: "creator"; name: string; count: number }
  | { kind: "genres"; names: string[]; source: "picked" | "taste" }
  | { kind: "plan" }
  | { kind: "score"; score: number }
  | { kind: "surprise"; score: number }
  | { kind: "sequel"; title: string }
  | { kind: "own"; score: number }
  | { kind: "since"; months: number };

export interface Scored<T> {
  item: T;
  score: number;
  /** Unit genre and tag vectors, for MMR similarity. */
  genres: Vec;
  tags: Vec;
}

/** Deterministic noise in [0, 1) from (seed, id): murmur3's finalizer, so a batch id gives a stable order. */
export function jitter(seed: number, id: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ id;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
}

const binary = (ids: number[]): Vec => new Map(ids.map((id) => [id, 1]));

/** Min-max to [0, 1] over the pool; a flat pool scores 0. */
function minMax(values: number[]): (x: number) => number {
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  return (x) => (range === 0 ? 0 : (x - min) / range);
}

/** Taste relevance (05 step 3), shared by both scorers. */
function relevance(
  taste: Taste,
  genres: Vec,
  tags: Vec,
  creators: { id: number }[],
): number {
  const w = config.recs.weights.relevance;
  return (
    w.genre * cosine(taste.genres, genres) +
    w.tag * cosine(taste.tags, tags) +
    w.org * cosine(taste.creators, binary(creators.map((x) => x.id)))
  );
}

/** Step 3: relevance + quality + popularity + jitter (+ planning boost), best first. */
export function scoreCandidates(
  candidates: Candidate[],
  taste: Taste,
  seed: number,
): Scored<Candidate>[] {
  const w = config.recs.weights;
  const quality = minMax(candidates.map((c) => c.scoreBayes));
  const pop = minMax(candidates.map((c) => Math.log1p(c.popularity)));
  return candidates
    .map((c) => {
      const genres = binary(c.genreIds);
      const score =
        w.final.relevance *
          (taste.cold ? 0 : relevance(taste, genres, c.tags, c.creators)) +
        w.final.quality * quality(c.scoreBayes) +
        w.final.popularity * pop(Math.log1p(c.popularity)) +
        w.final.jitter * jitter(seed, c.id) +
        (c.planned ? config.recs.planningBoost : 0);
      return {
        item: c,
        score,
        genres: normalize(genres),
        tags: normalize(c.tags),
      };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * The franchise rule (05): a pick with a prequel the user hasn't completed becomes the earliest such
 * prequel when that one is in the pool, else it is dropped. `prequels` lists each id's prequel chain.
 */
export function applyFranchiseRule<T extends { id: number }>(
  ranked: Scored<T>[],
  prequels: Map<number, { id: number; depth: number }[]>,
  completed: Set<number>,
  /** Where a replacement may come from: the whole scored pool. */
  pool: Scored<T>[] = ranked,
): Scored<T>[] {
  const byId = new Map(pool.map((s) => [s.item.id, s]));
  const seen = new Set<number>();
  const out: Scored<T>[] = [];
  for (const s of ranked) {
    const open = (prequels.get(s.item.id) ?? []).filter(
      (p) => !completed.has(p.id),
    );
    const earliest = open.reduce<{ id: number; depth: number } | undefined>(
      (a, p) => (a && a.depth >= p.depth ? a : p),
      undefined,
    );
    const pick = earliest ? byId.get(earliest.id) : s;
    if (!pick || seen.has(pick.item.id)) continue;
    seen.add(pick.item.id);
    // The franchise earned the slot, so the replacement keeps the sequel's score if it is higher.
    out.push(
      pick === s ? s : { ...pick, score: Math.max(pick.score, s.score) },
    );
  }
  return out;
}

const unitDot = (a: Vec, b: Vec) => {
  let dot = 0;
  for (const [k, x] of a) dot += x * (b.get(k) ?? 0);
  return dot;
};
const similarity = <T>(a: Scored<T>, b: Scored<T>) =>
  (unitDot(a.genres, b.genres) + unitDot(a.tags, b.tags)) / 2;

/** Step 4: Maximal Marginal Relevance, so ten picks aren't ten of one kind. */
export function diversify<T>(ranked: Scored<T>[], n: number): Scored<T>[] {
  const lambda = config.recs.mmrLambda;
  const rest = [...ranked];
  const chosen: Scored<T>[] = [];
  while (chosen.length < n && rest.length > 0) {
    let best = 0;
    let bestValue = -Infinity;
    rest.forEach((s, i) => {
      const redundancy = Math.max(0, ...chosen.map((c) => similarity(s, c)));
      const value = lambda * s.score - (1 - lambda) * redundancy;
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    });
    chosen.push(...rest.splice(best, 1));
  }
  return chosen;
}

/** Rank #1 is the hero: the best pick that has a cover and a synopsis moves to the front (05). */
export function heroFirst(picks: Scored<Candidate>[]): Scored<Candidate>[] {
  const i = picks.findIndex((p) => p.item.heroReady);
  if (i <= 0) return picks;
  return [picks[i] as Scored<Candidate>, ...picks.filter((_, j) => j !== i)];
}

/** Step 5: up to two honest reasons, strongest first; every pick gets at least one. */
export function newPickReasons(
  c: Candidate,
  taste: Taste,
  context: { includeGenreIds: number[]; genreName: Map<number, string> },
): Reason[] {
  const r = config.recs.reasons;
  const reasons: Reason[] = [];
  // Cold start ranks without the taste profile, so only reasons it didn't use are honest.
  const favorites = taste.cold ? [] : taste.favorites;
  const shared = (f: Favorite) =>
    [...c.tags.keys()].filter((t) => f.tags.has(t)).length;
  // The favorite sharing the most tags; favorites are best-scored first, so ties keep the higher score.
  const rated = favorites.reduce<{ f: Favorite; n: number } | undefined>(
    (best, f) => {
      const n = shared(f);
      return n >= r.minSharedTags && n > (best?.n ?? 0) ? { f, n } : best;
    },
    undefined,
  );
  if (rated)
    reasons.push({ kind: "rated", title: rated.f.title, score: rated.f.score });
  const creator = c.creators
    .map((x) => ({
      name: x.name,
      count: favorites.filter((f) => f.creators.has(x.id)).length,
    }))
    .sort((a, b) => b.count - a.count)[0];
  if (creator && creator.count >= r.minCreatorFavorites)
    reasons.push({ kind: "creator", ...creator });
  // Explicit picks first; otherwise the item's genres the taste leans toward.
  const matched = context.includeGenreIds.length
    ? c.genreIds.filter((g) => context.includeGenreIds.includes(g))
    : taste.cold
      ? []
      : c.genreIds
          .filter((g) => (taste.genres.get(g) ?? 0) > 0)
          .sort(
            (a, b) => (taste.genres.get(b) ?? 0) - (taste.genres.get(a) ?? 0),
          );
  const names = matched
    .slice(0, r.genreNames)
    .flatMap((g) => context.genreName.get(g) ?? []);
  if (names.length)
    reasons.push({
      kind: "genres",
      names,
      source: context.includeGenreIds.length ? "picked" : "taste",
    });
  if (c.planned) reasons.push({ kind: "plan" });
  if (reasons.length === 0)
    reasons.push({ kind: "score", score: c.scoreDisplay });
  return reasons.slice(0, r.max);
}

/** A surprise pick (05): it says so, with its score, plus the picked genres it matches. */
export function surpriseReasons(
  c: Candidate,
  context: { includeGenreIds: number[]; genreName: Map<number, string> },
): Reason[] {
  const names = c.genreIds
    .filter((g) => context.includeGenreIds.includes(g))
    .slice(0, config.recs.reasons.genreNames)
    .flatMap((g) => context.genreName.get(g) ?? []);
  const reasons: Reason[] = [{ kind: "surprise", score: c.scoreDisplay }];
  if (names.length) reasons.push({ kind: "genres", names, source: "picked" });
  return reasons.slice(0, config.recs.reasons.max);
}

export interface RewatchCandidate {
  id: number;
  /** The user's own score, else null. */
  score: number | null;
  scoreDisplay: number | null;
  finishedAt: Date;
  /** A related title of this kind that is releasing or upcoming. */
  sequelTitle: string | null;
}

/**
 * Rewatch / Reread (05): a draw seeded by the batch id. Titles the last batches showed go after the
 * others, so a small pool tops up in a new order instead of repeating the same list.
 */
export function pickRewatch(
  pool: RewatchCandidate[],
  shown: Set<number>,
  seed: number,
  n: number,
): RewatchCandidate[] {
  const rank = (c: RewatchCandidate) =>
    (shown.has(c.id) ? 1 : 0) + jitter(seed, c.id);
  return [...pool].sort((a, b) => rank(a) - rank(b)).slice(0, n);
}

/** A coming sequel, the user's own high score, the time since; at least one always applies. */
export function rewatchReasons(c: RewatchCandidate, now: Date): Reason[] {
  const r = config.recs;
  const reasons: Reason[] = [];
  if (c.sequelTitle) reasons.push({ kind: "sequel", title: c.sequelTitle });
  if (c.score !== null && c.score >= r.reasons.favoriteScore)
    reasons.push({ kind: "own", score: c.score });
  const months = Math.floor(monthsBetween(c.finishedAt, now));
  if (months >= r.rewatch.sinceReasonMonths || reasons.length === 0)
    reasons.push({ kind: "since", months });
  return reasons.slice(0, r.reasons.max);
}
