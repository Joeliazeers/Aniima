import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every admin action calls requireAdmin() (CLAUDE.md, 04 §4.2). The scan covers actions added later;
// the call-order test pins the pattern: parse, then the guard, then one service call.

const ADMIN_DIR = "src/app/(app)/admin";

function actionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? actionFiles(join(dir, entry.name))
      : entry.name === "actions.ts"
        ? [join(dir, entry.name)]
        : [],
  );
}

describe("admin actions guard", () => {
  const files = actionFiles(ADMIN_DIR);

  it("finds the admin action files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)("%s: every exported action awaits requireAdmin()", (file) => {
    const source = readFileSync(file, "utf8");
    // Only `export async function` declarations, so each body can be checked on its own.
    expect(source).not.toMatch(/export\s+(const|let|default)\s/);
    const bodies = source.split(/export async function /).slice(1);
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies)
      expect(body, body.slice(0, 40)).toContain("await requireAdmin()");
  });
});

const calls: string[] = [];
vi.mock("next/cache", () => ({
  refresh: vi.fn(),
  updateTag: vi.fn((tag: string) => {
    calls.push(`updateTag ${tag}`);
  }),
}));
vi.mock("@/server/auth/guards", () => ({
  requireAdmin: vi.fn(() => {
    calls.push("requireAdmin");
    return Promise.resolve({ id: "admin1" });
  }),
}));
vi.mock("@/server/admin/service", () => ({
  retryFailedJob: vi.fn((...args: unknown[]) => {
    calls.push(`retryFailedJob ${JSON.stringify(args)}`);
    return Promise.resolve({ ok: true });
  }),
}));

vi.mock("@/server/admin/quick-add", () => ({
  startQuickAdd: vi.fn((...args: unknown[]) => {
    calls.push(`startQuickAdd ${JSON.stringify(args)}`);
    return Promise.resolve({ ok: true });
  }),
  saveQuickAdd: vi.fn((...args: unknown[]) => {
    calls.push(`saveQuickAdd ${JSON.stringify(args)}`);
    return Promise.resolve({ ok: true, mediaId: 42 });
  }),
}));

vi.mock("@/server/admin/media/service", () => ({
  createMedia: vi.fn(),
  deleteMedia: vi.fn(),
  updateMedia: vi.fn((...args: unknown[]) => {
    calls.push(`updateMedia ${JSON.stringify(args.slice(0, 2))}`);
    return Promise.resolve({ ok: true, id: 5 });
  }),
}));
const userOp = (name: string) =>
  vi.fn((...args: unknown[]) => {
    calls.push(`${name} ${JSON.stringify(args)}`);
    return Promise.resolve({ ok: true });
  });
vi.mock("@/server/admin/users/service", () => ({
  disableUser: userOp("disableUser"),
  enableUser: userOp("enableUser"),
  resetPassword: userOp("resetPassword"),
  resetCooldown: userOp("resetCooldown"),
}));

const { fetchQuickAdd, retryJob, saveMedia, saveQuickAdd, userAction } =
  await import("@/app/(app)/admin/actions");

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
};

beforeEach(() => {
  calls.length = 0;
});

describe("retryJob", () => {
  it("guards, then retries with the session's id", async () => {
    const form = new FormData();
    form.set("id", "0199a5d2-6f3c-7cc2-9a52-5b1a2c3d4e5f");
    await retryJob(form);
    expect(calls).toEqual([
      "requireAdmin",
      'retryFailedJob ["admin1","0199a5d2-6f3c-7cc2-9a52-5b1a2c3d4e5f"]',
    ]);
  });

  it("drops a malformed id before the guard", async () => {
    const form = new FormData();
    form.set("id", "1; DROP TABLE");
    await retryJob(form);
    expect(calls).toEqual([]);
  });
});

describe("quick add actions", () => {
  it("fetch: a URL decides provider and kind over the controls, then guard, then one service call", async () => {
    await fetchQuickAdd(
      undefined,
      formOf({
        ref: "https://myanimelist.net/manga/2/Berserk",
        provider: "anilist",
        kind: "anime",
      }),
    );
    expect(calls).toEqual([
      "requireAdmin",
      'startQuickAdd ["admin1",{"provider":"mal","kind":"manga","id":2}]',
    ]);
  });

  it("fetch: unreadable input never reaches the guard", async () => {
    const state = await fetchQuickAdd(
      undefined,
      formOf({
        ref: "https://kitsu.io/anime/1",
        provider: "anilist",
        kind: "anime",
      }),
    );
    expect(state).toEqual({ result: { ok: false, error: "unreadable" } });
    expect(calls).toEqual([]);
  });

  it("save: guard, service, then expire the catalog and the title's caches", async () => {
    await saveQuickAdd(undefined, formOf({ jobId: "7" }));
    expect(calls).toEqual([
      "requireAdmin",
      'saveQuickAdd ["admin1",7]',
      "updateTag catalog",
      "updateTag media:42",
    ]);
  });
});

describe("media and user actions", () => {
  it("saveMedia: field errors before the guard; an edit guards, saves once, expires the caches", async () => {
    const bad = await saveMedia(
      undefined,
      formOf({ id: "5", kind: "anime", titleRomaji: " ", episodes: "x" }),
    );
    expect(bad?.fieldErrors).toMatchObject({
      titleRomaji: expect.any(String) as string,
      episodes: expect.any(String) as string,
    });
    expect(calls).toEqual([]);

    await saveMedia(
      undefined,
      formOf({ id: "5", kind: "anime", titleRomaji: "Ok", synonyms: "" }),
    );
    expect(calls).toEqual([
      "requireAdmin",
      'updateMedia ["admin1",5]',
      "updateTag catalog",
      "updateTag media:5",
    ]);
  });

  it("userAction: guard, then exactly the chosen operation with the session's id", async () => {
    await userAction(undefined, formOf({ userId: "u9", op: "reset_password" }));
    expect(calls).toEqual(["requireAdmin", 'resetPassword ["admin1","u9"]']);
    calls.length = 0;
    await userAction(undefined, formOf({ userId: "u9", op: "make_admin" }));
    expect(calls).toEqual([]);
  });
});
