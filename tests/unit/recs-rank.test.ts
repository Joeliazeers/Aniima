import { describe, expect, it } from "vitest";
import { config } from "@/config";
import {
  applyFranchiseRule,
  diversify,
  heroFirst,
  jitter,
  newPickReasons,
  pickRewatch,
  rewatchReasons,
  scoreCandidates,
  surpriseReasons,
  type RewatchCandidate,
  type Candidate,
  type Scored,
} from "@/server/recs/rank";
import { buildTaste, entryWeights, type TasteEntry } from "@/server/recs/taste";

const NOW = new Date("2026-10-15T00:00:00Z");
const MONTHS_18 = new Date("2025-04-15T00:00:00Z");

const entry = (over: Partial<TasteEntry>): TasteEntry => ({
  mediaId: 1,
  title: "T",
  status: "completed",
  score: null,
  updatedAt: NOW,
  genreIds: [],
  tags: [],
  creators: [],
  ...over,
});

const candidate = (over: Partial<Candidate>): Candidate => ({
  id: 1,
  title: "C",
  genreIds: [],
  scoreBayes: 7,
  scoreDisplay: 7.5,
  popularity: 100,
  planned: false,
  heroReady: true,
  tags: new Map(),
  creators: [],
  ...over,
});

const scored = (id: number, score: number, genres: number[] = []) => ({
  item: { id },
  score,
  genres: new Map(genres.map((g) => [g, 1 / Math.sqrt(genres.length)])),
  tags: new Map(),
});

describe("taste profile (05 step 1)", () => {
  it("z-scores scored entries (clamped), uses status weights otherwise, and halves every 18 months", () => {
    const w = entryWeights(
      [
        entry({ score: 10 }),
        entry({ score: 2 }),
        entry({ status: "dropped" }),
        entry({ status: "planning", updatedAt: MONTHS_18 }),
      ],
      NOW,
    );
    // mean 6, std 4 -> ±1
    expect(w[0]).toBeCloseTo(1);
    expect(w[1]).toBeCloseTo(-1);
    expect(w[2]).toBe(config.recs.taste.unscoredWeights.dropped);
    expect(w[3]).toBeCloseTo(config.recs.taste.unscoredWeights.planning / 2, 2);
  });

  it("is cold below the entry minimum and keeps favorites best first", () => {
    const few = buildTaste([entry({ score: 9, genreIds: [1] })], NOW);
    expect(few.cold).toBe(true);
    const many = buildTaste(
      [7, 8, 10, 9, 3].map((score, i) =>
        entry({ mediaId: i, title: `S${String(score)}`, score, genreIds: [1] }),
      ),
      NOW,
    );
    expect(many.cold).toBe(false);
    expect(many.favorites.map((f) => f.title)).toEqual(["S10", "S9", "S8"]);
    const norm = Math.hypot(...many.genres.values());
    expect(norm).toBeCloseTo(1);
  });
});

describe("scoring and selection (05 steps 3–4)", () => {
  // Unscored completed titles weigh +0.6 each, so the taste leans to genre 1 and tag 10.
  const taste = buildTaste(
    Array.from({ length: 6 }, (_, i) =>
      entry({ mediaId: i, genreIds: [1], tags: [[10, 90]] }),
    ),
    NOW,
  );

  it("ranks what matches the taste above an equal-quality stranger, and boosts plan-list titles", () => {
    const [first] = scoreCandidates(
      [
        candidate({ id: 1, genreIds: [2] }),
        candidate({ id: 2, genreIds: [1], tags: new Map([[10, 80]]) }),
      ],
      taste,
      1,
    );
    expect(first?.item.id).toBe(2);
    const planned = scoreCandidates(
      [candidate({ id: 3, planned: true }), candidate({ id: 3 })],
      { ...taste, cold: true },
      1,
    );
    expect(planned[0]!.score - planned[1]!.score).toBeCloseTo(
      config.recs.planningBoost,
    );
  });

  it("jitter is a stable function of (seed, id) in [0, 1)", () => {
    expect(jitter(42, 7)).toBe(jitter(42, 7));
    expect(jitter(42, 7)).not.toBe(jitter(43, 7));
    for (let id = 0; id < 200; id++) {
      const j = jitter(5, id);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThan(1);
    }
  });

  it("franchise rule: replaces with the earliest open prequel in the pool, drops when it isn't, keeps when all are done", () => {
    // 3 = season 3 (prequels 2, 1); 1 is completed, 2 is not and is in the pool.
    const pool = [
      scored(3, 0.9),
      scored(5, 0.8),
      scored(2, 0.4),
      scored(6, 0.3),
    ];
    const prequels = new Map([
      [
        3,
        [
          { id: 2, depth: 1 },
          { id: 1, depth: 2 },
        ],
      ],
      [5, [{ id: 4, depth: 1 }]], // 4 open and not in the pool
      [6, [{ id: 1, depth: 1 }]], // all done
    ]);
    const out = applyFranchiseRule(pool, prequels, new Set([1]));
    expect(out.map((s) => s.item.id)).toEqual([2, 6]);
    expect(out[0]?.score).toBe(0.9); // season 1 takes season 3's slot score
  });

  it("MMR prefers a different genre over a near-duplicate of the first pick", () => {
    const ranked = [
      scored(1, 0.9, [1]),
      scored(2, 0.88, [1]),
      scored(3, 0.8, [2]),
    ];
    expect(diversify(ranked, 2).map((s) => s.item.id)).toEqual([1, 3]);
  });

  it("the hero is the best pick with a cover and a synopsis", () => {
    const picks = [
      { ...scored(1, 0.9), item: candidate({ id: 1, heroReady: false }) },
      { ...scored(2, 0.8), item: candidate({ id: 2 }) },
    ] as Scored<Candidate>[];
    expect(heroFirst(picks).map((p) => p.item.id)).toEqual([2, 1]);
  });
});

