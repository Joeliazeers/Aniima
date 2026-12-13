import { beforeEach, describe, expect, it, vi } from "vitest";

// The trust boundary: input is parsed before the guard, the guard before the service.
const calls: string[] = [];
vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  updateTag: vi.fn((tag: string) => {
    calls.push(`updateTag ${tag}`);
  }),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
vi.mock("@/server/auth/guards", () => ({
  requireUser: vi.fn(() => {
    calls.push("requireUser");
    return Promise.resolve({ id: "u1" });
  }),
}));
vi.mock("@/server/list/service", async (original) => ({
  ...(await original<typeof import("@/server/list/service")>()),
  changeEntry: vi.fn((...args: unknown[]) => {
    calls.push(`changeEntry ${JSON.stringify(args)}`);
    return Promise.resolve({ ok: true });
  }),
  restoreEntry: vi.fn(() => Promise.resolve({ ok: true })),
  removeEntry: vi.fn((...args: unknown[]) => {
    calls.push(`removeEntry ${JSON.stringify(args)}`);
    return Promise.resolve(null);
  }),
}));

const { changeListEntry, removeListEntry, restoreListEntry } =
  await import("@/app/(app)/list/actions");

beforeEach(() => {
  calls.length = 0;
});

describe("list actions", () => {
  it("parses, then requires a user, then calls the service once with the session's id", async () => {
    await changeListEntry({
      mediaId: 5,
      change: { type: "progress", progress: 3 },
    });
    expect(calls).toEqual([
      "requireUser",
      'changeEntry ["u1",5,{"type":"progress","progress":3}]',
      "updateTag profile:u1",
    ]);
  });

  it.each([
    { mediaId: 0, change: { type: "progress", progress: 1 } },
    { mediaId: 5, change: { type: "progress", progress: -1 } },
    { mediaId: 5, change: { type: "progress", progress: 1.5 } },
    { mediaId: 5, change: { type: "status", status: "watching" } },
    {
      mediaId: 5,
      change: {
        type: "edit",
        status: "current",
        progress: 1,
        progressVolumes: 0,
        totalOverride: null,
        score: 11,
        startedAt: null,
        finishedAt: null,
        notes: null,
      },
    },
    { mediaId: 5, change: { type: "sql", userId: "u2" } },
  ])("rejects %j before touching the session", async (input) => {
    await expect(changeListEntry(input)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("rejects a malformed undo snapshot", async () => {
    await expect(
      restoreListEntry({ mediaId: 5, snapshot: { status: "completed" } }),
    ).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("remove takes only a media id; the user comes from the session", async () => {
    await removeListEntry({ mediaId: 7, userId: "u2" });
    expect(calls).toEqual([
      "requireUser",
      'removeEntry ["u1",7]',
      "updateTag profile:u1",
    ]);
  });
});
