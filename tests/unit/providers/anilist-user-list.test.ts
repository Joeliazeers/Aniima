import { beforeEach, describe, expect, it, vi } from "vitest";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/server/providers/anilist/client", () => ({ anilistQuery: query }));

const { fetchAnilistUserList } =
  await import("@/server/providers/anilist/user-list");

const entry = (id: number, over: object = {}) => ({
  status: "CURRENT",
  score: 8,
  progress: 3,
  progressVolumes: null,
  repeat: 0,
  notes: " good ",
  updatedAt: 1_767_225_600,
  startedAt: { year: 2025, month: 3, day: 9 },
  completedAt: { year: 2025, month: null, day: null },
  media: { id, title: { romaji: `Title ${String(id)}` } },
  ...over,
});
const reply = (lists: object[][], hasNextChunk = false) => ({
  data: {
    MediaListCollection: {
      hasNextChunk,
      lists: lists.map((entries) => ({ entries })),
    },
  },
});

beforeEach(() => {
  query.mockReset();
});

describe("fetchAnilistUserList", () => {
  it("normalizes an entry: score 0-10, whole dates only, unix time to ISO", async () => {
    query.mockResolvedValueOnce(
      reply([
        [entry(1), entry(2, { score: 0, status: "REPEATING", repeat: 2 })],
      ]),
    );
    const [a, b] = await fetchAnilistUserList("anime", "someone");
    expect(a).toEqual({
      kind: "anime",
      anilistId: 1,
      title: "Title 1",
      status: "CURRENT",
      score: 8,
      progress: 3,
      progressVolumes: 0,
      isRepeating: false,
      repeatCount: 0,
      startedAt: "2025-03-09",
      finishedAt: null,
      notes: "good",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(b).toMatchObject({ score: null, isRepeating: true, repeatCount: 2 });
  });

  it("keeps the first of a title that is also in a custom list, and follows every chunk", async () => {
    query
      .mockResolvedValueOnce(
        reply([[entry(1)], [entry(1, { progress: 9 })]], true),
      )
      .mockResolvedValueOnce(reply([[entry(2)]]));
    const entries = await fetchAnilistUserList("manga", "someone");
    expect(entries.map((e) => [e.anilistId, e.progress])).toEqual([
      [1, 3],
      [2, 3],
    ]);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1]?.[0]).toMatchObject({
      variables: { userName: "someone", type: "MANGA", chunk: 2 },
    });
  });

  it("rejects a payload that isn't a list", async () => {
    query.mockResolvedValueOnce({ data: { MediaListCollection: null } });
    await expect(fetchAnilistUserList("anime", "someone")).rejects.toThrow();
  });
});