describe("reasons (05 step 5)", () => {
  const genreName = new Map([
    [1, "Drama"],
    [2, "Psychological"],
  ]);
  const taste = buildTaste(
    [
      entry({
        title: "Frieren",
        score: 10,
        genreIds: [1],
        tags: [
          [1, 90],
          [2, 90],
          [3, 90],
        ],
        creators: [7],
      }),
      entry({
        title: "Mushishi",
        score: 9,
        genreIds: [1],
        tags: [
          [1, 90],
          [2, 90],
          [3, 90],
          [4, 90],
        ],
        creators: [7],
      }),
      ...Array.from({ length: 4 }, () => entry({ score: 5 })),
    ],
    NOW,
  );

  it("names the favorite sharing the most tags, then the studio of several favorites", () => {
    const reasons = newPickReasons(
      candidate({
        tags: new Map([
          [1, 80],
          [2, 80],
          [3, 80],
          [4, 80],
        ]),
        creators: [{ id: 7, name: "MAPPA" }],
        genreIds: [1],
      }),
      taste,
      { includeGenreIds: [], genreName },
    );
    expect(reasons).toEqual([
      { kind: "rated", title: "Mushishi", score: 9 },
      { kind: "creator", name: "MAPPA", count: 2 },
    ]);
  });

  it("a surprise names itself and its score, plus the picked genres it matches", () => {
    const c = candidate({ genreIds: [1, 2], scoreDisplay: 8.4 });
    expect(surpriseReasons(c, { includeGenreIds: [], genreName })).toEqual([
      { kind: "surprise", score: 8.4 },
    ]);
    expect(surpriseReasons(c, { includeGenreIds: [2], genreName })).toEqual([
      { kind: "surprise", score: 8.4 },
      { kind: "genres", names: ["Psychological"], source: "picked" },
    ]);
  });

  it("cites the user's picked genres, and falls back to the score in cold start", () => {
    expect(
      newPickReasons(candidate({ genreIds: [2, 1] }), taste, {
        includeGenreIds: [1, 2],
        genreName,
      }),
    ).toEqual([
      { kind: "genres", names: ["Psychological", "Drama"], source: "picked" },
    ]);
    expect(
      newPickReasons(
        candidate({
          tags: new Map([
            [1, 80],
            [2, 80],
            [3, 80],
          ]),
        }),
        { ...taste, cold: true },
        { includeGenreIds: [], genreName },
      ),
    ).toEqual([{ kind: "score", score: 7.5 }]);
  });
});

describe("Rewatch / Reread (05)", () => {
  const item = (over: Partial<RewatchCandidate>): RewatchCandidate => ({
    id: 1,
    score: 8,
    scoreDisplay: 7,
    finishedAt: new Date("2023-10-15T00:00:00Z"),
    sequelTitle: null,
    ...over,
  });

  it("orders by the seed alone: unseen titles first, then shown ones; stable per seed", () => {
    const pool = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => item({ id }));
    const ids = (seed: number, shown: number[]) =>
      pickRewatch(pool, new Set(shown), seed, 4).map((c) => c.id);
    expect(ids(1, [])).toEqual(ids(1, []));
    expect(ids(1, [])).not.toEqual(ids(2, []));
    const fresh = ids(1, [1, 2, 3, 4, 5]);
    expect(fresh.slice(0, 3).sort()).toEqual([6, 7, 8]);
    expect(fresh).toHaveLength(4);
  });

  it("tops up from shown titles in a new order when too few are unseen", () => {
    const pool = [1, 2, 3].map((id) => item({ id }));
    expect(
      pickRewatch(pool, new Set([1, 2, 3]), 5, 10)
        .map((c) => c.id)
        .sort(),
    ).toEqual([1, 2, 3]);
  });

  it("reasons: the coming sequel, a high own score, then the time since (always one)", () => {
    expect(rewatchReasons(item({ sequelTitle: "S2", score: 9 }), NOW)).toEqual([
      { kind: "sequel", title: "S2" },
      { kind: "own", score: 9 },
    ]);
    expect(rewatchReasons(item({ score: 5 }), NOW)).toEqual([
      { kind: "since", months: 36 },
    ]);
    expect(
      rewatchReasons(
        item({ score: null, finishedAt: new Date("2026-06-15T00:00:00Z") }),
        NOW,
      ),
    ).toEqual([{ kind: "since", months: 4 }]);
  });
});
