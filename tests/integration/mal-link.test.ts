import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { ProviderHttpError } from "@/server/providers/fetch";

// Provider calls are mocked: tests never reach MAL (docs/plan/09, Phase 4).
const oauth = vi.hoisted(() => ({
  exchangeCode: vi.fn(),
  refreshTokens: vi.fn(),
  fetchMalMe: vi.fn(),
  authorizeUrl: vi.fn(() => "https://myanimelist.net/v1/oauth2/authorize"),
}));
vi.mock("@/server/providers/mal/oauth", () => oauth);

const { completeLink, getLinkStatus, withMalToken, MalReauthError, unlink } =
  await import("@/server/mal/link");

const DAY = 86_400_000;
const tokens = (access: string, ms: number) => ({
  accessToken: access,
  refreshToken: `${access}-refresh`,
  expiresAt: new Date(Date.now() + ms),
});

beforeEach(async () => {
  vi.stubEnv("MAL_CLIENT_ID", "client");
  vi.stubEnv("MAL_REDIRECT_URI", "http://localhost:3000/api/mal/callback");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
  vi.clearAllMocks();
  await db().execute(sql`DELETE FROM "user" WHERE id = 'm1'`);
  await db().execute(
    sql`INSERT INTO "user" (id, display_name, email, username) VALUES ('m1','m1','m1@users.invalid','m1')`,
  );
  oauth.fetchMalMe.mockResolvedValue({ id: 42, name: "Frieren_fan" });
});

describe("MAL link (integration)", () => {
  it("stores the account with tokens encrypted at rest, and shows no token", async () => {
    oauth.exchangeCode.mockResolvedValue(tokens("ACCESS-SECRET", 30 * DAY));
    expect(await completeLink("m1", "code", "verifier")).toEqual({
      ok: true,
      malUsername: "Frieren_fan",
    });
    const [row] = await db().execute<{ a: string; r: string }>(
      sql`SELECT encode(access_token_enc, 'escape') a, encode(refresh_token_enc, 'escape') r FROM mal_link WHERE user_id = 'm1'`,
    );
    expect(row?.a).not.toContain("ACCESS-SECRET");
    expect(row?.r).not.toContain("ACCESS-SECRET-refresh");
    const status = await getLinkStatus("m1");
    expect(status).toEqual({
      malUsername: "Frieren_fan",
      reauthRequired: false,
      lastImportAt: null,
      lastSyncAt: null,
    });
    expect(JSON.stringify(status)).not.toContain("SECRET");
  });

  it("a failed code exchange stores nothing", async () => {
    oauth.exchangeCode.mockRejectedValue(
      new ProviderHttpError(400, "invalid_grant"),
    );
    expect(await completeLink("m1", "code", "verifier")).toEqual({ ok: false });
    expect(await getLinkStatus("m1")).toBeNull();
  });

  it("uses the stored token, refreshes one about to expire, and retries once after a 401", async () => {
    oauth.exchangeCode.mockResolvedValue(tokens("OLD", 30 * DAY));
    await completeLink("m1", "c", "v");
    expect(await withMalToken("m1", (t) => Promise.resolve(t))).toBe("OLD");

    oauth.refreshTokens.mockResolvedValue(tokens("NEW", 30 * DAY));
    const call = vi
      .fn<(t: string) => Promise<string>>()
      .mockRejectedValueOnce(new ProviderHttpError(401, "invalid_token"))
      .mockImplementation((t) => Promise.resolve(t));
    expect(await withMalToken("m1", call)).toBe("NEW");
    expect(oauth.refreshTokens).toHaveBeenCalledWith(
      expect.anything(),
      "OLD-refresh",
    );
    // The refreshed token was stored: the next call needs no refresh.
    expect(await withMalToken("m1", (t) => Promise.resolve(t))).toBe("NEW");

    await db().execute(
      sql`UPDATE mal_link SET expires_at = now() + interval '1 minute'`,
    );
    oauth.refreshTokens.mockResolvedValue(tokens("NEWER", 30 * DAY));
    expect(await withMalToken("m1", (t) => Promise.resolve(t))).toBe("NEWER");
  });

  it("a failed refresh marks the link for re-auth and stops further calls", async () => {
    oauth.exchangeCode.mockResolvedValue(tokens("OLD", 1000));
    await completeLink("m1", "c", "v");
    oauth.refreshTokens.mockRejectedValue(
      new ProviderHttpError(400, "invalid_grant"),
    );
    await expect(
      withMalToken("m1", (t) => Promise.resolve(t)),
    ).rejects.toBeInstanceOf(MalReauthError);
    expect((await getLinkStatus("m1"))?.reauthRequired).toBe(true);
    await expect(
      withMalToken("m1", (t) => Promise.resolve(t)),
    ).rejects.toBeInstanceOf(MalReauthError);
    // Linking again clears it.
    oauth.exchangeCode.mockResolvedValue(tokens("FRESH", 30 * DAY));
    await completeLink("m1", "c", "v");
    expect((await getLinkStatus("m1"))?.reauthRequired).toBe(false);
    await unlink("m1");
    expect(await getLinkStatus("m1")).toBeNull();
  });
});
